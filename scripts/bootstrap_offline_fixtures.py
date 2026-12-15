"""Deterministic fresh-clone offline fixture & shim bootstrap for GeoPulse.

Regenerates gitignored local artifacts strictly from tracked source files so a
fresh repository checkout can run backend mock mode, DuckDB dbt parity checks,
and the offline pytest suite without copying ignored binary or CSV files:

1. ``data/raw/synthetic_mobility_pings.csv`` via ``src.data_generator`` (seed 42).
2. Week 2 processed CSVs (store catchments, memberships, summaries, and
   ``week2_retail_analytics/*`` including ``hourly_store_activity``) via either
   the pure-Python reference geometry engine (default, zero JVM overhead) or
   ``--engine spark`` using PySpark + Apache Sedona.
3. ``tools/shims/windows-hadoop-shim.jar`` on Windows by compiling tracked
   ``tools/shims/WindowsLocalFileSystem.java`` against installed JDK + PySpark
   Hadoop client JARs.

Usage:
    python scripts/bootstrap_offline_fixtures.py
    python scripts/bootstrap_offline_fixtures.py --engine python --force
"""

from __future__ import annotations

import argparse
from collections import defaultdict
import csv
from datetime import datetime, timezone
import math
import os
from pathlib import Path
import platform
import shutil
import subprocess
import sys
from typing import Dict, List, Optional, Sequence
from zoneinfo import ZoneInfo

REPO_ROOT = Path(__file__).resolve().parents[1]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from src.config import DEFAULT_RANDOM_SEED, TIMEZONE_LOCAL
from src.data_generator import SyntheticGPSGenerator
from src.temporal_mobility_analytics import (
    DEFAULT_CATCHMENT_RADIUS_M,
    TemporalMobilityEngine,
    generate_regular_32gon_vertices,
)


def _find_jdk_tool(tool_name: str) -> Optional[Path]:
    """Locate a JDK binary (javac/jar) from JAVA_HOME, PATH, or standard install dirs."""
    exe = f"{tool_name}.exe" if platform.system() == "Windows" else tool_name
    candidates: List[Path] = []
    java_home = os.environ.get("JAVA_HOME")
    if java_home:
        candidates.append(Path(java_home) / "bin" / exe)

    which_path = shutil.which(tool_name)
    if which_path:
        candidates.append(Path(which_path))

    if platform.system() == "Windows":
        for vendor_dir in ("Eclipse Adoptium", "Java", "Microsoft"):
            base = Path("C:/Program Files") / vendor_dir
            if base.is_dir():
                for jdk in sorted(base.glob("jdk-*")):
                    candidates.append(jdk / "bin" / exe)

    for cand in candidates:
        if cand.is_file():
            return cand
    return None


def _dir_has_csv(directory: Path) -> bool:
    return directory.is_dir() and any(directory.glob("*.csv"))


def _write_spark_style_csv(
    directory: Path,
    fieldnames: Sequence[str],
    rows: Sequence[Dict[str, object]],
    *,
    force: bool = False,
) -> str:
    """Write deterministic part-00000.csv and _SUCCESS marker unless already present."""
    if _dir_has_csv(directory) and not force:
        return "skipped"

    directory.mkdir(parents=True, exist_ok=True)
    part_path = directory / "part-00000.csv"
    with open(part_path, "w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(rows)

    (directory / "_SUCCESS").write_bytes(b"")
    return "generated"


def ensure_raw_pings(repo_root: Path, *, force: bool = False) -> str:
    """Ensure canonical 10,000-ping synthetic telemetry exists under data/raw."""
    raw_path = repo_root / "data" / "raw" / "synthetic_mobility_pings.csv"
    if raw_path.is_file() and not force:
        return "skipped"

    raw_path.parent.mkdir(parents=True, exist_ok=True)
    generator = SyntheticGPSGenerator(seed=DEFAULT_RANDOM_SEED)
    records = generator.generate_observations(
        total_records=10000,
        total_devices=500,
        sim_date="2026-11-16",
    )
    if len(records) != 10000:
        raise RuntimeError(f"Expected 10,000 generated pings, got {len(records)}.")
    generator.write_csv(records=records, output_path=raw_path, overwrite=force)
    return "generated"


def ensure_windows_hadoop_shim(repo_root: Path, *, force: bool = False) -> str:
    """Compile tracked WindowsLocalFileSystem.java into windows-hadoop-shim.jar on Windows."""
    if platform.system() != "Windows":
        return "skipped-non-windows"

    shims_dir = repo_root / "tools" / "shims"
    jar_out = shims_dir / "windows-hadoop-shim.jar"
    java_src = shims_dir / "WindowsLocalFileSystem.java"
    classes_dir = shims_dir / "classes"

    if jar_out.is_file() and not force:
        return "skipped"
    if not java_src.is_file():
        raise FileNotFoundError(f"Tracked shim source not found at '{java_src}'.")

    javac_bin = _find_jdk_tool("javac")
    jar_bin = _find_jdk_tool("jar")
    if javac_bin is None or jar_bin is None:
        raise RuntimeError(
            "Unable to compile Windows Hadoop shim JAR: JDK 'javac'/'jar' tools were not found. "
            "Install Eclipse Adoptium JDK 11+ (or set JAVA_HOME) and re-run."
        )

    try:
        import pyspark  # type: ignore
    except ImportError as exc:
        raise RuntimeError(
            "PySpark is required to provide Hadoop classpath JARs when compiling windows-hadoop-shim.jar. "
            "Install dependencies from requirements-dev.txt or requirements-spatial.txt."
        ) from exc

    jars_dir = Path(pyspark.__file__).resolve().parent / "jars"
    if not any(jars_dir.glob("*.jar")):
        raise RuntimeError(f"No PySpark dependency JARs found under '{jars_dir}'.")

    classes_dir.mkdir(parents=True, exist_ok=True)
    cmd_compile = [
        str(javac_bin),
        "--release",
        "11",
        "-cp",
        str(jars_dir / "*"),
        "-d",
        str(classes_dir),
        str(java_src),
    ]
    proc = subprocess.run(cmd_compile, capture_output=True, text=True)
    if proc.returncode != 0:
        raise RuntimeError(f"javac compilation failed:\n{proc.stderr or proc.stdout}")

    cmd_jar = [str(jar_bin), "cf", str(jar_out), "-C", str(classes_dir), "."]
    proc_jar = subprocess.run(cmd_jar, capture_output=True, text=True)
    if proc_jar.returncode != 0:
        raise RuntimeError(f"jar packaging failed:\n{proc_jar.stderr or proc_jar.stdout}")

    return "generated"


def _compute_daypart(hour: int) -> str:
    if 6 <= hour <= 11:
        return "morning"
    if 12 <= hour <= 16:
        return "afternoon"
    if 17 <= hour <= 21:
        return "evening"
    return "night"


def _ensure_week2_outputs_python(repo_root: Path, *, force: bool = False) -> Dict[str, str]:
    """Deterministically generate Week 2 catchment & retail analytics CSVs using pure Python."""
    processed = repo_root / "data" / "processed"
    target_dirs = {
        "store_catchments": processed / "store_catchments",
        "week2_verification/store_catchments": processed / "week2_verification" / "store_catchments",
        "store_catchment_memberships": processed / "store_catchment_memberships",
        "week2_verification/store_catchment_memberships": processed / "week2_verification" / "store_catchment_memberships",
        "store_catchment_summary": processed / "store_catchment_summary",
        "week2_retail_analytics/hourly_store_activity": processed / "week2_retail_analytics" / "hourly_store_activity",
        "week2_retail_analytics/daily_store_summary": processed / "week2_retail_analytics" / "daily_store_summary",
        "week2_retail_analytics/store_overlap_summary": processed / "week2_retail_analytics" / "store_overlap_summary",
        "week2_retail_analytics/store_time_of_day_activity": processed / "week2_retail_analytics" / "store_time_of_day_activity",
    }

    if not force and all(_dir_has_csv(p) for p in target_dirs.values()):
        return {k: "skipped" for k in target_dirs}

    stores_path = repo_root / "data" / "reference" / "synthetic_store_locations.csv"
    pings_path = repo_root / "data" / "raw" / "synthetic_mobility_pings.csv"
    if not stores_path.is_file():
        raise FileNotFoundError(f"Missing store reference CSV at '{stores_path}'.")
    if not pings_path.is_file():
        raise FileNotFoundError(f"Missing raw mobility CSV at '{pings_path}'.")

    with open(stores_path, "r", encoding="utf-8") as f:
        store_rows = list(csv.DictReader(f))
    with open(pings_path, "r", encoding="utf-8") as f:
        ping_rows = list(csv.DictReader(f))

    engine = TemporalMobilityEngine.from_store_records(store_rows)
    pings = engine.load_pings(ping_rows)

    # 1. Catchments (regular 32-gon polygons in EPSG:32643)
    polygon_area = round(16.0 * (DEFAULT_CATCHMENT_RADIUS_M ** 2) * math.sin(math.pi / 16.0), 2)
    catchment_rows: List[Dict[str, object]] = []
    for sid in sorted(engine.stores):
        st = engine.stores[sid]
        pts = generate_regular_32gon_vertices(st.easting, st.northing, DEFAULT_CATCHMENT_RADIUS_M)
        wkt = "POLYGON ((" + ", ".join(f"{x} {y}" for x, y in pts) + "))"
        catchment_rows.append(
            {
                "store_id": st.store_id,
                "store_name": st.store_name,
                "radius_meters": float(DEFAULT_CATCHMENT_RADIUS_M),
                "area_sq_meters": polygon_area,
                "geometry_wkt": wkt,
                "crs": "EPSG:32643",
            }
        )

    # 2. Memberships (matched (ping_id, store_id) rows with Euclidean UTM distance)
    raw_by_ping = {r["ping_id"]: r for r in ping_rows}
    membership_rows: List[Dict[str, object]] = []
    ping_store_sets: Dict[str, set[str]] = defaultdict(set)
    device_store_sets: Dict[str, set[str]] = defaultdict(set)
    local_tz = ZoneInfo(TIMEZONE_LOCAL)

    for p in pings:
        for sid in sorted(p.intersecting_stores):
            st = engine.stores[sid]
            dist = round(math.hypot(p.easting - st.easting, p.northing - st.northing), 2)
            raw_rec = raw_by_ping[p.ping_id]
            membership_rows.append(
                {
                    "ping_id": p.ping_id,
                    "device_id": p.device_id,
                    "event_timestamp": raw_rec["event_timestamp"],
                    "store_id": st.store_id,
                    "store_name": st.store_name,
                    "distance_meters": dist,
                    "movement_mode": p.movement_mode,
                    "data_provenance": raw_rec["data_provenance"],
                }
            )
            ping_store_sets[p.ping_id].add(sid)
            device_store_sets[p.device_id].add(sid)

    membership_rows.sort(key=lambda r: (str(r["event_timestamp"]), str(r["ping_id"]), str(r["store_id"])))
    if len(membership_rows) != 4051 or len(ping_store_sets) != 3956 or len(device_store_sets) != 350:
        raise RuntimeError(
            f"Bootstrap spatial reconciliation mismatch: memberships={len(membership_rows)}, "
            f"pings={len(ping_store_sets)}, devices={len(device_store_sets)}"
        )

    # 3. Summaries & Week 2 Retail Analytics aggregations (IST)
    hourly_buckets: Dict[tuple, set[str]] = defaultdict(set)
    hourly_pings: Dict[tuple, int] = defaultdict(int)
    daily_devices: Dict[tuple, set[str]] = defaultdict(set)
    daily_hours: Dict[tuple, set[int]] = defaultdict(set)
    daily_pings: Dict[tuple, int] = defaultdict(int)
    tod_devices: Dict[tuple, set[str]] = defaultdict(set)
    tod_pings: Dict[tuple, int] = defaultdict(int)

    for m in membership_rows:
        sid = str(m["store_id"])
        sname = str(m["store_name"])
        did = str(m["device_id"])
        ts_str = str(m["event_timestamp"]).replace("Z", "+00:00")
        dt_local = datetime.fromisoformat(ts_str).astimezone(local_tz)
        cal_date = dt_local.strftime("%Y-%m-%d")
        hour = dt_local.hour
        tod = _compute_daypart(hour)

        hourly_buckets[(sid, sname, cal_date, hour)].add(did)
        hourly_pings[(sid, sname, cal_date, hour)] += 1
        daily_devices[(sid, sname, cal_date)].add(did)
        daily_hours[(sid, sname, cal_date)].add(hour)
        daily_pings[(sid, sname, cal_date)] += 1
        tod_devices[(sid, sname, tod)].add(did)
        tod_pings[(sid, sname, tod)] += 1

    summary_rows: List[Dict[str, object]] = []
    overlap_rows: List[Dict[str, object]] = []
    for sid in sorted(engine.stores):
        sname = engine.stores[sid].store_name
        store_m = [m for m in membership_rows if m["store_id"] == sid]
        multi_pings = sum(1 for m in store_m if len(ping_store_sets[str(m["ping_id"])]) > 1)
        excl_pings = len(store_m) - multi_pings
        store_devs = {str(m["device_id"]) for m in store_m}
        multi_devs = sum(1 for d in store_devs if len(device_store_sets[d]) > 1)
        excl_devs = len(store_devs) - multi_devs
        summary_rows.append(
            {
                "store_id": sid,
                "store_name": sname,
                "matched_pings": len(store_m),
                "distinct_devices": len(store_devs),
                "multi_catchment_pings": multi_pings,
            }
        )
        overlap_rows.append(
            {
                "store_id": sid,
                "store_name": sname,
                "total_pings": len(store_m),
                "exclusive_pings": excl_pings,
                "overlapping_pings": multi_pings,
                "total_devices": len(store_devs),
                "exclusive_devices": excl_devs,
                "multi_catchment_devices": multi_devs,
            }
        )

    hourly_rows = [
        {
            "store_id": k[0],
            "store_name": k[1],
            "calendar_date": k[2],
            "hour_of_day": k[3],
            "distinct_device_count": len(hourly_buckets[k]),
            "ping_count": hourly_pings[k],
        }
        for k in sorted(hourly_buckets)
    ]
    daily_rows = [
        {
            "store_id": k[0],
            "store_name": k[1],
            "calendar_date": k[2],
            "distinct_devices": len(daily_devices[k]),
            "ping_count": daily_pings[k],
            "active_hours_count": len(daily_hours[k]),
            "pings_per_device": round(daily_pings[k] / len(daily_devices[k]), 2),
        }
        for k in sorted(daily_devices)
    ]
    tod_rows = [
        {
            "store_id": k[0],
            "store_name": k[1],
            "time_of_day": k[2],
            "distinct_device_count": len(tod_devices[k]),
            "ping_count": tod_pings[k],
        }
        for k in sorted(tod_devices)
    ]

    catchment_cols = ["store_id", "store_name", "radius_meters", "area_sq_meters", "geometry_wkt", "crs"]
    membership_cols = [
        "ping_id", "device_id", "event_timestamp", "store_id",
        "store_name", "distance_meters", "movement_mode", "data_provenance",
    ]
    summary_cols = ["store_id", "store_name", "matched_pings", "distinct_devices", "multi_catchment_pings"]
    hourly_cols = ["store_id", "store_name", "calendar_date", "hour_of_day", "distinct_device_count", "ping_count"]
    daily_cols = [
        "store_id", "store_name", "calendar_date", "distinct_devices",
        "ping_count", "active_hours_count", "pings_per_device",
    ]
    overlap_cols = [
        "store_id", "store_name", "total_pings", "exclusive_pings",
        "overlapping_pings", "total_devices", "exclusive_devices", "multi_catchment_devices",
    ]
    tod_cols = ["store_id", "store_name", "time_of_day", "distinct_device_count", "ping_count"]

    results: Dict[str, str] = {}
    results["store_catchments"] = _write_spark_style_csv(target_dirs["store_catchments"], catchment_cols, catchment_rows, force=force)
    results["week2_verification/store_catchments"] = _write_spark_style_csv(target_dirs["week2_verification/store_catchments"], catchment_cols, catchment_rows, force=force)
    results["store_catchment_memberships"] = _write_spark_style_csv(target_dirs["store_catchment_memberships"], membership_cols, membership_rows, force=force)
    results["week2_verification/store_catchment_memberships"] = _write_spark_style_csv(target_dirs["week2_verification/store_catchment_memberships"], membership_cols, membership_rows, force=force)
    results["store_catchment_summary"] = _write_spark_style_csv(target_dirs["store_catchment_summary"], summary_cols, summary_rows, force=force)
    results["week2_retail_analytics/hourly_store_activity"] = _write_spark_style_csv(target_dirs["week2_retail_analytics/hourly_store_activity"], hourly_cols, hourly_rows, force=force)
    results["week2_retail_analytics/daily_store_summary"] = _write_spark_style_csv(target_dirs["week2_retail_analytics/daily_store_summary"], daily_cols, daily_rows, force=force)
    results["week2_retail_analytics/store_overlap_summary"] = _write_spark_style_csv(target_dirs["week2_retail_analytics/store_overlap_summary"], overlap_cols, overlap_rows, force=force)
    results["week2_retail_analytics/store_time_of_day_activity"] = _write_spark_style_csv(target_dirs["week2_retail_analytics/store_time_of_day_activity"], tod_cols, tod_rows, force=force)
    return results


def _ensure_week2_outputs_spark(repo_root: Path, *, force: bool = False) -> Dict[str, str]:
    """Run original PySpark/Sedona spatial + retail pipelines cleanly via temp/target dirs."""
    from scripts.benchmark_100k import configure_spark_pre_launch_environment
    from src.spatial_analysis import SpatialAnalysisConfig, find_sedona_jars, run_spatial_analysis
    from src.retail_mobility_analytics import RetailAnalyticsConfig, run_retail_analytics

    processed = repo_root / "data" / "processed"
    jars = find_sedona_jars()
    if not jars:
        raise RuntimeError("Apache Sedona JARs not found locally; run with '--engine python' offline.")
    configure_spark_pre_launch_environment(extra_jars=jars)

    s_cfg = SpatialAnalysisConfig(
        mobility_input_path=str(repo_root / "data" / "raw" / "synthetic_mobility_pings.csv"),
        store_input_path=str(repo_root / "data" / "reference" / "synthetic_store_locations.csv"),
        catchments_output_path=str(processed / "week2_verification" / "store_catchments"),
        memberships_output_path=str(processed / "week2_verification" / "store_catchment_memberships"),
        summary_output_path=str(processed / "store_catchment_summary"),
        overwrite=force,
    )
    run_spatial_analysis(s_cfg)

    for pair in [
        (processed / "week2_verification" / "store_catchments", processed / "store_catchments"),
        (processed / "week2_verification" / "store_catchment_memberships", processed / "store_catchment_memberships"),
    ]:
        if force or not _dir_has_csv(pair[1]):
            shutil.copytree(pair[0], pair[1], dirs_exist_ok=True)

    r_cfg = RetailAnalyticsConfig(
        memberships_input_path=str(processed / "week2_verification" / "store_catchment_memberships"),
        output_base_path=str(processed / "week2_retail_analytics"),
        overwrite=force,
    )
    run_retail_analytics(r_cfg)
    return {"spark_pipeline": "generated"}


def bootstrap_offline_fixtures(
    repo_root: Path = REPO_ROOT,
    *,
    engine: str = "python",
    force: bool = False,
) -> Dict[str, str]:
    """Regenerate missing gitignored offline fixtures and Windows Hadoop shim JAR."""
    statuses: Dict[str, str] = {}
    statuses["data/raw/synthetic_mobility_pings.csv"] = ensure_raw_pings(repo_root, force=force)
    statuses["tools/shims/windows-hadoop-shim.jar"] = ensure_windows_hadoop_shim(repo_root, force=force)

    if engine == "spark":
        statuses.update(_ensure_week2_outputs_spark(repo_root, force=force))
    else:
        statuses.update(_ensure_week2_outputs_python(repo_root, force=force))

    return statuses


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Regenerate gitignored GeoPulse offline datasets and Windows Hadoop shim JAR."
    )
    parser.add_argument(
        "--engine",
        choices=("python", "spark"),
        default="python",
        help="Execution engine for Week 2 catchments/memberships/hourly CSVs (default: python).",
    )
    parser.add_argument(
        "--force",
        action="store_true",
        help="Regenerate targets even if files already exist.",
    )
    args = parser.parse_args()

    results = bootstrap_offline_fixtures(REPO_ROOT, engine=args.engine, force=args.force)
    for target, status in results.items():
        print(f"[bootstrap] {target}: {status}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
