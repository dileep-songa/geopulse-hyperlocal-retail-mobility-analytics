"""Offline structural, AST, contract, and memory-guard tests for Week 4 Airflow DAG.

Runs completely offline on Windows without Apache Airflow installed, without Docker/WSL2,
and without launching Spark, JVM, dbt, or Snowflake connections.
"""

from __future__ import annotations

import ast
from datetime import datetime, timedelta
import importlib.util
from pathlib import Path
import re
import sys
import tempfile
import types
import unittest
from unittest import mock
from zoneinfo import ZoneInfo


REPO_ROOT = Path(__file__).resolve().parents[1]
DAG_FILE = REPO_ROOT / "airflow" / "dags" / "geopulse_daily_pipeline.py"


class _FakeDAG:
    """Minimal Airflow DAG double capturing configuration and attached tasks."""

    def __init__(self, **kwargs):
        self.kwargs = kwargs
        self.dag_id = kwargs.get("dag_id")
        self.schedule = kwargs.get("schedule")
        self.start_date = kwargs.get("start_date")
        self.catchup = kwargs.get("catchup")
        self.max_active_runs = kwargs.get("max_active_runs")
        self.max_active_tasks = kwargs.get("max_active_tasks")
        self.default_args = kwargs.get("default_args", {})
        self.tasks = []

    def __enter__(self):
        _FakeDAG._current = self
        return self

    def __exit__(self, exc_type, exc, tb):
        _FakeDAG._current = None
        return False


_FakeDAG._current = None


class _FakeBashOperator:
    """Minimal BashOperator double recording task config and >> dependencies."""

    def __init__(self, **kwargs):
        self.task_id = kwargs["task_id"]
        self.bash_command = kwargs["bash_command"]
        self.env = kwargs.get("env", "__UNSET__")
        self.append_env = kwargs.get("append_env")
        self.retries = kwargs.get("retries")
        self.retry_delay = kwargs.get("retry_delay")
        self.execution_timeout = kwargs.get("execution_timeout")
        self.downstream_task_ids = []
        self.upstream_task_ids = []
        if _FakeDAG._current is not None:
            _FakeDAG._current.tasks.append(self)

    def __rshift__(self, other):
        self.downstream_task_ids.append(other.task_id)
        other.upstream_task_ids.append(self.task_id)
        return other


def _load_dag_module_with_stubs():
    """Import the DAG module cleanly under stubbed airflow and pendulum modules."""
    fake_airflow = types.ModuleType("airflow")
    fake_airflow.DAG = _FakeDAG

    fake_operators = types.ModuleType("airflow.operators")
    fake_bash = types.ModuleType("airflow.operators.bash")
    fake_bash.BashOperator = _FakeBashOperator

    fake_pendulum = types.ModuleType("pendulum")

    def _pendulum_datetime(year, month, day, hour=0, minute=0, second=0, tz="UTC"):
        return datetime(year, month, day, hour, minute, second, tzinfo=ZoneInfo(tz))

    fake_pendulum.datetime = _pendulum_datetime

    stub_modules = {
        "airflow": fake_airflow,
        "airflow.operators": fake_operators,
        "airflow.operators.bash": fake_bash,
        "pendulum": fake_pendulum,
    }
    spec = importlib.util.spec_from_file_location("geopulse_daily_pipeline_testmod", DAG_FILE)
    module = importlib.util.module_from_spec(spec)
    with mock.patch.dict(sys.modules, stub_modules):
        spec.loader.exec_module(module)
    return module


def _extract_preflight_python_namespace(bash_command: str):
    """Extract and compile the embedded preflight Python block without executing its CLI body."""
    match = re.search(r"<<'PYEOF'\n(.*)\nPYEOF", bash_command, re.DOTALL)
    if not match:
        raise AssertionError("Unable to locate PYEOF Python block inside PREFLIGHT_BASH_COMMAND")
    py_code = match.group(1)
    # Keep function definitions and imports while stopping before side-effectful CLI call
    body_prefix = py_code.split("output_dir = sys.argv[1]", 1)[0]
    ns = {}
    fake_src = types.ModuleType("src")
    fake_h3_spk = types.ModuleType("src.h3_spark_aggregation")
    fake_h3_spk.H3SparkConfig = object
    fake_h3_spk.MIN_AVAILABLE_RAM_BYTES = 4 * 1024 ** 3
    fake_h3_spk.validate_input_files_preflight = lambda cfg: None
    fake_h3_spk.validate_output_destinations_preflight = lambda cfg, **kw: None
    fake_h3_spk.validate_runtime_prerequisites = lambda: None
    with mock.patch.dict(sys.modules, {"src": fake_src, "src.h3_spark_aggregation": fake_h3_spk}):
        exec(compile(body_prefix, "<preflight_embedded>", "exec"), ns)
    return ns, py_code


class TestAirflowDagIntegrity(unittest.TestCase):
    """Offline structural and safety verification for airflow/dags/geopulse_daily_pipeline.py."""

    def test_no_forbidden_heavy_imports_or_secret_literals_in_ast(self):
        source = DAG_FILE.read_text(encoding="utf-8")
        tree = ast.parse(source, filename=str(DAG_FILE))

        forbidden_roots = {"pyspark", "h3", "pandas", "dbt", "snowflake"}
        imported_roots = set()
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                for alias in node.names:
                    imported_roots.add(alias.name.split(".")[0])
            elif isinstance(node, ast.ImportFrom) and node.module:
                imported_roots.add(node.module.split(".")[0])

        self.assertTrue(
            imported_roots.isdisjoint(forbidden_roots),
            f"DAG module must not import heavy/cloud runtime deps at parse time: {imported_roots & forbidden_roots}",
        )
        self.assertIn("airflow", imported_roots)
        self.assertIn("pendulum", imported_roots)

        # Ensure zero hardcoded credentials, private keys, or destructive deletion commands
        secret_patterns = [
            r"BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY",
            r"SNOWFLAKE_PASSWORD\s*=",
            r"--password\s+['\"][^$]",
            r"\brm\s+-rf\b",
        ]
        for pattern in secret_patterns:
            self.assertIsNone(re.search(pattern, source, re.IGNORECASE), f"Forbidden pattern matched: {pattern}")

    def test_dag_configuration_topology_and_env_inheritance(self):
        mod = _load_dag_module_with_stubs()
        dag = mod.dag

        self.assertEqual(dag.dag_id, "geopulse_daily_pipeline")
        self.assertEqual(dag.schedule, "0 2 * * *")
        self.assertEqual(getattr(dag.start_date.tzinfo, "key", None), "Asia/Kolkata")
        self.assertIs(dag.catchup, False)
        self.assertEqual(dag.max_active_runs, 1)
        self.assertEqual(dag.max_active_tasks, 1)
        self.assertEqual(dag.default_args.get("depends_on_past"), False)

        tasks_by_id = {t.task_id: t for t in dag.tasks}
        expected_order = [
            "preflight_check",
            "pyspark_h3_daily",
            "dbt_debug",
            "dbt_run",
            "dbt_test",
        ]
        self.assertEqual([t.task_id for t in dag.tasks], expected_order)

        # Strict linear chain: preflight_check >> pyspark_h3_daily >> dbt_debug >> dbt_run >> dbt_test
        self.assertEqual(tasks_by_id["preflight_check"].upstream_task_ids, [])
        self.assertEqual(tasks_by_id["preflight_check"].downstream_task_ids, ["pyspark_h3_daily"])
        self.assertEqual(tasks_by_id["pyspark_h3_daily"].upstream_task_ids, ["preflight_check"])
        self.assertEqual(tasks_by_id["pyspark_h3_daily"].downstream_task_ids, ["dbt_debug"])
        self.assertEqual(tasks_by_id["dbt_debug"].upstream_task_ids, ["pyspark_h3_daily"])
        self.assertEqual(tasks_by_id["dbt_debug"].downstream_task_ids, ["dbt_run"])
        self.assertEqual(tasks_by_id["dbt_run"].upstream_task_ids, ["dbt_debug"])
        self.assertEqual(tasks_by_id["dbt_run"].downstream_task_ids, ["dbt_test"])
        self.assertEqual(tasks_by_id["dbt_test"].upstream_task_ids, ["dbt_run"])
        self.assertEqual(tasks_by_id["dbt_test"].downstream_task_ids, [])

        # Environment inheritance: env=None so BashOperator inherits container env untouched
        for task in dag.tasks:
            self.assertIsNone(task.env, f"Task '{task.task_id}' must use env=None to inherit container env")
            self.assertIsInstance(task.execution_timeout, timedelta)
            self.assertGreater(task.execution_timeout.total_seconds(), 0)

        # Retry & timeout policy
        self.assertEqual(tasks_by_id["preflight_check"].retries, 0)
        self.assertEqual(tasks_by_id["pyspark_h3_daily"].retries, 0)
        self.assertEqual(tasks_by_id["dbt_debug"].retries, 1)
        self.assertEqual(tasks_by_id["dbt_run"].retries, 1)
        self.assertEqual(tasks_by_id["dbt_test"].retries, 0)

    def test_task_commands_paths_and_overwrite_protections(self):
        mod = _load_dag_module_with_stubs()
        tasks_by_id = {t.task_id: t for t in mod.dag.tasks}

        pre_cmd = tasks_by_id["preflight_check"].bash_command
        self.assertIn('test -x "${JAVA_HOME}/bin/java"', pre_cmd)
        self.assertIn('test -x "/opt/geopulse/venvs/spark/bin/python"', pre_cmd)
        self.assertIn("validate_runtime_prerequisites()", pre_cmd)
        self.assertIn("validate_input_files_preflight(cfg)", pre_cmd)
        self.assertIn("validate_output_destinations_preflight(cfg, write_hourly=True, write_assignments=False)", pre_cmd)
        self.assertIn("overwrite=False", pre_cmd)
        self.assertIn("/opt/geopulse/data/processed/week4_h3_spark/run_date={{ ds }}", pre_cmd)

        spk_cmd = tasks_by_id["pyspark_h3_daily"].bash_command
        self.assertIn("/opt/geopulse/venvs/spark/bin/python", spk_cmd)
        self.assertIn("-m src.h3_spark_aggregation", spk_cmd)
        self.assertIn('--mobility-input "/opt/geopulse/data/raw/synthetic_mobility_pings.csv"', spk_cmd)
        self.assertIn('--memberships-input "/opt/geopulse/data/processed/store_catchment_memberships"', spk_cmd)
        self.assertIn('--output-dir "/opt/geopulse/data/processed/week4_h3_spark/run_date={{ ds }}"', spk_cmd)
        self.assertIn('--timezone "Asia/Kolkata"', spk_cmd)
        self.assertIn("--fail-on-invalid", spk_cmd)
        self.assertNotIn("--overwrite", spk_cmd)
        self.assertNotIn("--dry-run", spk_cmd)

        for dbt_task_id, subcmd in [("dbt_debug", "debug"), ("dbt_run", "run"), ("dbt_test", "test")]:
            cmd = tasks_by_id[dbt_task_id].bash_command
            self.assertIn('"/opt/geopulse/venvs/dbt/bin/dbt" ' + subcmd, cmd)
            self.assertIn('--project-dir "/opt/geopulse/dbt/geopulse_analytics"', cmd)
            self.assertIn('--profiles-dir "/opt/geopulse/dbt_profiles"', cmd)
            self.assertIn('--target "prod"', cmd)
            self.assertIn('--target-path "/tmp/dbt_target/{{ ds }}"', cmd)
            self.assertIn('--log-path "/tmp/dbt_logs/{{ ds }}"', cmd)
            self.assertNotIn("week4_h3", cmd.lower())

    def test_preflight_cgroup_v1_v2_and_meminfo_safeguards(self):
        mod = _load_dag_module_with_stubs()
        tasks_by_id = {t.task_id: t for t in mod.dag.tasks}
        ns, _ = _extract_preflight_python_namespace(tasks_by_id["preflight_check"].bash_command)
        verify_fn = ns["verify_linux_cgroup_and_meminfo"]
        four_gib = 4 * 1024 ** 3

        with tempfile.TemporaryDirectory() as tmpdir:
            root = Path(tmpdir)
            meminfo = root / "meminfo"
            meminfo.write_text(f"MemTotal:       16000000 kB\nMemAvailable:   {5 * 1024 * 1024} kB\n", encoding="utf-8")

            # 1. cgroup v2 with finite ancestor limit >= 4 GiB remaining passes
            cg2 = root / "cg2"
            child2 = cg2 / "docker" / "container1"
            child2.mkdir(parents=True)
            (cg2 / "cgroup.controllers").write_text("memory cpu\n", encoding="utf-8")
            (cg2 / "memory.max").write_text(str(6 * 1024 ** 3), encoding="utf-8")
            (cg2 / "memory.current").write_text(str(1 * 1024 ** 3), encoding="utf-8")
            (cg2 / "docker" / "memory.max").write_text("max", encoding="utf-8")
            (cg2 / "docker" / "memory.current").write_text(str(512 * 1024 ** 2), encoding="utf-8")
            (child2 / "memory.max").write_text("max", encoding="utf-8")
            (child2 / "memory.current").write_text(str(256 * 1024 ** 2), encoding="utf-8")

            proc_cg = root / "proc_cgroup"
            proc_cg.write_text("0::/docker/container1\n", encoding="utf-8")
            verify_fn(min_bytes=four_gib, proc_cgroup=proc_cg, meminfo_path=meminfo, cg_v2_root=cg2)

            # 2. Tight ancestor limit (< 4 GiB remaining) must fail safely even if child is "max"
            (cg2 / "docker" / "memory.max").write_text(str(4 * 1024 ** 3), encoding="utf-8")
            with self.assertRaises(RuntimeError):
                verify_fn(min_bytes=four_gib, proc_cgroup=proc_cg, meminfo_path=meminfo, cg_v2_root=cg2)

            # 3. Unparseable cgroup file must fail safely rather than assuming unlimited
            (cg2 / "docker" / "memory.max").write_text("corrupted_value", encoding="utf-8")
            with self.assertRaises(RuntimeError):
                verify_fn(min_bytes=four_gib, proc_cgroup=proc_cg, meminfo_path=meminfo, cg_v2_root=cg2)

            # 4. Missing cgroup controller info fails safely
            proc_unknown = root / "proc_unknown"
            proc_unknown.write_text("1:cpu:/docker\n", encoding="utf-8")
            with self.assertRaises(RuntimeError):
                verify_fn(min_bytes=four_gib, proc_cgroup=proc_unknown, meminfo_path=meminfo, cg_v2_root=cg2)

            # 5. cgroup v1 finite limit enforcement
            cg1 = root / "cg1_memory"
            cg1.mkdir()
            (cg1 / "memory.limit_in_bytes").write_text(str(5 * 1024 ** 3), encoding="utf-8")
            (cg1 / "memory.usage_in_bytes").write_text(str(2 * 1024 ** 3), encoding="utf-8")
            proc_v1 = root / "proc_v1"
            proc_v1.write_text("2:memory:/\n", encoding="utf-8")
            with self.assertRaises(RuntimeError):
                verify_fn(
                    min_bytes=four_gib,
                    proc_cgroup=proc_v1,
                    meminfo_path=meminfo,
                    cg_v2_root=root / "no_cg2",
                    cg_v1_root=cg1,
                )

            # 6. /proc/meminfo MemAvailable below 4 GiB fails safely
            low_meminfo = root / "low_meminfo"
            low_meminfo.write_text(f"MemAvailable:   {3 * 1024 * 1024} kB\n", encoding="utf-8")
            (cg2 / "docker" / "memory.max").write_text("max", encoding="utf-8")
            with self.assertRaises(RuntimeError):
                verify_fn(min_bytes=four_gib, proc_cgroup=proc_cg, meminfo_path=low_meminfo, cg_v2_root=cg2)


if __name__ == "__main__":
    unittest.main()
