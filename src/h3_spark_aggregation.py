"""GeoPulse Week 4 (Phase 1B): PySpark H3 Spatial-Temporal Aggregation Engine.

Implements an isolated hybrid PySpark + scalar Python H3 pipeline preserving
100% contract parity with the accepted Phase 1A.1 reference implementation
(``src/h3_aggregation.py``):
- Assigns every valid source ping (including pings outside candidate store
  catchments) to Uber H3 resolutions 9 and 10 via scalar Python UDFs calling
  ``coordinate_to_h3_cell`` (without Pandas UDFs, Arrow, or Sedona JARs).
- Validates inputs (including optional ``data_provenance`` defaulting to
  ``geopulse_synthetic_v1``, phase-matched UTC/offset timestamp parsing via
  ``parse_utc_timestamp``, and duplicate ping_id protection).
- Duplicate Ping Order Safety Note:
  Distributed Spark CSV ingestion cannot guarantee original input CSV line
  order across partitions; therefore, duplicate ``ping_id`` rows raise an
  explicit ``ValueError`` under both validation modes rather than silently
  selecting a potentially different surviving record than Phase 1A.1.
- Derives Asia/Kolkata local dates, 0..23 hours, and exact UTC/IST hour buckets
  using native PySpark SQL temporal functions (verifying UTC session timezone).
- Enriches pings with store catchment memberships via native Spark joins,
  producing both hourly observed (``*_in_hour``, including ``no_observation``)
  and local-date observed (``*_in_local_date``) catchment fields.
- Expands every active ``(h3_resolution, hex_id, local_date)`` to a dense
  ``0..23`` hourly spine using native Spark DataFrame cross-joins and DECIMAL
  ``HALF_UP`` ratio arithmetic.
- Enforces Windows runtime safeguards before JVM launch (4 GiB free RAM gate,
  Java 11 pinning, ``.venv`` interpreter binding, ``1536m`` driver memory,
  4 shuffle partitions, Arrow disabled, and ``windows-hadoop-shim.jar``).
- Writes exclusively to isolated Phase 1B output directories under
  ``data/processed/week4_h3_spark/`` with strict overwrite protection.
"""

from __future__ import annotations

import argparse
import csv
from dataclasses import asdict, dataclass, is_dataclass
from datetime import datetime
from decimal import Decimal
import importlib.util
import logging
import os
from pathlib import Path
import platform
import sys
from typing import Any, Dict, List, Optional, Sequence, Tuple

try:
    import psutil  # type: ignore
except ImportError:  # pragma: no cover - Win32 fallback handles Windows without psutil
    psutil = None

from src.config import DATA_PROVENANCE_TAG, MovementMode, TIMEZONE_LOCAL
from src.h3_aggregation import (
    CATCHMENT_STATUS_EXCLUSIVE,
    CATCHMENT_STATUS_MULTI,
    CATCHMENT_STATUS_NO_OBSERVATION,
    CATCHMENT_STATUS_UNSERVED,
    DEFAULT_MEMBERSHIPS_PATH,
    DEFAULT_MOBILITY_PATH,
    H3_RESOLUTIONS,
    HOURS_IN_DAY,
    REQUIRED_PING_COLUMNS,
    coordinate_to_h3_cell,
    format_utc_iso,
    get_local_timezone,
    parse_utc_timestamp,
    run_h3_aggregation,
)

logger = logging.getLogger("geopulse.h3_spark_aggregation")


# ==============================================================================
# Constants & Runtime Safeguard Defaults
# ==============================================================================

PROJECT_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_SPARK_OUTPUT_DIR = "data/processed/week4_h3_spark"

MIN_AVAILABLE_RAM_BYTES = 4 * 1024 * 1024 * 1024  # 4 GiB mandatory preflight gate
TARGET_JAVA_11_HOME = Path(r"C:\Program Files\Eclipse Adoptium\jdk-11.0.33.10-hotspot")
TARGET_DRIVER_MEMORY = "1536m"
TARGET_SHUFFLE_PARTITIONS = 4
TARGET_MASTER = "local[2]"
TARGET_SPARK_TIMEZONE = "UTC"

WINDOWS_HADOOP_SHIM_JAR = PROJECT_ROOT / "tools" / "shims" / "windows-hadoop-shim.jar"
WINDOWS_HADOOP_FS_IMPL = "com.geopulse.hadoop.WindowsLocalFileSystem"

ALLOWED_MOVEMENT_MODES: Tuple[str, ...] = tuple(sorted(m.value for m in MovementMode))

H3_HOURLY_OUTPUT_COLUMNS: Tuple[str, ...] = (
    "h3_resolution",
    "hex_id",
    "local_date",
    "hour_of_day",
    "utc_hour_bucket",
    "ist_hour_bucket",
    "total_pings",
    "distinct_devices",
    "stationary_dwell_pings",
    "pedestrian_pings",
    "vehicular_pings",
    "non_vehicular_share",
    "stationary_dwell_ratio",
    "observed_overlapping_store_count_in_hour",
    "observed_intersecting_store_ids_in_hour",
    "observed_catchment_status_in_hour",
    "observed_overlapping_store_count_in_local_date",
    "observed_intersecting_store_ids_in_local_date",
    "observed_catchment_status_in_local_date",
)

H3_ASSIGNMENTS_OUTPUT_COLUMNS: Tuple[str, ...] = (
    "ping_id",
    "device_id",
    "event_timestamp_raw",
    "local_date",
    "hour_of_day",
    "utc_hour_bucket",
    "ist_hour_bucket",
    "movement_mode",
    "data_provenance",
    "h3_res9",
    "h3_res10",
    "overlapping_store_count",
    "intersecting_store_ids",
    "catchment_status",
)

VALIDATED_PING_REQUIRED_FIELDS: Tuple[str, ...] = (
    "ping_id",
    "device_id",
    "event_timestamp_raw",
    "movement_mode",
    "data_provenance",
    "lat_double",
    "lon_double",
    "ts_utc",
)


# ==============================================================================
# Configuration Container
# ==============================================================================

@dataclass(frozen=True)
class H3SparkConfig:
    """Immutable configuration for the Phase 1B PySpark H3 aggregation pipeline."""

    mobility_input_path: str = DEFAULT_MOBILITY_PATH
    memberships_input_path: str = DEFAULT_MEMBERSHIPS_PATH
    output_dir: str = DEFAULT_SPARK_OUTPUT_DIR
    resolutions: Tuple[int, ...] = H3_RESOLUTIONS
    local_timezone: str = TIMEZONE_LOCAL
    fail_on_invalid: bool = False
    overwrite: bool = False
    min_available_ram_bytes: int = MIN_AVAILABLE_RAM_BYTES
    driver_memory: str = TARGET_DRIVER_MEMORY
    shuffle_partitions: int = TARGET_SHUFFLE_PARTITIONS
    master: str = TARGET_MASTER

    def __post_init__(self) -> None:
        if self.resolutions != H3_RESOLUTIONS:
            raise ValueError(
                f"Phase 1B requires resolutions={H3_RESOLUTIONS}; got {self.resolutions!r}."
            )
        if not self.mobility_input_path or not str(self.mobility_input_path).strip():
            raise ValueError("mobility_input_path must be non-empty.")
        if not self.memberships_input_path or not str(self.memberships_input_path).strip():
            raise ValueError("memberships_input_path must be non-empty.")
        if not self.output_dir or not str(self.output_dir).strip():
            raise ValueError("output_dir must be non-empty.")
        if self.min_available_ram_bytes < MIN_AVAILABLE_RAM_BYTES:
            raise ValueError(
                f"min_available_ram_bytes cannot be lowered below {MIN_AVAILABLE_RAM_BYTES} bytes (4 GiB)."
            )
        if self.shuffle_partitions < 1:
            raise ValueError(f"shuffle_partitions must be >= 1, got {self.shuffle_partitions}")
        get_local_timezone(self.local_timezone)

    def get_hourly_output_path(self) -> str:
        """Return isolated directory for dense hourly H3 activity Spark CSV output."""
        return str(Path(self.output_dir) / "h3_hourly_activity")

    def get_assignments_output_path(self) -> str:
        """Return isolated directory for ping-level H3 enrichment Spark CSV output."""
        return str(Path(self.output_dir) / "h3_ping_assignments")


# ==============================================================================
# Host Memory & Windows Runtime Safeguards (No Spark / JVM Launch)
# ==============================================================================

def _query_windows_available_memory_bytes() -> int:
    """Query free physical host memory via Win32 GlobalMemoryStatusEx."""
    import ctypes
    import ctypes.wintypes

    class MEMORYSTATUSEX(ctypes.Structure):
        _fields_ = [
            ("dwLength", ctypes.wintypes.DWORD),
            ("dwMemoryLoad", ctypes.wintypes.DWORD),
            ("ullTotalPhys", ctypes.c_uint64),
            ("ullAvailPhys", ctypes.c_uint64),
            ("ullTotalPageFile", ctypes.c_uint64),
            ("ullAvailPageFile", ctypes.c_uint64),
            ("ullTotalVirtual", ctypes.c_uint64),
            ("ullAvailVirtual", ctypes.c_uint64),
            ("ullAvailExtendedVirtual", ctypes.c_uint64),
        ]

    status = MEMORYSTATUSEX()
    status.dwLength = ctypes.sizeof(MEMORYSTATUSEX)
    if not ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(status)):
        raise OSError("Win32 GlobalMemoryStatusEx failed while querying host RAM.")
    return int(status.ullAvailPhys)


def query_host_available_memory_bytes() -> int:
    """Return available physical host RAM in bytes using psutil or Win32 fallback."""
    if psutil is not None:
        return int(psutil.virtual_memory().available)
    if platform.system() == "Windows":
        return _query_windows_available_memory_bytes()
    raise RuntimeError(
        "Unable to determine available host RAM without 'psutil' on non-Windows hosts."
    )


def check_host_memory_safety(min_bytes: int = MIN_AVAILABLE_RAM_BYTES) -> int:
    """Enforce non-bypassable >= 4 GiB available host memory check before Spark launch."""
    if min_bytes < MIN_AVAILABLE_RAM_BYTES:
        raise ValueError(
            f"Safety threshold cannot be reduced below 4 GiB ({MIN_AVAILABLE_RAM_BYTES} bytes)."
        )

    available_bytes = query_host_available_memory_bytes()
    available_gib = available_bytes / (1024 ** 3)
    required_gib = min_bytes / (1024 ** 3)
    logger.info(
        "Host RAM Preflight: Available=%.2f GiB (Required >= %.2f GiB)",
        available_gib,
        required_gib,
    )

    if available_bytes < min_bytes:
        raise RuntimeError(
            f"PREFLIGHT SAFETY CHECK FAILED: Available host RAM is {available_gib:.2f} GiB, "
            f"which is below the mandatory {required_gib:.2f} GiB threshold. "
            "Spark launch aborted safely to protect host stability."
        )
    return available_bytes


def validate_runtime_prerequisites(
    java_home: Path = TARGET_JAVA_11_HOME,
    shim_jar: Path = WINDOWS_HADOOP_SHIM_JAR,
    min_available_ram_bytes: int = MIN_AVAILABLE_RAM_BYTES,
) -> Dict[str, Any]:
    """Verify Python deps, Java 11, Hadoop shim (Windows), and host RAM before JVM startup."""
    if importlib.util.find_spec("pyspark") is None:
        raise ImportError(
            "PySpark is not installed in the active Python environment. "
            "Run using the spatial .venv interpreter (.venv/Scripts/python.exe)."
        )
    if importlib.util.find_spec("h3") is None:
        raise ImportError(
            "Uber 'h3' is not installed in the active Python environment. "
            "Run using the spatial .venv interpreter (.venv/Scripts/python.exe)."
        )

    current_os = platform.system()
    if current_os == "Windows":
        java_exe = java_home / "bin" / "java.exe"
        if not java_home.is_dir() or not java_exe.is_file():
            raise FileNotFoundError(
                f"Required Eclipse Adoptium Java 11 installation not found at '{java_exe}'. "
                "Spark H3 execution pins Java 11 and will not silently fall back to Java 17."
            )
        if not shim_jar.is_file():
            raise FileNotFoundError(
                f"Required Windows Hadoop filesystem shim JAR not found at '{shim_jar}'."
            )

    available_bytes = check_host_memory_safety(min_available_ram_bytes)
    return {
        "os": current_os,
        "python_executable": sys.executable,
        "java_home": str(java_home) if current_os == "Windows" else os.environ.get("JAVA_HOME"),
        "hadoop_shim_jar": str(shim_jar.resolve()) if current_os == "Windows" else None,
        "available_ram_bytes": available_bytes,
    }


def configure_spark_pre_launch_environment(
    config: Optional[H3SparkConfig] = None,
    java_home: Path = TARGET_JAVA_11_HOME,
    shim_jar: Path = WINDOWS_HADOOP_SHIM_JAR,
) -> Dict[str, str]:
    """Configure process-level JVM, Python, and Spark flags strictly prior to Spark startup."""
    cfg = config or H3SparkConfig()
    runtime_info = validate_runtime_prerequisites(
        java_home=java_home,
        shim_jar=shim_jar,
        min_available_ram_bytes=cfg.min_available_ram_bytes,
    )

    submit_parts = [
        f"--driver-memory {cfg.driver_memory}",
        f"--conf spark.driver.memory={cfg.driver_memory}",
        f"--conf spark.sql.shuffle.partitions={cfg.shuffle_partitions}",
        f"--conf spark.sql.session.timeZone={TARGET_SPARK_TIMEZONE}",
        "--conf spark.sql.execution.arrow.pyspark.enabled=false",
    ]

    if platform.system() == "Windows":
        os.environ["JAVA_HOME"] = str(java_home)
        java_bin = str(java_home / "bin")
        existing_parts = [p for p in os.environ.get("PATH", "").split(os.pathsep) if p and p != java_bin]
        os.environ["PATH"] = os.pathsep.join([java_bin, *existing_parts])

        shim_uri = shim_jar.resolve().as_uri()
        submit_parts.append(f"--conf spark.hadoop.fs.file.impl={WINDOWS_HADOOP_FS_IMPL}")
        submit_parts.append(f"--jars {shim_uri}")

    os.environ["PYSPARK_PYTHON"] = sys.executable
    os.environ["PYSPARK_DRIVER_PYTHON"] = sys.executable
    submit_parts.append("pyspark-shell")
    os.environ["PYSPARK_SUBMIT_ARGS"] = " ".join(submit_parts)

    return {
        "JAVA_HOME": os.environ.get("JAVA_HOME", ""),
        "PYSPARK_PYTHON": os.environ["PYSPARK_PYTHON"],
        "PYSPARK_DRIVER_PYTHON": os.environ["PYSPARK_DRIVER_PYTHON"],
        "PYSPARK_SUBMIT_ARGS": os.environ["PYSPARK_SUBMIT_ARGS"],
        "available_ram_bytes": str(runtime_info["available_ram_bytes"]),
    }


def validate_spark_session_compatibility(
    spark_session,
    config: Optional[H3SparkConfig] = None,
    check_jvm_caps: bool = False,
) -> None:
    """Validate that a supplied or active SparkSession honors mandatory UTC and safeguard settings."""
    cfg = config or H3SparkConfig()
    if spark_session is None:
        raise ValueError("spark_session must not be None.")

    session_tz = spark_session.conf.get("spark.sql.session.timeZone", "")
    if session_tz != TARGET_SPARK_TIMEZONE:
        raise RuntimeError(
            f"Incompatible SparkSession SQL timezone '{session_tz}': Phase 1B requires "
            f"spark.sql.session.timeZone='{TARGET_SPARK_TIMEZONE}' to prevent double timezone shifts."
        )

    arrow_enabled = spark_session.conf.get("spark.sql.execution.arrow.pyspark.enabled", "").lower()
    if arrow_enabled != "false":
        raise RuntimeError(
            f"Incompatible SparkSession Arrow setting '{arrow_enabled}': "
            "spark.sql.execution.arrow.pyspark.enabled must be 'false'."
        )

    if platform.system() == "Windows":
        sc = getattr(spark_session, "sparkContext", None)
        jsc = getattr(sc, "_jsc", None)
        if jsc is not None:
            fs_impl = jsc.hadoopConfiguration().get("fs.file.impl")
            if fs_impl != WINDOWS_HADOOP_FS_IMPL:
                raise RuntimeError(
                    f"Incompatible Windows Hadoop fs.file.impl '{fs_impl}': "
                    f"expected '{WINDOWS_HADOOP_FS_IMPL}'."
                )

    if check_jvm_caps:
        driver_mem = spark_session.conf.get("spark.driver.memory", "")
        if driver_mem != cfg.driver_memory:
            raise RuntimeError(
                f"Cannot reuse active SparkSession with spark.driver.memory='{driver_mem}'; "
                f"expected '{cfg.driver_memory}'. Environment variables cannot reconfigure an already-started JVM."
            )
        partitions = spark_session.conf.get("spark.sql.shuffle.partitions", "")
        if str(partitions) != str(cfg.shuffle_partitions):
            raise RuntimeError(
                f"Cannot reuse active SparkSession with spark.sql.shuffle.partitions='{partitions}'; "
                f"expected '{cfg.shuffle_partitions}'."
            )


def create_h3_spark_session(
    config: Optional[H3SparkConfig] = None,
    app_name: str = "GeoPulse-H3SparkAggregation",
):
    """Initialize an isolated vanilla PySpark SparkSession without Sedona geometry JARs.

    Fails explicitly if an already-active JVM/SparkSession exists with incompatible
    configuration because environment variables cannot reconfigure a running JVM.
    """
    cfg = config or H3SparkConfig()
    check_host_memory_safety(cfg.min_available_ram_bytes)

    from pyspark.sql import SparkSession

    active = SparkSession.getActiveSession()
    if active is not None:
        validate_spark_session_compatibility(active, cfg, check_jvm_caps=True)
        logger.warning(
            "Reusing compatible already-active SparkSession '%s' (JVM environment variables unchanged).",
            app_name,
        )
        return active

    configure_spark_pre_launch_environment(cfg)

    builder = (
        SparkSession.builder
        .master(cfg.master)
        .appName(app_name)
        .config("spark.driver.memory", cfg.driver_memory)
        .config("spark.sql.shuffle.partitions", str(cfg.shuffle_partitions))
        .config("spark.sql.session.timeZone", TARGET_SPARK_TIMEZONE)
        .config("spark.sql.execution.arrow.pyspark.enabled", "false")
    )

    if platform.system() == "Windows":
        shim_path = str(WINDOWS_HADOOP_SHIM_JAR.resolve())
        builder = (
            builder.config("spark.hadoop.fs.file.impl", WINDOWS_HADOOP_FS_IMPL)
            .config("spark.jars", WINDOWS_HADOOP_SHIM_JAR.resolve().as_uri())
            .config("spark.driver.extraClassPath", shim_path)
            .config("spark.executor.extraClassPath", shim_path)
        )

    session = builder.getOrCreate()
    validate_spark_session_compatibility(session, cfg, check_jvm_caps=True)
    logger.info("Initialized PySpark H3 session '%s' (Spark %s)", app_name, session.version)
    return session


# ==============================================================================
# Preflight File & Output Destination Safety
# ==============================================================================

def _resolve_csv_files(path_str: str, label: str) -> List[Path]:
    target = Path(path_str)
    if not target.exists():
        raise FileNotFoundError(f"{label} path does not exist: {target}")
    if target.is_file():
        files = [target]
    elif target.is_dir():
        files = sorted(p for p in target.glob("*.csv") if p.is_file())
        if not files:
            raise FileNotFoundError(f"No CSV files found in {label} directory: {target}")
    else:
        raise ValueError(f"Unsupported {label} path type: {target}")
    return files


def validate_input_files_preflight(config: H3SparkConfig) -> Dict[str, List[Path]]:
    """Validate existence and required CSV headers of ping and membership inputs pre-JVM."""
    mobility_files = _resolve_csv_files(config.mobility_input_path, "mobility input")
    membership_files = _resolve_csv_files(config.memberships_input_path, "memberships input")

    for path in mobility_files:
        with open(path, "r", encoding="utf-8", newline="") as handle:
            reader = csv.reader(handle)
            header = next(reader, None)
            if not header:
                raise ValueError(f"Mobility input CSV is empty (missing header): {path}")
            missing = [col for col in REQUIRED_PING_COLUMNS if col not in header]
            if missing:
                raise ValueError(
                    f"Mobility input CSV '{path.name}' missing required columns: {missing}"
                )

    for path in membership_files:
        with open(path, "r", encoding="utf-8", newline="") as handle:
            reader = csv.reader(handle)
            header = next(reader, None)
            if not header:
                raise ValueError(f"Memberships input CSV is empty (missing header): {path}")
            missing = [col for col in ("ping_id", "store_id") if col not in header]
            if missing:
                raise ValueError(
                    f"Memberships input CSV '{path.name}' missing required columns: {missing}"
                )

    return {"mobility_files": mobility_files, "membership_files": membership_files}


def validate_output_destinations_preflight(
    config: H3SparkConfig,
    write_hourly: bool = True,
    write_assignments: bool = False,
) -> List[Path]:
    """Fail immediately before Spark execution if any target output exists and overwrite=False."""
    targets: List[Path] = []
    if write_hourly:
        targets.append(Path(config.get_hourly_output_path()).resolve())
    if write_assignments:
        targets.append(Path(config.get_assignments_output_path()).resolve())

    if not config.overwrite:
        existing = [str(p) for p in targets if p.exists()]
        if existing:
            raise FileExistsError(
                f"Output preflight protection blocked write: {existing} already exist(s) "
                "and overwrite=False. Pass overwrite=True or --overwrite to replace."
            )
    return targets


# ==============================================================================
# Scalar Python UDF Helpers (No Pandas UDF / No Arrow)
# ==============================================================================

def safe_latlng_to_h3_cell(
    latitude: Optional[float],
    longitude: Optional[float],
    resolution: int,
) -> Optional[str]:
    """Scalar UDF target delegating strictly to Phase 1A.1 coordinate_to_h3_cell."""
    if latitude is None or longitude is None:
        return None
    return coordinate_to_h3_cell(float(latitude), float(longitude), resolution)


def assign_h3_res9_scalar(latitude: Optional[float], longitude: Optional[float]) -> Optional[str]:
    """Assign H3 resolution 9 index via coordinate_to_h3_cell."""
    return safe_latlng_to_h3_cell(latitude, longitude, 9)


def assign_h3_res10_scalar(latitude: Optional[float], longitude: Optional[float]) -> Optional[str]:
    """Assign H3 resolution 10 index via coordinate_to_h3_cell."""
    return safe_latlng_to_h3_cell(latitude, longitude, 10)


def parse_utc_timestamp_scalar(timestamp_raw: Optional[str]) -> Optional[datetime]:
    """Parse ISO-8601 timestamp using Phase 1A.1 parse_utc_timestamp safely under ANSI mode.

    Supports exact Phase 1A.1 contract (including lowercase ``z`` and ISO offsets
    such as ``+05:30`` or ``+0530``), returning ``None`` for naive, malformed, or
    invalid calendar dates instead of throwing Spark ANSI parse exceptions.
    """
    if timestamp_raw is None:
        return None
    try:
        return parse_utc_timestamp(timestamp_raw)
    except ValueError:
        return None


def resolve_local_offset_iso_suffix(local_timezone: str = TIMEZONE_LOCAL) -> str:
    """Resolve canonical UTC offset string ('+05:30', '+00:00', etc.) for bucket formatting."""
    tz = get_local_timezone(local_timezone)
    probe = datetime(2026, 11, 16, 12, 0, 0, tzinfo=tz)
    offset = probe.utcoffset()
    if offset is None or offset.total_seconds() == 0:
        return "+00:00"
    total_seconds = int(offset.total_seconds())
    sign = "+" if total_seconds >= 0 else "-"
    total_seconds = abs(total_seconds)
    hours, rem = divmod(total_seconds, 3600)
    minutes = rem // 60
    return f"{sign}{hours:02d}:{minutes:02d}"


def build_empty_validated_pings_df(raw_df):
    """Attach the complete normalized validated-ping schema to an empty DataFrame."""
    import pyspark.sql.functions as F

    provenance_expr = (
        F.col("data_provenance").cast("string")
        if "data_provenance" in raw_df.columns
        else F.lit(DATA_PROVENANCE_TAG).cast("string")
    )
    return (
        raw_df
        .withColumn("event_timestamp_raw", F.lit(None).cast("string"))
        .withColumn("data_provenance", provenance_expr)
        .withColumn("lat_double", F.lit(None).cast("double"))
        .withColumn("lon_double", F.lit(None).cast("double"))
        .withColumn("ts_utc", F.lit(None).cast("timestamp"))
    )


# ==============================================================================
# Native PySpark DataFrame Pipeline Stages
# ==============================================================================

def load_and_validate_pings_spark(spark, config: H3SparkConfig):
    """Ingest mobility CSV(s) via Spark and validate required schema, optional provenance,
    coordinates, UTC/offset timestamps, and duplicate ping_id protection."""
    import pyspark.sql.functions as F
    from pyspark.sql.types import TimestampType

    raw_df = spark.read.option("header", "true").csv(config.mobility_input_path)
    missing_cols = [c for c in REQUIRED_PING_COLUMNS if c not in raw_df.columns]
    if missing_cols:
        raise ValueError(f"Mobility DataFrame missing required columns: {missing_cols}")

    input_count = raw_df.count()
    if input_count == 0:
        return build_empty_validated_pings_df(raw_df), {
            "input_count": 0,
            "valid_count": 0,
            "invalid_count": 0,
        }

    parse_ts_udf = F.udf(parse_utc_timestamp_scalar, TimestampType())

    trimmed_ping = F.trim(F.col("ping_id"))
    trimmed_dev = F.trim(F.col("device_id"))
    trimmed_ts = F.trim(F.col("event_timestamp"))
    trimmed_mode = F.trim(F.col("movement_mode"))
    trimmed_lat = F.trim(F.col("latitude"))
    trimmed_lon = F.trim(F.col("longitude"))

    lat_double = trimmed_lat.cast("double")
    lon_double = trimmed_lon.cast("double")
    ts_utc = parse_ts_udf(trimmed_ts)

    row_valid_cond = (
        F.col("ping_id").isNotNull() & (trimmed_ping != "")
        & F.col("device_id").isNotNull() & (trimmed_dev != "")
        & F.col("event_timestamp").isNotNull() & (trimmed_ts != "") & ts_utc.isNotNull()
        & F.col("latitude").isNotNull() & (trimmed_lat != "")
        & lat_double.isNotNull() & (~F.isnan(lat_double))
        & (lat_double >= -90.0) & (lat_double <= 90.0)
        & F.col("longitude").isNotNull() & (trimmed_lon != "")
        & lon_double.isNotNull() & (~F.isnan(lon_double))
        & (lon_double >= -180.0) & (lon_double <= 180.0)
        & F.col("movement_mode").isNotNull() & trimmed_mode.isin(list(ALLOWED_MOVEMENT_MODES))
    )

    if config.fail_on_invalid:
        invalid_df = raw_df.filter(~row_valid_cond)
        invalid_count = invalid_df.count()
        if invalid_count > 0:
            samples = [r["ping_id"] for r in invalid_df.select("ping_id").limit(5).collect()]
            raise ValueError(
                f"Mobility ping validation failed for {invalid_count} row(s). "
                f"Sample ping_ids: {samples}"
            )

    provenance_col = (
        F.coalesce(F.nullif(F.trim(F.col("data_provenance")), F.lit("")), F.lit(DATA_PROVENANCE_TAG))
        if "data_provenance" in raw_df.columns
        else F.lit(DATA_PROVENANCE_TAG)
    )

    candidate_df = (
        raw_df.withColumn("_is_row_valid", row_valid_cond)
        .withColumn("ping_id", trimmed_ping)
        .withColumn("device_id", trimmed_dev)
        .withColumn("event_timestamp_raw", trimmed_ts)
        .withColumn("movement_mode", trimmed_mode)
        .withColumn("lat_double", lat_double)
        .withColumn("lon_double", lon_double)
        .withColumn("ts_utc", ts_utc)
        .withColumn("data_provenance", provenance_col)
    )

    valid_rows_df = candidate_df.filter(F.col("_is_row_valid")).drop("_is_row_valid")

    # Distributed Spark CSV ingestion cannot reliably preserve input CSV line order across
    # partitions. Fail safely if duplicate ping_ids appear in either validation mode instead
    # of silently choosing a different surviving row than Phase 1A.1.
    dup_groups = valid_rows_df.groupBy("ping_id").count().filter(F.col("count") > 1)
    dup_id_count = dup_groups.count()
    if dup_id_count > 0:
        dup_samples = [r["ping_id"] for r in dup_groups.select("ping_id").limit(5).collect()]
        raise ValueError(
            f"Duplicate ping_id validation failed: detected {dup_id_count} duplicated ping_id(s) "
            f"(samples: {dup_samples}). Spark CSV reads cannot reliably preserve first-row input order; "
            "resolve duplicate ping_ids prior to execution."
        )

    valid_count = valid_rows_df.count()
    invalid_count = input_count - valid_count
    if invalid_count > 0:
        logger.warning("Excluded %d invalid ping row(s) under fail_on_invalid=False.", invalid_count)

    return valid_rows_df, {"input_count": input_count, "valid_count": valid_count, "invalid_count": invalid_count}


def assign_h3_and_temporal_spark(valid_pings_df, local_timezone: str = TIMEZONE_LOCAL):
    """Assign H3 res 9 & res 10 via scalar UDF and derive IST/UTC hour-bucket columns."""
    import pyspark.sql.functions as F
    from pyspark.sql.types import StringType

    h3_res9_udf = F.udf(assign_h3_res9_scalar, StringType())
    h3_res10_udf = F.udf(assign_h3_res10_scalar, StringType())
    ist_offset_suffix = resolve_local_offset_iso_suffix(local_timezone)

    ts_local = F.from_utc_timestamp(F.col("ts_utc"), local_timezone)
    local_date = F.date_format(ts_local, "yyyy-MM-dd")
    hour_of_day = F.hour(ts_local)
    ist_hour_dt = F.date_trunc("HOUR", ts_local)
    utc_hour_dt = F.to_utc_timestamp(ist_hour_dt, local_timezone)

    return (
        valid_pings_df
        .withColumn("h3_res9", h3_res9_udf(F.col("lat_double"), F.col("lon_double")))
        .withColumn("h3_res10", h3_res10_udf(F.col("lat_double"), F.col("lon_double")))
        .withColumn("local_date", local_date)
        .withColumn("hour_of_day", hour_of_day)
        .withColumn(
            "utc_hour_bucket",
            F.date_format(utc_hour_dt, "yyyy-MM-dd'T'HH:mm:ss'Z'"),
        )
        .withColumn(
            "ist_hour_bucket",
            F.concat(F.date_format(ist_hour_dt, "yyyy-MM-dd'T'HH:mm:ss"), F.lit(ist_offset_suffix)),
        )
    )


def enrich_memberships_spark(spark, assigned_pings_df, config: H3SparkConfig):
    """Left-join deduplicated store catchment memberships onto all assigned H3 pings."""
    import pyspark.sql.functions as F

    memberships_raw = spark.read.option("header", "true").csv(config.memberships_input_path)
    if "ping_id" not in memberships_raw.columns or "store_id" not in memberships_raw.columns:
        raise ValueError("Memberships DataFrame must contain 'ping_id' and 'store_id' columns.")

    null_mem = memberships_raw.filter(
        F.col("ping_id").isNull() | (F.trim(F.col("ping_id")) == "")
        | F.col("store_id").isNull() | (F.trim(F.col("store_id")) == "")
    ).count()
    if null_mem > 0:
        raise ValueError(f"Found {null_mem} membership row(s) with blank ping_id or store_id.")

    dedup_memberships = (
        memberships_raw.select(
            F.trim(F.col("ping_id")).alias("m_ping_id"),
            F.trim(F.col("store_id")).alias("store_id"),
        )
        .groupBy("m_ping_id")
        .agg(F.array_sort(F.collect_set("store_id")).alias("ping_stores_array"))
    )

    joined = (
        assigned_pings_df.join(
            dedup_memberships,
            assigned_pings_df["ping_id"] == dedup_memberships["m_ping_id"],
            how="left",
        )
        .drop("m_ping_id")
        .withColumn(
            "ping_stores_array",
            F.coalesce(F.col("ping_stores_array"), F.array().cast("array<string>")),
        )
        .withColumn("overlapping_store_count", F.size(F.col("ping_stores_array")))
        .withColumn("intersecting_store_ids", F.concat_ws(",", F.col("ping_stores_array")))
        .withColumn(
            "catchment_status",
            F.when(F.col("overlapping_store_count") == 0, F.lit(CATCHMENT_STATUS_UNSERVED))
            .when(F.col("overlapping_store_count") == 1, F.lit(CATCHMENT_STATUS_EXCLUSIVE))
            .otherwise(F.lit(CATCHMENT_STATUS_MULTI)),
        )
    )
    return joined


def aggregate_h3_hourly_spark(
    spark,
    enriched_pings_df,
    local_timezone: str = TIMEZONE_LOCAL,
):
    """Aggregate observed hourly & local-date metrics and expand dense 0..23 spine per active cell-date."""
    import pyspark.sql.functions as F

    ist_offset_suffix = resolve_local_offset_iso_suffix(local_timezone)

    unpivoted = enriched_pings_df.select(
        F.col("ping_id"),
        F.col("device_id"),
        F.col("movement_mode"),
        F.col("local_date"),
        F.col("hour_of_day"),
        F.col("ping_stores_array"),
        F.expr("stack(2, 9, h3_res9, 10, h3_res10) as (h3_resolution, hex_id)"),
    )

    observed_hourly = (
        unpivoted.groupBy("h3_resolution", "hex_id", "local_date", "hour_of_day")
        .agg(
            F.count("ping_id").alias("total_pings"),
            F.countDistinct("device_id").alias("distinct_devices"),
            F.sum(F.when(F.col("movement_mode") == MovementMode.STATIONARY_DWELL.value, 1).otherwise(0)).alias(
                "stationary_dwell_pings"
            ),
            F.sum(F.when(F.col("movement_mode") == MovementMode.PEDESTRIAN_WALKING.value, 1).otherwise(0)).alias(
                "pedestrian_pings"
            ),
            F.sum(F.when(F.col("movement_mode") == MovementMode.VEHICULAR_TRANSIT.value, 1).otherwise(0)).alias(
                "vehicular_pings"
            ),
            F.array_sort(F.array_distinct(F.flatten(F.collect_list(F.col("ping_stores_array"))))).alias(
                "_hour_stores_array"
            ),
        )
        .withColumn("observed_overlapping_store_count_in_hour", F.size(F.col("_hour_stores_array")))
        .withColumn("observed_intersecting_store_ids_in_hour", F.concat_ws(",", F.col("_hour_stores_array")))
        .drop("_hour_stores_array")
    )

    local_date_summary = (
        unpivoted.groupBy("h3_resolution", "hex_id", "local_date")
        .agg(
            F.array_sort(F.array_distinct(F.flatten(F.collect_list(F.col("ping_stores_array"))))).alias(
                "_date_stores_array"
            )
        )
        .withColumn("observed_overlapping_store_count_in_local_date", F.size(F.col("_date_stores_array")))
        .withColumn(
            "observed_intersecting_store_ids_in_local_date",
            F.concat_ws(",", F.col("_date_stores_array")),
        )
        .withColumn(
            "observed_catchment_status_in_local_date",
            F.when(F.col("observed_overlapping_store_count_in_local_date") == 0, F.lit(CATCHMENT_STATUS_UNSERVED))
            .when(F.col("observed_overlapping_store_count_in_local_date") == 1, F.lit(CATCHMENT_STATUS_EXCLUSIVE))
            .otherwise(F.lit(CATCHMENT_STATUS_MULTI)),
        )
        .drop("_date_stores_array")
    )

    hours_df = spark.createDataFrame([(h,) for h in HOURS_IN_DAY], ["hour_of_day"])
    spine_df = local_date_summary.crossJoin(hours_df)

    wall_hour_ts = F.to_timestamp(
        F.concat(
            F.col("local_date"),
            F.lit(" "),
            F.lpad(F.col("hour_of_day").cast("string"), 2, "0"),
            F.lit(":00:00"),
        ),
        "yyyy-MM-dd HH:mm:ss",
    )
    utc_hour_ts = F.to_utc_timestamp(wall_hour_ts, local_timezone)

    spine_with_buckets = (
        spine_df.withColumn(
            "utc_hour_bucket",
            F.date_format(utc_hour_ts, "yyyy-MM-dd'T'HH:mm:ss'Z'"),
        )
        .withColumn(
            "ist_hour_bucket",
            F.concat(F.date_format(wall_hour_ts, "yyyy-MM-dd'T'HH:mm:ss"), F.lit(ist_offset_suffix)),
        )
    )

    joined = spine_with_buckets.join(
        observed_hourly,
        on=["h3_resolution", "hex_id", "local_date", "hour_of_day"],
        how="left",
    )

    filled = (
        joined
        .withColumn("total_pings", F.coalesce(F.col("total_pings"), F.lit(0)).cast("long"))
        .withColumn("distinct_devices", F.coalesce(F.col("distinct_devices"), F.lit(0)).cast("long"))
        .withColumn(
            "stationary_dwell_pings",
            F.coalesce(F.col("stationary_dwell_pings"), F.lit(0)).cast("long"),
        )
        .withColumn("pedestrian_pings", F.coalesce(F.col("pedestrian_pings"), F.lit(0)).cast("long"))
        .withColumn("vehicular_pings", F.coalesce(F.col("vehicular_pings"), F.lit(0)).cast("long"))
        .withColumn(
            "observed_overlapping_store_count_in_hour",
            F.coalesce(F.col("observed_overlapping_store_count_in_hour"), F.lit(0)).cast("int"),
        )
        .withColumn(
            "observed_intersecting_store_ids_in_hour",
            F.coalesce(F.col("observed_intersecting_store_ids_in_hour"), F.lit("")),
        )
        .withColumn(
            "observed_catchment_status_in_hour",
            F.when(F.col("total_pings") == 0, F.lit(CATCHMENT_STATUS_NO_OBSERVATION))
            .when(F.col("observed_overlapping_store_count_in_hour") == 0, F.lit(CATCHMENT_STATUS_UNSERVED))
            .when(F.col("observed_overlapping_store_count_in_hour") == 1, F.lit(CATCHMENT_STATUS_EXCLUSIVE))
            .otherwise(F.lit(CATCHMENT_STATUS_MULTI)),
        )
    )

    total_dec = F.col("total_pings").cast("decimal(18,0)")
    non_veh_num = (F.col("stationary_dwell_pings") + F.col("pedestrian_pings")).cast("decimal(18,0)")
    dwell_num = F.col("stationary_dwell_pings").cast("decimal(18,0)")

    with_ratios = (
        filled
        .withColumn(
            "non_vehicular_share",
            F.when(
                F.col("total_pings") > 0,
                F.round((non_veh_num / total_dec).cast("decimal(18,8)"), 4).cast("decimal(10,4)"),
            ).otherwise(F.lit(None).cast("decimal(10,4)")),
        )
        .withColumn(
            "stationary_dwell_ratio",
            F.when(
                F.col("total_pings") > 0,
                F.round((dwell_num / total_dec).cast("decimal(18,8)"), 4).cast("decimal(10,4)"),
            ).otherwise(F.lit(None).cast("decimal(10,4)")),
        )
        .select(*H3_HOURLY_OUTPUT_COLUMNS)
        .orderBy("h3_resolution", "local_date", "hex_id", "hour_of_day")
    )

    return with_ratios


# ==============================================================================
# Safe Writer & Reference Parity Verifier
# ==============================================================================

def write_spark_csv_output(
    df,
    output_dir: str | Path,
    selected_columns: Optional[Sequence[str]] = None,
    sort_columns: Optional[Sequence[str]] = None,
    single_partition: bool = True,
    overwrite: bool = False,
) -> Path:
    """Persist Spark DataFrame safely to CSV directory with deterministic sorting after coalescing."""
    out_path = Path(output_dir).resolve()
    if out_path.exists() and not overwrite:
        raise FileExistsError(
            f"Output directory already exists and overwrite=False: '{out_path}'."
        )
    if selected_columns:
        df = df.select(*selected_columns)
    if single_partition:
        df = df.coalesce(1)
    if sort_columns:
        df = df.sortWithinPartitions(*sort_columns)

    write_mode = "overwrite" if overwrite else "errorifexists"
    (
        df.write.mode(write_mode)
        .option("header", "true")
        .option("nullValue", "")
        .csv(str(out_path))
    )
    logger.info("Wrote Spark CSV output to: %s", out_path)
    return out_path


def compare_hourly_outputs_against_reference(
    spark_rows: Sequence[Dict[str, Any]],
    reference_rows: Sequence[Any],
    max_ratio_delta: Decimal = Decimal("0.0000"),
) -> Dict[str, Any]:
    """Compare Spark hourly output records deterministically against Phase 1A.1 reference rows."""
    ref_map: Dict[Tuple[int, str, str, int], Dict[str, Any]] = {}
    for row in reference_rows:
        d = row.to_csv_dict() if hasattr(row, "to_csv_dict") else dict(row)
        key = (int(d["h3_resolution"]), str(d["hex_id"]), str(d["local_date"]), int(d["hour_of_day"]))
        if key in ref_map:
            raise AssertionError(f"Duplicate reference output row key detected: {key}")
        ref_map[key] = d

    spark_map: Dict[Tuple[int, str, str, int], Dict[str, Any]] = {}
    for row in spark_rows:
        d = dict(row)
        key = (int(d["h3_resolution"]), str(d["hex_id"]), str(d["local_date"]), int(d["hour_of_day"]))
        if key in spark_map:
            raise AssertionError(f"Duplicate Spark output row key detected: {key}")
        spark_map[key] = d

    if set(spark_map.keys()) != set(ref_map.keys()):
        missing = sorted(set(ref_map.keys()) - set(spark_map.keys()))[:5]
        extra = sorted(set(spark_map.keys()) - set(ref_map.keys()))[:5]
        raise AssertionError(
            f"Row key set mismatch: ref={len(ref_map)}, spark={len(spark_map)}, "
            f"missing_sample={missing}, extra_sample={extra}"
        )

    exact_int_fields = (
        "total_pings",
        "distinct_devices",
        "stationary_dwell_pings",
        "pedestrian_pings",
        "vehicular_pings",
        "observed_overlapping_store_count_in_hour",
        "observed_overlapping_store_count_in_local_date",
    )
    exact_str_fields = (
        "utc_hour_bucket",
        "ist_hour_bucket",
        "observed_intersecting_store_ids_in_hour",
        "observed_catchment_status_in_hour",
        "observed_intersecting_store_ids_in_local_date",
        "observed_catchment_status_in_local_date",
    )

    for key, ref_row in ref_map.items():
        spk_row = spark_map[key]
        for field_name in exact_int_fields:
            if int(spk_row[field_name]) != int(ref_row[field_name]):
                raise AssertionError(
                    f"Mismatch at {key} for '{field_name}': spark={spk_row[field_name]!r}, ref={ref_row[field_name]!r}"
                )
        for field_name in exact_str_fields:
            spk_val = "" if spk_row.get(field_name) is None else str(spk_row[field_name])
            ref_val = "" if ref_row.get(field_name) is None else str(ref_row[field_name])
            if spk_val != ref_val:
                raise AssertionError(
                    f"Mismatch at {key} for '{field_name}': spark={spk_val!r}, ref={ref_val!r}"
                )
        for ratio_field in ("non_vehicular_share", "stationary_dwell_ratio"):
            spk_raw = spk_row.get(ratio_field)
            ref_raw = ref_row.get(ratio_field)
            spk_empty = spk_raw is None or str(spk_raw) == ""
            ref_empty = ref_raw is None or str(ref_raw) == ""
            if spk_empty != ref_empty:
                raise AssertionError(
                    f"NULL parity mismatch at {key} for '{ratio_field}': spark={spk_raw!r}, ref={ref_raw!r}"
                )
            if not ref_empty:
                delta = abs(Decimal(str(spk_raw)) - Decimal(str(ref_raw)))
                if delta > max_ratio_delta:
                    raise AssertionError(
                        f"Ratio mismatch at {key} for '{ratio_field}': spark={spk_raw}, ref={ref_raw}, delta={delta}"
                    )

    return {"reconciled": True, "compared_rows": len(ref_map)}


def compare_summary_against_reference(
    spark_validation: Dict[str, int],
    spark_catchment_counts: Dict[str, int],
    spark_resolution_summaries: Dict[int, Dict[str, Any]],
    ref_summary: Dict[str, Any],
) -> Dict[str, Any]:
    """Verify Spark validation counts, ping catchment breakdown, and resolution totals against Phase 1A.1."""
    if int(spark_validation["valid_count"]) != int(ref_summary["valid_pings"]):
        raise AssertionError(
            f"valid_count mismatch: spark={spark_validation['valid_count']}, ref={ref_summary['valid_pings']}"
        )
    if int(spark_validation["invalid_count"]) != int(ref_summary["invalid_pings"]):
        raise AssertionError(
            f"invalid_count mismatch: spark={spark_validation['invalid_count']}, ref={ref_summary['invalid_pings']}"
        )

    for status_key in (CATCHMENT_STATUS_UNSERVED, CATCHMENT_STATUS_EXCLUSIVE, CATCHMENT_STATUS_MULTI):
        spk_val = int(spark_catchment_counts.get(status_key, 0))
        ref_val = int(ref_summary["ping_catchment_status_counts"].get(status_key, 0))
        if spk_val != ref_val:
            raise AssertionError(
                f"Catchment count mismatch for '{status_key}': spark={spk_val}, ref={ref_val}"
            )

    for res in H3_RESOLUTIONS:
        spk_res = spark_resolution_summaries[res]
        ref_res = ref_summary["resolution_summaries"][res]
        for field in (
            "active_cells",
            "active_cell_dates",
            "hourly_rows",
            "zero_activity_rows",
            "total_pings",
            "stationary_dwell_pings",
            "pedestrian_pings",
            "vehicular_pings",
        ):
            if int(spk_res[field]) != int(ref_res[field]):
                raise AssertionError(
                    f"Resolution {res} summary mismatch for '{field}': spark={spk_res[field]}, ref={ref_res[field]}"
                )

    return {"summary_reconciled": True}


def _assignment_record_to_dict(row: Any) -> Dict[str, Any]:
    """Convert an assignment dict, H3PingRecord dataclass, or Spark Row into a plain dictionary."""
    if isinstance(row, dict):
        return dict(row)
    if hasattr(row, "asDict"):
        return row.asDict(recursive=True)
    if is_dataclass(row) and not isinstance(row, type):
        return asdict(row)
    raise TypeError(f"Unsupported assignment record type: {type(row).__name__}")


def _normalize_assignment_timestamp_utc(record: Dict[str, Any], ping_id: str, side: str) -> str:
    """Normalize raw or UTC ISO timestamp using canonical Phase 1A.1 parser/formatter."""
    raw_ts = record.get("event_timestamp_utc")
    if raw_ts is None or (isinstance(raw_ts, str) and not raw_ts.strip()):
        raw_ts = record.get("event_timestamp_raw")
    if raw_ts is None or (isinstance(raw_ts, str) and not raw_ts.strip()):
        raw_ts = record.get("event_timestamp")
    if raw_ts is None or not isinstance(raw_ts, str) or not raw_ts.strip():
        raise AssertionError(f"Missing timestamp for ping_id={ping_id!r} in {side} assignment record.")
    try:
        return format_utc_iso(parse_utc_timestamp(raw_ts))
    except ValueError as exc:
        raise AssertionError(
            f"Malformed timestamp {raw_ts!r} for ping_id={ping_id!r} in {side} assignment record: {exc}"
        ) from exc


def _normalize_assignment_int(value: Any, ping_id: str, field_name: str, side: str) -> int:
    """Parse integer assignment fields strictly without allowing booleans or blanks."""
    if isinstance(value, bool) or value is None or (isinstance(value, str) and not value.strip()):
        raise AssertionError(
            f"Invalid integer value {value!r} for '{field_name}' at ping_id={ping_id!r} ({side})."
        )
    try:
        return int(value)
    except (TypeError, ValueError) as exc:
        raise AssertionError(
            f"Non-integer value {value!r} for '{field_name}' at ping_id={ping_id!r} ({side})."
        ) from exc


def _normalize_assignment_store_ids(value: Any) -> str:
    """Normalize comma-joined or tuple/list store ID collections (empty/None -> '')."""
    if value is None:
        return ""
    if isinstance(value, (list, tuple, set)):
        return ",".join(str(item).strip() for item in value if item is not None and str(item).strip())
    return str(value).strip()


def compare_assignments_against_reference(
    spark_assignment_rows: Sequence[Any],
    reference_enriched_pings: Sequence[Any],
) -> Dict[str, Any]:
    """Compare all 14 H3_ASSIGNMENTS_OUTPUT_COLUMNS field-by-field against Phase 1A.1 reference pings.

    Joins deterministically by ``ping_id`` (independent of input vs. sorted CSV order),
    rejects missing or duplicate ``ping_id`` keys on either side, normalizes timestamps
    via Phase 1A.1 ``parse_utc_timestamp`` / ``format_utc_iso``, and handles empty strings,
    null values, integer fields, and sorted store lists consistently.
    """
    ref_map: Dict[str, Dict[str, Any]] = {}
    for row in reference_enriched_pings:
        d = _assignment_record_to_dict(row)
        raw_id = d.get("ping_id")
        if raw_id is None or not str(raw_id).strip():
            raise AssertionError("Reference assignment record has empty or missing ping_id.")
        ping_id = str(raw_id).strip()
        if ping_id in ref_map:
            raise AssertionError(f"Duplicate reference assignment ping_id detected: {ping_id!r}")
        ref_map[ping_id] = d

    spark_map: Dict[str, Dict[str, Any]] = {}
    for row in spark_assignment_rows:
        d = _assignment_record_to_dict(row)
        raw_id = d.get("ping_id")
        if raw_id is None or not str(raw_id).strip():
            raise AssertionError("Spark assignment record has empty or missing ping_id.")
        ping_id = str(raw_id).strip()
        if ping_id in spark_map:
            raise AssertionError(f"Duplicate Spark assignment ping_id detected: {ping_id!r}")
        spark_map[ping_id] = d

    if len(spark_assignment_rows) != len(reference_enriched_pings) or set(spark_map.keys()) != set(ref_map.keys()):
        missing = sorted(set(ref_map.keys()) - set(spark_map.keys()))[:5]
        extra = sorted(set(spark_map.keys()) - set(ref_map.keys()))[:5]
        raise AssertionError(
            f"Assignment ping_id key set mismatch: ref={len(ref_map)}, spark={len(spark_map)}, "
            f"missing_sample={missing}, extra_sample={extra}"
        )

    exact_str_fields = (
        "ping_id",
        "device_id",
        "local_date",
        "utc_hour_bucket",
        "ist_hour_bucket",
        "movement_mode",
        "data_provenance",
        "h3_res9",
        "h3_res10",
        "catchment_status",
    )
    int_fields = ("hour_of_day", "overlapping_store_count")

    for ping_id, ref_rec in ref_map.items():
        spk_rec = spark_map[ping_id]
        for field_name in H3_ASSIGNMENTS_OUTPUT_COLUMNS:
            if field_name == "event_timestamp_raw":
                spk_ts = _normalize_assignment_timestamp_utc(spk_rec, ping_id, "spark")
                ref_ts = _normalize_assignment_timestamp_utc(ref_rec, ping_id, "reference")
                if spk_ts != ref_ts:
                    raise AssertionError(
                        f"Assignment timestamp mismatch at ping_id={ping_id!r}: spark={spk_ts!r}, ref={ref_ts!r}"
                    )
            elif field_name in int_fields:
                spk_int = _normalize_assignment_int(spk_rec.get(field_name), ping_id, field_name, "spark")
                ref_int = _normalize_assignment_int(ref_rec.get(field_name), ping_id, field_name, "reference")
                if spk_int != ref_int:
                    raise AssertionError(
                        f"Assignment mismatch at ping_id={ping_id!r} for '{field_name}': spark={spk_int}, ref={ref_int}"
                    )
            elif field_name == "intersecting_store_ids":
                spk_stores = _normalize_assignment_store_ids(spk_rec.get("intersecting_store_ids"))
                ref_stores = _normalize_assignment_store_ids(ref_rec.get("intersecting_store_ids"))
                if spk_stores != ref_stores:
                    raise AssertionError(
                        f"Assignment mismatch at ping_id={ping_id!r} for 'intersecting_store_ids': "
                        f"spark={spk_stores!r}, ref={ref_stores!r}"
                    )
            elif field_name in exact_str_fields:
                spk_val = "" if spk_rec.get(field_name) is None else str(spk_rec.get(field_name))
                ref_val = "" if ref_rec.get(field_name) is None else str(ref_rec.get(field_name))
                if spk_val != ref_val:
                    raise AssertionError(
                        f"Assignment mismatch at ping_id={ping_id!r} for '{field_name}': "
                        f"spark={spk_val!r}, ref={ref_val!r}"
                    )
            else:  # pragma: no cover - defensive guard for future schema drift
                raise AssertionError(f"Unhandled assignment parity column: {field_name!r}")

    return {"assignments_reconciled": True, "compared_assignments": len(ref_map)}


# ==============================================================================
# Orchestrator & CLI
# ==============================================================================

def _build_resolution_summaries(hourly_collected: Sequence[Dict[str, Any]]) -> Dict[int, Dict[str, Any]]:
    summaries: Dict[int, Dict[str, Any]] = {}
    for res in H3_RESOLUTIONS:
        sub = [r for r in hourly_collected if int(r["h3_resolution"]) == res]
        summaries[res] = {
            "active_cells": len({r["hex_id"] for r in sub}),
            "active_cell_dates": len({(r["hex_id"], r["local_date"]) for r in sub}),
            "hourly_rows": len(sub),
            "zero_activity_rows": sum(1 for r in sub if int(r["total_pings"]) == 0),
            "total_pings": sum(int(r["total_pings"]) for r in sub),
            "stationary_dwell_pings": sum(int(r["stationary_dwell_pings"]) for r in sub),
            "pedestrian_pings": sum(int(r["pedestrian_pings"]) for r in sub),
            "vehicular_pings": sum(int(r["vehicular_pings"]) for r in sub),
        }
    return summaries


def run_h3_spark_aggregation(
    config: Optional[H3SparkConfig] = None,
    spark_session=None,
    write_csv: bool = True,
    write_assignments: bool = False,
    verify_against_reference: bool = False,
) -> Dict[str, Any]:
    """Execute end-to-end Phase 1B PySpark H3 spatial-temporal aggregation pipeline."""
    cfg = config or H3SparkConfig()

    validate_input_files_preflight(cfg)
    if write_csv or write_assignments:
        validate_output_destinations_preflight(
            cfg, write_hourly=write_csv, write_assignments=write_assignments
        )

    close_session = False
    if spark_session is not None:
        validate_spark_session_compatibility(spark_session, cfg, check_jvm_caps=False)
    else:
        spark_session = create_h3_spark_session(cfg)
        close_session = True

    try:
        import pyspark.sql.functions as F

        valid_pings_df, val_stats = load_and_validate_pings_spark(spark_session, cfg)
        assigned_df = assign_h3_and_temporal_spark(valid_pings_df, local_timezone=cfg.local_timezone)
        enriched_df = enrich_memberships_spark(spark_session, assigned_df, cfg)
        hourly_df = aggregate_h3_hourly_spark(
            spark_session, enriched_df, local_timezone=cfg.local_timezone
        )

        # Force evaluation & compute summaries before disk writes
        hourly_collected = [r.asDict(recursive=True) for r in hourly_df.collect()]
        resolution_summaries = _build_resolution_summaries(hourly_collected)

        catchment_rows = enriched_df.groupBy("catchment_status").count().collect()
        catchment_map = {str(r["catchment_status"]): int(r["count"]) for r in catchment_rows}
        ping_catchment_status_counts = {
            CATCHMENT_STATUS_UNSERVED: catchment_map.get(CATCHMENT_STATUS_UNSERVED, 0),
            CATCHMENT_STATUS_EXCLUSIVE: catchment_map.get(CATCHMENT_STATUS_EXCLUSIVE, 0),
            CATCHMENT_STATUS_MULTI: catchment_map.get(CATCHMENT_STATUS_MULTI, 0),
        }

        parity_result = None
        if verify_against_reference:
            from src.h3_aggregation import H3AggregationConfig

            ref = run_h3_aggregation(
                H3AggregationConfig(
                    mobility_input_path=cfg.mobility_input_path,
                    memberships_input_path=cfg.memberships_input_path,
                    local_timezone=cfg.local_timezone,
                    fail_on_invalid=cfg.fail_on_invalid,
                ),
                write_csv=False,
            )
            hourly_parity = compare_hourly_outputs_against_reference(hourly_collected, ref["hourly_rows"])
            summary_parity = compare_summary_against_reference(
                val_stats,
                ping_catchment_status_counts,
                resolution_summaries,
                ref["summary"],
            )
            parity_result = {**hourly_parity, **summary_parity}

        outputs: Dict[str, Optional[str]] = {"h3_hourly_activity": None, "h3_ping_assignments": None}
        if write_csv:
            validate_output_destinations_preflight(cfg, write_hourly=True, write_assignments=write_assignments)
            outputs["h3_hourly_activity"] = str(
                write_spark_csv_output(
                    hourly_df,
                    cfg.get_hourly_output_path(),
                    selected_columns=H3_HOURLY_OUTPUT_COLUMNS,
                    sort_columns=("h3_resolution", "local_date", "hex_id", "hour_of_day"),
                    single_partition=True,
                    overwrite=cfg.overwrite,
                )
            )
        if write_assignments:
            outputs["h3_ping_assignments"] = str(
                write_spark_csv_output(
                    enriched_df,
                    cfg.get_assignments_output_path(),
                    selected_columns=H3_ASSIGNMENTS_OUTPUT_COLUMNS,
                    sort_columns=("event_timestamp_raw", "ping_id"),
                    single_partition=True,
                    overwrite=cfg.overwrite,
                )
            )

        return {
            "status": "SUCCESS",
            "validation": val_stats,
            "ping_catchment_status_counts": ping_catchment_status_counts,
            "resolution_counts": resolution_summaries,
            "hourly_rows": hourly_collected,
            "parity": parity_result,
            "outputs": outputs,
        }
    finally:
        if close_session:
            spark_session.stop()


def main() -> None:
    """CLI entrypoint for Phase 1B PySpark H3 spatial-temporal aggregation."""
    parser = argparse.ArgumentParser(
        description="GeoPulse Week 4 Phase 1B — PySpark H3 Spatial-Temporal Aggregation"
    )
    parser.add_argument("--mobility-input", default=DEFAULT_MOBILITY_PATH)
    parser.add_argument("--memberships-input", default=DEFAULT_MEMBERSHIPS_PATH)
    parser.add_argument("--output-dir", default=DEFAULT_SPARK_OUTPUT_DIR)
    parser.add_argument("--timezone", default=TIMEZONE_LOCAL)
    parser.add_argument("--fail-on-invalid", action="store_true", default=False)
    parser.add_argument("--overwrite", action="store_true", default=False)
    parser.add_argument("--dry-run", action="store_true", default=False)
    parser.add_argument("--write-assignments", action="store_true", default=False)
    parser.add_argument("--verify-reference", action="store_true", default=False)
    args = parser.parse_args()

    cfg = H3SparkConfig(
        mobility_input_path=args.mobility_input,
        memberships_input_path=args.memberships_input,
        output_dir=args.output_dir,
        local_timezone=args.timezone,
        fail_on_invalid=args.fail_on_invalid,
        overwrite=args.overwrite,
    )
    res = run_h3_spark_aggregation(
        cfg,
        write_csv=not args.dry_run,
        write_assignments=args.write_assignments and not args.dry_run,
        verify_against_reference=args.verify_reference,
    )
    print(f"Validation: {res['validation']}")
    print(f"Catchment counts: {res['ping_catchment_status_counts']}")
    print(f"Resolution counts: {res['resolution_counts']}")
    print(f"Outputs: {res['outputs']}")


if __name__ == "__main__":
    main()
