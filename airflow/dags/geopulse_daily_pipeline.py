"""GeoPulse Week 4 (Phase 2B): Daily Apache Airflow Orchestration DAG.

Pipeline Topology (Strictly Sequential):
    preflight_check -> pyspark_h3_daily -> dbt_debug -> dbt_run -> dbt_test

Architecture & Data Lineage Boundaries:
- ``pyspark_h3_daily`` executes the validated Phase 1B PySpark + scalar H3
  aggregation pipeline using the isolated container Spark virtualenv
  (``/opt/geopulse/venvs/spark/bin/python``) and Linux OpenJDK 11, writing local
  CSV output into a date-scoped partition directory:
  ``/opt/geopulse/data/processed/week4_h3_spark/run_date={{ ds }}``.
- ``dbt_debug``, ``dbt_run``, and ``dbt_test`` execute the existing Week 3 dbt
  project (``/opt/geopulse/dbt/geopulse_analytics``) using the isolated container
  dbt virtualenv (``/opt/geopulse/venvs/dbt/bin/dbt``) against Snowflake
  ``GEOPULSE_DB.RAW`` landing tables (``raw_mobility_pings`` and
  ``raw_store_catchment_memberships``).
- There is currently no automated ingestion loader connecting local Phase 1B
  H3 CSV outputs to Snowflake, and no H3 dbt models exist yet.
"""

from __future__ import annotations

from datetime import timedelta

import pendulum
from airflow import DAG
from airflow.operators.bash import BashOperator


SPARK_PYTHON_BIN = "/opt/geopulse/venvs/spark/bin/python"
DBT_BIN = "/opt/geopulse/venvs/dbt/bin/dbt"
PROJECT_ROOT = "/opt/geopulse"
MOBILITY_INPUT_PATH = "/opt/geopulse/data/raw/synthetic_mobility_pings.csv"
MEMBERSHIPS_INPUT_PATH = "/opt/geopulse/data/processed/store_catchment_memberships"
SPARK_RUN_OUTPUT_DIR = "/opt/geopulse/data/processed/week4_h3_spark/run_date={{ ds }}"
DBT_PROJECT_DIR = "/opt/geopulse/dbt/geopulse_analytics"
DBT_PROFILES_DIR = "/opt/geopulse/dbt_profiles"
DBT_TARGET_PATH = "/tmp/dbt_target/{{ ds }}"
DBT_LOG_PATH = "/tmp/dbt_logs/{{ ds }}"


PREFLIGHT_BASH_COMMAND = f"""
set -euo pipefail
cd "{PROJECT_ROOT}"

test -x "{SPARK_PYTHON_BIN}"
test -n "${{JAVA_HOME:-}}"
test -x "${{JAVA_HOME}}/bin/java"

export PYTHONPATH="{PROJECT_ROOT}:${{PYTHONPATH:-}}"
"{SPARK_PYTHON_BIN}" - "{SPARK_RUN_OUTPUT_DIR}" <<'PYEOF'
from pathlib import Path
import sys

from src.h3_spark_aggregation import (
    H3SparkConfig,
    MIN_AVAILABLE_RAM_BYTES,
    validate_input_files_preflight,
    validate_output_destinations_preflight,
    validate_runtime_prerequisites,
)


def read_proc_memavailable_bytes(meminfo_path: Path = Path("/proc/meminfo")) -> int:
    if not meminfo_path.is_file():
        raise RuntimeError(f"Missing Linux meminfo file: {{meminfo_path}}")
    for line in meminfo_path.read_text(encoding="utf-8").splitlines():
        if line.startswith("MemAvailable:"):
            parts = line.split()
            if len(parts) >= 2 and parts[1].isdigit():
                return int(parts[1]) * 1024
            break
    raise RuntimeError(f"Unable to parse MemAvailable from {{meminfo_path}}")


def _min_cgroup_v2_headroom(rel_path: str, cgroup_root: Path) -> int | None:
    parts = [p for p in rel_path.strip("/").split("/") if p]
    candidates = [cgroup_root]
    cur = cgroup_root
    for part in parts:
        cur = cur / part
        if cur.is_dir():
            candidates.append(cur)

    checked_dirs = 0
    min_headroom: int | None = None
    for cg_dir in candidates:
        max_file = cg_dir / "memory.max"
        cur_file = cg_dir / "memory.current"
        if not max_file.is_file() and not cur_file.is_file():
            continue
        if not max_file.is_file() or not cur_file.is_file():
            raise RuntimeError(f"Incomplete cgroup v2 memory files in {{cg_dir}}")
        checked_dirs += 1
        raw_max = max_file.read_text(encoding="utf-8").strip()
        raw_cur = cur_file.read_text(encoding="utf-8").strip()
        if not raw_cur.isdigit():
            raise RuntimeError(f"Unparseable cgroup v2 memory.current={{raw_cur!r}} in {{cg_dir}}")
        if raw_max == "max":
            continue
        if not raw_max.isdigit():
            raise RuntimeError(f"Unparseable cgroup v2 memory.max={{raw_max!r}} in {{cg_dir}}")
        headroom = int(raw_max) - int(raw_cur)
        min_headroom = headroom if min_headroom is None else min(min_headroom, headroom)
    if checked_dirs == 0:
        raise RuntimeError(f"No readable cgroup v2 memory control files found under {{cgroup_root}}")
    return min_headroom


def _min_cgroup_v1_headroom(rel_path: str, cg_v1_root: Path) -> int | None:
    if not (cg_v1_root / "memory.limit_in_bytes").is_file() or not (cg_v1_root / "memory.usage_in_bytes").is_file():
        raise RuntimeError(f"Missing cgroup v1 memory files under {{cg_v1_root}}")

    parts = [p for p in rel_path.strip("/").split("/") if p]
    candidates = [cg_v1_root]
    cur = cg_v1_root
    for part in parts:
        cur = cur / part
        if cur.is_dir():
            candidates.append(cur)

    min_headroom: int | None = None
    unlimited_sentinel = 1 << 50  # 1 PiB: standard kernel sentinel (~2^63) exceeds this cleanly
    for cg_dir in candidates:
        lim_file = cg_dir / "memory.limit_in_bytes"
        use_file = cg_dir / "memory.usage_in_bytes"
        if not lim_file.is_file() and not use_file.is_file():
            continue
        if not lim_file.is_file() or not use_file.is_file():
            raise RuntimeError(f"Incomplete cgroup v1 memory files in {{cg_dir}}")
        raw_lim = lim_file.read_text(encoding="utf-8").strip()
        raw_use = use_file.read_text(encoding="utf-8").strip()
        if not raw_lim.isdigit() or not raw_use.isdigit():
            raise RuntimeError(f"Unparseable cgroup v1 files in {{cg_dir}}: limit={{raw_lim!r}}, usage={{raw_use!r}}")
        lim = int(raw_lim)
        use = int(raw_use)
        if lim >= unlimited_sentinel:
            continue
        headroom = lim - use
        min_headroom = headroom if min_headroom is None else min(min_headroom, headroom)
    return min_headroom


def verify_linux_cgroup_and_meminfo(
    min_bytes: int = MIN_AVAILABLE_RAM_BYTES,
    proc_cgroup: Path = Path("/proc/self/cgroup"),
    meminfo_path: Path = Path("/proc/meminfo"),
    cg_v2_root: Path = Path("/sys/fs/cgroup"),
    cg_v1_root: Path = Path("/sys/fs/cgroup/memory"),
) -> None:
    mem_avail = read_proc_memavailable_bytes(meminfo_path)
    if mem_avail < min_bytes:
        raise RuntimeError(
            f"/proc/meminfo MemAvailable is {{mem_avail / 1024**3:.2f}} GiB, below mandatory 4.00 GiB gate."
        )

    if not proc_cgroup.is_file():
        raise RuntimeError(f"Cannot interpret cgroup configuration: missing {{proc_cgroup}}")

    v2_rel = None
    v1_rel = None
    for line in proc_cgroup.read_text(encoding="utf-8").splitlines():
        fields = line.split(":", 2)
        if len(fields) != 3:
            continue
        _hid, controllers, path = fields
        ctrl_list = [c for c in controllers.split(",") if c]
        if controllers == "":
            v2_rel = path
        elif "memory" in ctrl_list:
            v1_rel = path

    if v2_rel is not None and (cg_v2_root / "cgroup.controllers").is_file():
        headroom = _min_cgroup_v2_headroom(v2_rel, cg_v2_root)
    elif v1_rel is not None and (cg_v1_root / "memory.limit_in_bytes").is_file():
        headroom = _min_cgroup_v1_headroom(v1_rel, cg_v1_root)
    else:
        raise RuntimeError(
            "Unable to determine cgroup v1 or cgroup v2 memory controller reliably; failing safely."
        )

    if headroom is not None and headroom < min_bytes:
        raise RuntimeError(
            f"Effective cgroup memory headroom is {{headroom / 1024**3:.2f}} GiB, below mandatory 4.00 GiB gate."
        )


output_dir = sys.argv[1]
verify_linux_cgroup_and_meminfo()
validate_runtime_prerequisites()

cfg = H3SparkConfig(
    mobility_input_path="{MOBILITY_INPUT_PATH}",
    memberships_input_path="{MEMBERSHIPS_INPUT_PATH}",
    output_dir=output_dir,
    fail_on_invalid=True,
    overwrite=False,
)
validate_input_files_preflight(cfg)
validate_output_destinations_preflight(cfg, write_hourly=True, write_assignments=False)
if Path(output_dir).exists():
    raise FileExistsError(
        f"Logical-date output directory already exists (overwrite forbidden): '{{output_dir}}'"
    )
PYEOF
""".strip()


PYSPARK_H3_BASH_COMMAND = f"""
set -euo pipefail
cd "{PROJECT_ROOT}"
export PYSPARK_PYTHON="{SPARK_PYTHON_BIN}"
export PYSPARK_DRIVER_PYTHON="{SPARK_PYTHON_BIN}"
exec "{SPARK_PYTHON_BIN}" -m src.h3_spark_aggregation \\
  --mobility-input "{MOBILITY_INPUT_PATH}" \\
  --memberships-input "{MEMBERSHIPS_INPUT_PATH}" \\
  --output-dir "{SPARK_RUN_OUTPUT_DIR}" \\
  --timezone "Asia/Kolkata" \\
  --fail-on-invalid
""".strip()


DBT_DEBUG_BASH_COMMAND = f"""
set -euo pipefail
cd "{PROJECT_ROOT}"
exec "{DBT_BIN}" debug \\
  --project-dir "{DBT_PROJECT_DIR}" \\
  --profiles-dir "{DBT_PROFILES_DIR}" \\
  --target "prod" \\
  --target-path "{DBT_TARGET_PATH}" \\
  --log-path "{DBT_LOG_PATH}"
""".strip()


DBT_RUN_BASH_COMMAND = f"""
set -euo pipefail
cd "{PROJECT_ROOT}"
exec "{DBT_BIN}" run \\
  --project-dir "{DBT_PROJECT_DIR}" \\
  --profiles-dir "{DBT_PROFILES_DIR}" \\
  --target "prod" \\
  --target-path "{DBT_TARGET_PATH}" \\
  --log-path "{DBT_LOG_PATH}"
""".strip()


DBT_TEST_BASH_COMMAND = f"""
set -euo pipefail
cd "{PROJECT_ROOT}"
exec "{DBT_BIN}" test \\
  --project-dir "{DBT_PROJECT_DIR}" \\
  --profiles-dir "{DBT_PROFILES_DIR}" \\
  --target "prod" \\
  --target-path "{DBT_TARGET_PATH}" \\
  --log-path "{DBT_LOG_PATH}"
""".strip()


with DAG(
    dag_id="geopulse_daily_pipeline",
    description=(
        "GeoPulse Week 4 daily sequential orchestration: "
        "preflight RAM/input checks -> PySpark H3 local aggregation -> Snowflake dbt debug/run/test"
    ),
    schedule="0 2 * * *",
    start_date=pendulum.datetime(2026, 12, 1, 2, 0, tz="Asia/Kolkata"),
    catchup=False,
    max_active_runs=1,
    max_active_tasks=1,
    default_args={
        "owner": "geopulse",
        "depends_on_past": False,
        "retries": 0,
    },
    tags=["geopulse", "week4", "h3", "pyspark", "dbt"],
) as dag:
    preflight_check = BashOperator(
        task_id="preflight_check",
        bash_command=PREFLIGHT_BASH_COMMAND,
        env=None,
        retries=0,
        execution_timeout=timedelta(minutes=3),
    )

    pyspark_h3_daily = BashOperator(
        task_id="pyspark_h3_daily",
        bash_command=PYSPARK_H3_BASH_COMMAND,
        env=None,
        retries=0,
        execution_timeout=timedelta(minutes=20),
    )

    dbt_debug = BashOperator(
        task_id="dbt_debug",
        bash_command=DBT_DEBUG_BASH_COMMAND,
        env=None,
        retries=1,
        retry_delay=timedelta(minutes=2),
        execution_timeout=timedelta(minutes=3),
    )

    dbt_run = BashOperator(
        task_id="dbt_run",
        bash_command=DBT_RUN_BASH_COMMAND,
        env=None,
        retries=1,
        retry_delay=timedelta(minutes=3),
        execution_timeout=timedelta(minutes=15),
    )

    dbt_test = BashOperator(
        task_id="dbt_test",
        bash_command=DBT_TEST_BASH_COMMAND,
        env=None,
        retries=0,
        execution_timeout=timedelta(minutes=10),
    )

    preflight_check >> pyspark_h3_daily >> dbt_debug >> dbt_run >> dbt_test
