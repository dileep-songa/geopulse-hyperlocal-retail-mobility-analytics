"""GeoPulse Week 4 (Phase 1A): H3 Spatial-Temporal Aggregation Engine.

Implements deterministic, standalone Uber H3 indexing and dense 24-hour local
activity aggregation over GeoPulse mobility telemetry and store catchment
memberships:
- Assigns every valid source ping (including pings outside candidate store
  catchments) to Uber H3 resolution 9 and resolution 10 via ``h3.latlng_to_cell``.
- Enriches pings with store catchment membership classifications
  (``unserved``, ``exclusive``, ``multi_catchment_overlap``) from existing
  store catchment membership records.
- Aggregates hourly counts (total pings, distinct devices, movement-mode
  partition counts, ``non_vehicular_share``, ``stationary_dwell_ratio``, and
  hourly vs. local-date observed store memberships) in ``Asia/Kolkata`` (IST)
  while preserving exact UTC and IST hour bucket boundaries and distinct local
  calendar dates.
- Expands every active ``(h3_resolution, hex_id, local_date)`` to a dense
  ``0..23`` hourly spine with explicit zero counts, explicit ``no_observation``
  hourly status (distinct from observed ``unserved`` pings), consistent
  local-date observed membership summaries, and ``None`` (``NULL``) for
  zero-denominator ratios.

Planned PySpark / Airflow Integration Point (Deferred to Phase 1B / Week 4):
    The pure-Python H3 assignment and hourly aggregation functions in this module
    are deliberately isolated from Week 1-3 PySpark scripts (``spatial_analysis.py``
    and ``retail_mobility_analytics.py``) so validated Week 1-3 outputs remain
    untouched. Downstream PySpark/Airflow tasks can invoke ``run_h3_aggregation``
    directly or wrap ``coordinate_to_h3_cell`` in a PySpark Pandas/scalar UDF
    without altering baseline catchment contracts.
"""

from __future__ import annotations

import argparse
import csv
from dataclasses import dataclass, replace
from datetime import datetime, timedelta, timezone
from decimal import Decimal
import logging
import math
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional, Sequence, Set, Tuple
from zoneinfo import ZoneInfo

try:
    import h3
except ImportError as exc:  # pragma: no cover - surfaced explicitly if run outside spatial venv
    raise ImportError(
        "The 'h3' package (v4.x) is required for src.h3_aggregation. "
        "Run using the spatial virtual environment (.venv/Scripts/python.exe)."
    ) from exc

from src.config import (
    DATA_PROVENANCE_TAG,
    MovementMode,
    TIMEZONE_LOCAL,
    validate_coordinate,
)
from src.temporal_mobility_analytics import round_decimal

logger = logging.getLogger("geopulse.h3_aggregation")


# ==============================================================================
# Constants & Canonical Contracts
# ==============================================================================

H3_RESOLUTIONS: Tuple[int, ...] = (9, 10)
HOURS_IN_DAY: Tuple[int, ...] = tuple(range(24))

DEFAULT_MOBILITY_PATH = "data/raw/synthetic_mobility_pings.csv"
DEFAULT_MEMBERSHIPS_PATH = "data/processed/store_catchment_memberships"
DEFAULT_OUTPUT_DIR = "data/processed/week4_h3_activity"

REQUIRED_PING_COLUMNS: Tuple[str, ...] = (
    "ping_id",
    "device_id",
    "event_timestamp",
    "latitude",
    "longitude",
    "movement_mode",
)
ALLOWED_MOVEMENT_MODES: Set[str] = {mode.value for mode in MovementMode}

CATCHMENT_STATUS_UNSERVED = "unserved"
CATCHMENT_STATUS_EXCLUSIVE = "exclusive"
CATCHMENT_STATUS_MULTI = "multi_catchment_overlap"
CATCHMENT_STATUS_NO_OBSERVATION = "no_observation"


# ==============================================================================
# Configuration & Data Structures
# ==============================================================================

@dataclass(frozen=True)
class H3AggregationConfig:
    """Configuration for standalone H3 spatial-temporal aggregation."""

    mobility_input_path: str = DEFAULT_MOBILITY_PATH
    memberships_input_path: str = DEFAULT_MEMBERSHIPS_PATH
    output_dir: str = DEFAULT_OUTPUT_DIR
    resolutions: Tuple[int, ...] = H3_RESOLUTIONS
    local_timezone: str = TIMEZONE_LOCAL
    fail_on_invalid: bool = False
    overwrite: bool = False

    def __post_init__(self) -> None:
        if not self.resolutions:
            raise ValueError("resolutions must contain at least one valid H3 resolution.")
        for res in self.resolutions:
            if not isinstance(res, int) or isinstance(res, bool) or not (0 <= res <= 15):
                raise ValueError(f"Invalid H3 resolution: {res!r}. Expected integer in [0, 15].")


@dataclass(frozen=True)
class InvalidPingRecord:
    """Audit record describing an input ping rejected during validation."""

    row_index: int
    ping_id: Optional[str]
    reason: str


@dataclass(frozen=True)
class H3PingRecord:
    """Validated source ping enriched with H3 indices, time buckets, and store memberships."""

    ping_id: str
    device_id: str
    event_timestamp_utc: str
    event_timestamp_ist: str
    local_date: str
    hour_of_day: int
    utc_hour_bucket: str
    ist_hour_bucket: str
    latitude: float
    longitude: float
    accuracy_meters: Optional[float]
    movement_mode: str
    data_provenance: str
    h3_res9: str
    h3_res10: str
    intersecting_store_ids: Tuple[str, ...] = ()
    overlapping_store_count: int = 0
    catchment_status: str = CATCHMENT_STATUS_UNSERVED

    def cell_for_resolution(self, resolution: int) -> str:
        """Return assigned H3 index for resolution 9 or 10."""
        if resolution == 9:
            return self.h3_res9
        if resolution == 10:
            return self.h3_res10
        raise ValueError(f"Unsupported H3 resolution on ping record: {resolution}")


@dataclass(frozen=True)
class H3AssignmentResult:
    """Result container from H3 spatial assignment and ping validation."""

    assigned_pings: List[H3PingRecord]
    valid_count: int
    invalid_count: int
    invalid_records: List[InvalidPingRecord]


@dataclass(frozen=True)
class H3HourlyActivityRow:
    """Aggregated hourly H3 cell record (observed or dense zero-filled).

    Movement ratios use four-decimal ROUND_HALF_UP rounding and remain ``None``
    when ``total_pings == 0``. Both hourly and local-date catchment membership
    fields summarize memberships observed among source pings (not geometric
    hexagon-to-catchment polygon intersection): empty hourly buckets carry
    ``no_observation`` while retaining consistent local-date observed fields.
    """

    h3_resolution: int
    hex_id: str
    local_date: str
    hour_of_day: int
    utc_hour_bucket: str
    ist_hour_bucket: str
    total_pings: int
    distinct_devices: int
    stationary_dwell_pings: int
    pedestrian_pings: int
    vehicular_pings: int
    non_vehicular_share: Optional[Decimal]
    stationary_dwell_ratio: Optional[Decimal]
    observed_overlapping_store_count_in_hour: int
    observed_intersecting_store_ids_in_hour: Tuple[str, ...]
    observed_catchment_status_in_hour: str
    observed_overlapping_store_count_in_local_date: int
    observed_intersecting_store_ids_in_local_date: Tuple[str, ...]
    observed_catchment_status_in_local_date: str

    def to_csv_dict(self) -> Dict[str, Any]:
        """Serialize row deterministically for CSV export (NULL ratios become empty strings)."""
        return {
            "h3_resolution": self.h3_resolution,
            "hex_id": self.hex_id,
            "local_date": self.local_date,
            "hour_of_day": self.hour_of_day,
            "utc_hour_bucket": self.utc_hour_bucket,
            "ist_hour_bucket": self.ist_hour_bucket,
            "total_pings": self.total_pings,
            "distinct_devices": self.distinct_devices,
            "stationary_dwell_pings": self.stationary_dwell_pings,
            "pedestrian_pings": self.pedestrian_pings,
            "vehicular_pings": self.vehicular_pings,
            "non_vehicular_share": f"{self.non_vehicular_share:.4f}" if self.non_vehicular_share is not None else "",
            "stationary_dwell_ratio": f"{self.stationary_dwell_ratio:.4f}" if self.stationary_dwell_ratio is not None else "",
            "observed_overlapping_store_count_in_hour": self.observed_overlapping_store_count_in_hour,
            "observed_intersecting_store_ids_in_hour": ",".join(self.observed_intersecting_store_ids_in_hour),
            "observed_catchment_status_in_hour": self.observed_catchment_status_in_hour,
            "observed_overlapping_store_count_in_local_date": self.observed_overlapping_store_count_in_local_date,
            "observed_intersecting_store_ids_in_local_date": ",".join(self.observed_intersecting_store_ids_in_local_date),
            "observed_catchment_status_in_local_date": self.observed_catchment_status_in_local_date,
        }


# ==============================================================================
# Validation & Temporal Conversion Helpers
# ==============================================================================

def get_local_timezone(tz_name: str = TIMEZONE_LOCAL) -> timezone | ZoneInfo:
    """Resolve an IANA timezone name with Asia/Kolkata fixed-offset fallback."""
    if not tz_name or not isinstance(tz_name, str):
        raise ValueError(f"Invalid timezone name: {tz_name!r}")
    try:
        return ZoneInfo(tz_name)
    except Exception:
        if tz_name in ("Asia/Kolkata", "Asia/Calcutta"):
            return timezone(timedelta(hours=5, minutes=30), name="Asia/Kolkata")
        raise ValueError(f"Unable to load timezone '{tz_name}'.")


def parse_utc_timestamp(timestamp_raw: Any) -> datetime:
    """Parse an ISO-8601 timestamp string and normalize it to timezone-aware UTC.

    Rejects blank, malformed, or timezone-naive timestamps to prevent silent
    timezone misinterpretation.
    """
    if not isinstance(timestamp_raw, str) or not timestamp_raw.strip():
        raise ValueError(f"Empty or non-string event_timestamp: {timestamp_raw!r}")

    text = timestamp_raw.strip()
    if text.endswith(("Z", "z")):
        normalized = text[:-1] + "+00:00"
    else:
        normalized = text

    try:
        dt = datetime.fromisoformat(normalized)
    except ValueError as exc:
        raise ValueError(f"Malformed ISO-8601 event_timestamp: {timestamp_raw!r}") from exc

    if dt.tzinfo is None or dt.utcoffset() is None:
        raise ValueError(
            f"Timezone-naive event_timestamp is not permitted: {timestamp_raw!r}. "
            "Expected explicit UTC offset or 'Z' suffix."
        )

    return dt.astimezone(timezone.utc)


def format_utc_iso(dt: datetime) -> str:
    """Format a timezone-aware datetime in canonical UTC ISO-8601 ('...Z')."""
    utc_dt = dt.astimezone(timezone.utc)
    if utc_dt.microsecond:
        return utc_dt.strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"
    return utc_dt.strftime("%Y-%m-%dT%H:%M:%SZ")


def build_hour_bucket_timestamps(
    local_date: str,
    hour_of_day: int,
    local_tz: timezone | ZoneInfo,
) -> Tuple[str, str]:
    """Compute exact (utc_hour_bucket, ist_hour_bucket) ISO-8601 strings for a local date & hour."""
    if not (0 <= hour_of_day <= 23):
        raise ValueError(f"hour_of_day must be in [0, 23], got {hour_of_day}")

    base_date = datetime.strptime(local_date, "%Y-%m-%d")
    ist_bucket_dt = datetime(
        base_date.year,
        base_date.month,
        base_date.day,
        hour_of_day,
        0,
        0,
        tzinfo=local_tz,
    )
    utc_bucket_dt = ist_bucket_dt.astimezone(timezone.utc)
    return utc_bucket_dt.strftime("%Y-%m-%dT%H:%M:%SZ"), ist_bucket_dt.isoformat()


def derive_ist_hour_context(
    dt_utc: datetime,
    local_tz: timezone | ZoneInfo,
) -> Tuple[str, str, int, str, str]:
    """Derive local timestamp, local calendar date, hour, and aligned hour buckets."""
    dt_local = dt_utc.astimezone(local_tz)
    local_date = dt_local.strftime("%Y-%m-%d")
    hour_of_day = dt_local.hour
    utc_hour_bucket, ist_hour_bucket = build_hour_bucket_timestamps(local_date, hour_of_day, local_tz)
    return dt_local.isoformat(), local_date, hour_of_day, utc_hour_bucket, ist_hour_bucket


def validate_ping_coordinates(latitude_raw: Any, longitude_raw: Any) -> Tuple[float, float]:
    """Validate and parse WGS 84 (latitude, longitude) coordinates."""
    if isinstance(latitude_raw, bool) or isinstance(longitude_raw, bool):
        raise ValueError("Coordinates cannot be boolean values.")
    try:
        lat = float(latitude_raw)
        lon = float(longitude_raw)
    except (TypeError, ValueError) as exc:
        raise ValueError(
            f"Non-numeric coordinates: latitude={latitude_raw!r}, longitude={longitude_raw!r}"
        ) from exc

    if not (math.isfinite(lat) and math.isfinite(lon)):
        raise ValueError(
            f"Non-finite coordinates: latitude={latitude_raw!r}, longitude={longitude_raw!r}"
        )

    coord_err = validate_coordinate(longitude=lon, latitude=lat)
    if coord_err:
        raise ValueError(coord_err)

    return lat, lon


def _parse_optional_accuracy(value: Any) -> Optional[float]:
    if value is None or (isinstance(value, str) and not value.strip()):
        return None
    if isinstance(value, bool):
        raise ValueError(f"accuracy_meters cannot be boolean: {value!r}")
    parsed = float(value)
    if not math.isfinite(parsed):
        raise ValueError(f"accuracy_meters must be finite: {value!r}")
    return parsed


# ==============================================================================
# Step 1: H3 Assignment
# ==============================================================================

def coordinate_to_h3_cell(latitude: float, longitude: float, resolution: int) -> str:
    """Assign a validated WGS 84 (latitude, longitude) pair to a valid H3 cell index.

    Uses ``h3.latlng_to_cell(lat, lng, resolution)`` from H3 v4, where latitude
    is passed first and longitude second.
    """
    lat, lon = validate_ping_coordinates(latitude, longitude)
    if not isinstance(resolution, int) or isinstance(resolution, bool) or not (0 <= resolution <= 15):
        raise ValueError(f"Invalid H3 resolution: {resolution!r}")

    cell_id = h3.latlng_to_cell(lat, lon, resolution)
    if not h3.is_valid_cell(cell_id) or h3.get_resolution(cell_id) != resolution:
        raise RuntimeError(f"Unexpected invalid H3 cell produced: {cell_id!r} for res={resolution}")
    return cell_id


def assign_ping_h3_cells(
    ping_records: Iterable[Dict[str, Any]],
    resolutions: Tuple[int, ...] = H3_RESOLUTIONS,
    local_timezone: str = TIMEZONE_LOCAL,
    fail_on_invalid: bool = False,
) -> H3AssignmentResult:
    """Validate raw pings and assign H3 cells + UTC/IST temporal fields.

    Preserves all valid source pings (including those outside store catchments),
    rejects duplicates or malformed rows explicitly without silent loss, and
    returns cleanly on empty input.
    """
    for req_res in (9, 10):
        if req_res not in resolutions:
            raise ValueError(f"Phase 1A requires H3 resolution {req_res}; got resolutions={resolutions}")

    local_tz = get_local_timezone(local_timezone)
    assigned: List[H3PingRecord] = []
    invalid_records: List[InvalidPingRecord] = []
    seen_ping_ids: Set[str] = set()

    for idx, row in enumerate(ping_records):
        raw_ping_id = row.get("ping_id") if isinstance(row, dict) else None
        try:
            if not isinstance(row, dict):
                raise ValueError(f"Ping row must be a dictionary, got {type(row).__name__}")

            for col in REQUIRED_PING_COLUMNS:
                if col not in row or row[col] is None or (isinstance(row[col], str) and not row[col].strip()):
                    raise ValueError(f"Missing required field '{col}'")

            ping_id = str(row["ping_id"]).strip()
            if ping_id in seen_ping_ids:
                raise ValueError(f"Duplicate ping_id '{ping_id}'")

            device_id = str(row["device_id"]).strip()
            movement_mode = str(row["movement_mode"]).strip()
            if movement_mode not in ALLOWED_MOVEMENT_MODES:
                raise ValueError(
                    f"Unsupported movement_mode '{movement_mode}'. "
                    f"Allowed: {sorted(ALLOWED_MOVEMENT_MODES)}"
                )

            dt_utc = parse_utc_timestamp(row["event_timestamp"])
            lat, lon = validate_ping_coordinates(row["latitude"], row["longitude"])
            accuracy = _parse_optional_accuracy(row.get("accuracy_meters"))

            ist_iso, local_date, hour_of_day, utc_bucket, ist_bucket = derive_ist_hour_context(
                dt_utc, local_tz
            )
            h3_res9 = coordinate_to_h3_cell(lat, lon, 9)
            h3_res10 = coordinate_to_h3_cell(lat, lon, 10)
            provenance = str(row.get("data_provenance") or DATA_PROVENANCE_TAG).strip()

            seen_ping_ids.add(ping_id)
            assigned.append(
                H3PingRecord(
                    ping_id=ping_id,
                    device_id=device_id,
                    event_timestamp_utc=format_utc_iso(dt_utc),
                    event_timestamp_ist=ist_iso,
                    local_date=local_date,
                    hour_of_day=hour_of_day,
                    utc_hour_bucket=utc_bucket,
                    ist_hour_bucket=ist_bucket,
                    latitude=lat,
                    longitude=lon,
                    accuracy_meters=accuracy,
                    movement_mode=movement_mode,
                    data_provenance=provenance,
                    h3_res9=h3_res9,
                    h3_res10=h3_res10,
                )
            )
        except ValueError as exc:
            reason = str(exc)
            if fail_on_invalid:
                raise ValueError(f"Invalid ping at row {idx} (ping_id={raw_ping_id!r}): {reason}") from exc
            invalid_records.append(
                InvalidPingRecord(
                    row_index=idx,
                    ping_id=str(raw_ping_id) if raw_ping_id is not None else None,
                    reason=reason,
                )
            )

    if invalid_records:
        logger.warning("Skipped %d invalid ping record(s) during H3 validation.", len(invalid_records))

    return H3AssignmentResult(
        assigned_pings=assigned,
        valid_count=len(assigned),
        invalid_count=len(invalid_records),
        invalid_records=invalid_records,
    )


# ==============================================================================
# Step 2: Store Catchment Membership Enrichment
# ==============================================================================

def classify_catchment_status(store_ids: Sequence[str]) -> str:
    """Classify store catchment exposure from distinct intersecting store IDs."""
    count = len(set(store_ids))
    if count == 0:
        return CATCHMENT_STATUS_UNSERVED
    if count == 1:
        return CATCHMENT_STATUS_EXCLUSIVE
    return CATCHMENT_STATUS_MULTI


def build_membership_lookup(membership_records: Iterable[Dict[str, Any]]) -> Dict[str, Tuple[str, ...]]:
    """Build deterministic mapping from ping_id -> sorted tuple of distinct store_ids."""
    raw_map: Dict[str, Set[str]] = {}
    for idx, row in enumerate(membership_records):
        if not isinstance(row, dict):
            raise ValueError(f"Membership row {idx} must be a dictionary.")
        ping_id = str(row.get("ping_id", "")).strip()
        store_id = str(row.get("store_id", "")).strip()
        if not ping_id or not store_id:
            raise ValueError(f"Membership row {idx} missing ping_id or store_id.")
        raw_map.setdefault(ping_id, set()).add(store_id)

    return {ping_id: tuple(sorted(stores)) for ping_id, stores in raw_map.items()}


def enrich_pings_with_memberships(
    assigned_pings: Sequence[H3PingRecord],
    membership_lookup: Dict[str, Tuple[str, ...]],
) -> List[H3PingRecord]:
    """Attach canonical catchment overlap attributes to assigned H3 pings."""
    enriched: List[H3PingRecord] = []
    for ping in assigned_pings:
        stores = tuple(sorted(set(membership_lookup.get(ping.ping_id, ()))))
        status = classify_catchment_status(stores)
        enriched.append(
            replace(
                ping,
                intersecting_store_ids=stores,
                overlapping_store_count=len(stores),
                catchment_status=status,
            )
        )
    return enriched


# ==============================================================================
# Step 3: Hourly Aggregation
# ==============================================================================

def compute_non_vehicular_share(
    stationary_dwell_pings: int,
    pedestrian_pings: int,
    total_pings: int,
) -> Optional[Decimal]:
    """Compute (stationary_dwell_pings + pedestrian_pings) / total_pings with NULL on zero denominator."""
    if total_pings <= 0:
        return None
    numerator = stationary_dwell_pings + pedestrian_pings
    return round_decimal(Decimal(numerator) / Decimal(total_pings), 4)


def compute_stationary_dwell_ratio(
    stationary_dwell_pings: int,
    total_pings: int,
) -> Optional[Decimal]:
    """Compute stationary_dwell_pings / total_pings with NULL on zero denominator."""
    if total_pings <= 0:
        return None
    return round_decimal(Decimal(stationary_dwell_pings) / Decimal(total_pings), 4)


def aggregate_h3_hourly_observed(
    enriched_pings: Sequence[H3PingRecord],
    resolutions: Tuple[int, ...] = H3_RESOLUTIONS,
) -> Dict[Tuple[int, str, str, int], H3HourlyActivityRow]:
    """Aggregate observed hourly activity keyed by (h3_resolution, hex_id, local_date, hour_of_day).

    Computes both hourly observed store memberships (strictly from pings within
    that hour bucket) and local-date observed store memberships (union of store
    memberships across all observed hours for the same ``(res, hex_id, local_date)``).
    Neither field implies geometric polygon coverage of the H3 hexagon.
    """
    buckets: Dict[Tuple[int, str, str, int], Dict[str, Any]] = {}
    local_date_stores: Dict[Tuple[int, str, str], Set[str]] = {}

    for ping in enriched_pings:
        for res in resolutions:
            hex_id = ping.cell_for_resolution(res)
            cell_date_key = (res, hex_id, ping.local_date)
            cell_stores = local_date_stores.setdefault(cell_date_key, set())
            if ping.intersecting_store_ids:
                cell_stores.update(ping.intersecting_store_ids)

            key = (res, hex_id, ping.local_date, ping.hour_of_day)
            entry = buckets.get(key)
            if entry is None:
                entry = {
                    "utc_hour_bucket": ping.utc_hour_bucket,
                    "ist_hour_bucket": ping.ist_hour_bucket,
                    "total_pings": 0,
                    "devices": set(),
                    "stationary_dwell_pings": 0,
                    "pedestrian_pings": 0,
                    "vehicular_pings": 0,
                    "stores": set(),
                }
                buckets[key] = entry

            entry["total_pings"] += 1
            entry["devices"].add(ping.device_id)
            if ping.movement_mode == MovementMode.STATIONARY_DWELL.value:
                entry["stationary_dwell_pings"] += 1
            elif ping.movement_mode == MovementMode.PEDESTRIAN_WALKING.value:
                entry["pedestrian_pings"] += 1
            elif ping.movement_mode == MovementMode.VEHICULAR_TRANSIT.value:
                entry["vehicular_pings"] += 1
            else:  # pragma: no cover - guarded during validation
                raise ValueError(f"Unsupported movement_mode '{ping.movement_mode}'")

            if ping.intersecting_store_ids:
                entry["stores"].update(ping.intersecting_store_ids)

    observed_rows: Dict[Tuple[int, str, str, int], H3HourlyActivityRow] = {}
    for (res, hex_id, local_date, hour_of_day), stats in buckets.items():
        total = stats["total_pings"]
        dwell = stats["stationary_dwell_pings"]
        ped = stats["pedestrian_pings"]
        veh = stats["vehicular_pings"]
        stores_in_hour = tuple(sorted(stats["stores"]))
        stores_in_date = tuple(sorted(local_date_stores.get((res, hex_id, local_date), set())))
        observed_rows[(res, hex_id, local_date, hour_of_day)] = H3HourlyActivityRow(
            h3_resolution=res,
            hex_id=hex_id,
            local_date=local_date,
            hour_of_day=hour_of_day,
            utc_hour_bucket=stats["utc_hour_bucket"],
            ist_hour_bucket=stats["ist_hour_bucket"],
            total_pings=total,
            distinct_devices=len(stats["devices"]),
            stationary_dwell_pings=dwell,
            pedestrian_pings=ped,
            vehicular_pings=veh,
            non_vehicular_share=compute_non_vehicular_share(dwell, ped, total),
            stationary_dwell_ratio=compute_stationary_dwell_ratio(dwell, total),
            observed_overlapping_store_count_in_hour=len(stores_in_hour),
            observed_intersecting_store_ids_in_hour=stores_in_hour,
            observed_catchment_status_in_hour=classify_catchment_status(stores_in_hour),
            observed_overlapping_store_count_in_local_date=len(stores_in_date),
            observed_intersecting_store_ids_in_local_date=stores_in_date,
            observed_catchment_status_in_local_date=classify_catchment_status(stores_in_date),
        )

    return observed_rows


# ==============================================================================
# Step 4: Dense 0-23 Hourly Spine Expansion
# ==============================================================================

def expand_dense_24h_spine(
    observed_rows: Dict[Tuple[int, str, str, int], H3HourlyActivityRow],
    local_timezone: str = TIMEZONE_LOCAL,
) -> List[H3HourlyActivityRow]:
    """Expand every active (h3_resolution, hex_id, local_date) to all 24 IST hours (0..23).

    Empty hourly buckets receive 0 additive counts, ``None`` (``NULL``) movement
    ratios, and ``observed_catchment_status_in_hour == 'no_observation'`` (never
    ``unserved``), while preserving consistent local-date observed membership
    fields across all 24 rows. Different IST local dates remain separate.
    """
    if not observed_rows:
        return []

    local_tz = get_local_timezone(local_timezone)
    local_date_membership_meta: Dict[Tuple[int, str, str], Tuple[int, Tuple[str, ...], str]] = {}
    for (res, hex_id, local_date, _), row in observed_rows.items():
        if (res, hex_id, local_date) not in local_date_membership_meta:
            local_date_membership_meta[(res, hex_id, local_date)] = (
                row.observed_overlapping_store_count_in_local_date,
                row.observed_intersecting_store_ids_in_local_date,
                row.observed_catchment_status_in_local_date,
            )

    active_cell_dates = sorted(local_date_membership_meta.keys())

    dense_rows: List[H3HourlyActivityRow] = []
    for res, hex_id, local_date in active_cell_dates:
        date_store_count, date_store_ids, date_status = local_date_membership_meta[(res, hex_id, local_date)]
        for hour_of_day in HOURS_IN_DAY:
            existing = observed_rows.get((res, hex_id, local_date, hour_of_day))
            if existing is not None:
                dense_rows.append(existing)
            else:
                utc_bucket, ist_bucket = build_hour_bucket_timestamps(local_date, hour_of_day, local_tz)
                dense_rows.append(
                    H3HourlyActivityRow(
                        h3_resolution=res,
                        hex_id=hex_id,
                        local_date=local_date,
                        hour_of_day=hour_of_day,
                        utc_hour_bucket=utc_bucket,
                        ist_hour_bucket=ist_bucket,
                        total_pings=0,
                        distinct_devices=0,
                        stationary_dwell_pings=0,
                        pedestrian_pings=0,
                        vehicular_pings=0,
                        non_vehicular_share=None,
                        stationary_dwell_ratio=None,
                        observed_overlapping_store_count_in_hour=0,
                        observed_intersecting_store_ids_in_hour=(),
                        observed_catchment_status_in_hour=CATCHMENT_STATUS_NO_OBSERVATION,
                        observed_overlapping_store_count_in_local_date=date_store_count,
                        observed_intersecting_store_ids_in_local_date=date_store_ids,
                        observed_catchment_status_in_local_date=date_status,
                    )
                )

    return dense_rows


# ==============================================================================
# Dataset Loaders, Writers & Orchestrator
# ==============================================================================

def load_csv_records(path: str | Path) -> List[Dict[str, str]]:
    """Load CSV records from a single CSV file or a Spark part-file directory."""
    target = Path(path)
    if not target.exists():
        raise FileNotFoundError(f"Input path does not exist: {target}")

    if target.is_file():
        csv_files = [target]
    elif target.is_dir():
        csv_files = sorted(p for p in target.glob("*.csv") if p.is_file())
        if not csv_files:
            raise FileNotFoundError(f"No CSV files found in directory: {target}")
    else:
        raise ValueError(f"Unsupported input path type: {target}")

    records: List[Dict[str, str]] = []
    for csv_file in csv_files:
        with open(csv_file, "r", encoding="utf-8", newline="") as handle:
            reader = csv.DictReader(handle)
            if not reader.fieldnames:
                raise ValueError(f"CSV file has no header row: {csv_file}")
            for row in reader:
                records.append(row)
    return records


def write_h3_hourly_csv(
    rows: Sequence[H3HourlyActivityRow],
    output_path: str | Path,
    overwrite: bool = False,
) -> Path:
    """Persist dense hourly H3 activity rows to CSV with strict overwrite protection."""
    dest = Path(output_path)
    if dest.exists() and not overwrite:
        raise FileExistsError(
            f"Output file already exists and overwrite=False: {dest}. "
            "Pass overwrite=True or --overwrite to replace."
        )
    dest.parent.mkdir(parents=True, exist_ok=True)
    fieldnames = [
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
    ]
    with open(dest, "w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=fieldnames)
        writer.writeheader()
        for row in rows:
            writer.writerow(row.to_csv_dict())
    return dest


def summarize_hourly_rows(
    enriched_pings: Sequence[H3PingRecord],
    hourly_rows: Sequence[H3HourlyActivityRow],
    assignment_result: H3AssignmentResult,
    resolutions: Tuple[int, ...] = H3_RESOLUTIONS,
) -> Dict[str, Any]:
    """Compute conservation totals, date/hour coverage, and catchment breakdown summaries."""
    res_totals: Dict[int, Dict[str, int]] = {}
    for res in resolutions:
        subset = [r for r in hourly_rows if r.h3_resolution == res]
        res_totals[res] = {
            "active_cells": len({r.hex_id for r in subset}),
            "active_cell_dates": len({(r.hex_id, r.local_date) for r in subset}),
            "hourly_rows": len(subset),
            "zero_activity_rows": sum(1 for r in subset if r.total_pings == 0),
            "total_pings": sum(r.total_pings for r in subset),
            "stationary_dwell_pings": sum(r.stationary_dwell_pings for r in subset),
            "pedestrian_pings": sum(r.pedestrian_pings for r in subset),
            "vehicular_pings": sum(r.vehicular_pings for r in subset),
        }

    ping_catchment_counts = {
        CATCHMENT_STATUS_UNSERVED: sum(1 for p in enriched_pings if p.catchment_status == CATCHMENT_STATUS_UNSERVED),
        CATCHMENT_STATUS_EXCLUSIVE: sum(1 for p in enriched_pings if p.catchment_status == CATCHMENT_STATUS_EXCLUSIVE),
        CATCHMENT_STATUS_MULTI: sum(1 for p in enriched_pings if p.catchment_status == CATCHMENT_STATUS_MULTI),
    }

    return {
        "valid_pings": assignment_result.valid_count,
        "invalid_pings": assignment_result.invalid_count,
        "local_dates": sorted({p.local_date for p in enriched_pings}),
        "ping_catchment_status_counts": ping_catchment_counts,
        "resolution_summaries": res_totals,
    }


def run_h3_aggregation(
    config: Optional[H3AggregationConfig] = None,
    write_csv: bool = False,
) -> Dict[str, Any]:
    """Execute full standalone Phase 1A H3 spatial-temporal aggregation pipeline."""
    cfg = config or H3AggregationConfig()
    raw_pings = load_csv_records(cfg.mobility_input_path)
    raw_memberships = load_csv_records(cfg.memberships_input_path)

    assignment = assign_ping_h3_cells(
        raw_pings,
        resolutions=cfg.resolutions,
        local_timezone=cfg.local_timezone,
        fail_on_invalid=cfg.fail_on_invalid,
    )
    membership_lookup = build_membership_lookup(raw_memberships)
    enriched_pings = enrich_pings_with_memberships(assignment.assigned_pings, membership_lookup)
    observed = aggregate_h3_hourly_observed(enriched_pings, resolutions=cfg.resolutions)
    hourly_rows = expand_dense_24h_spine(observed, local_timezone=cfg.local_timezone)
    summary = summarize_hourly_rows(enriched_pings, hourly_rows, assignment, resolutions=cfg.resolutions)

    output_file = None
    if write_csv:
        output_file = str(
            write_h3_hourly_csv(
                hourly_rows,
                Path(cfg.output_dir) / "h3_hourly_activity.csv",
                overwrite=cfg.overwrite,
            )
        )

    return {
        "status": "SUCCESS",
        "enriched_pings": enriched_pings,
        "hourly_rows": hourly_rows,
        "invalid_records": assignment.invalid_records,
        "summary": summary,
        "output_file": output_file,
    }


def main() -> None:
    """CLI entrypoint for read-only inspection or optional CSV generation."""
    parser = argparse.ArgumentParser(
        description="GeoPulse Week 4 Phase 1A — H3 Spatial-Temporal Aggregation"
    )
    parser.add_argument("--mobility-input", default=DEFAULT_MOBILITY_PATH)
    parser.add_argument("--memberships-input", default=DEFAULT_MEMBERSHIPS_PATH)
    parser.add_argument("--output-dir", default=DEFAULT_OUTPUT_DIR)
    parser.add_argument("--timezone", default=TIMEZONE_LOCAL)
    parser.add_argument("--write-csv", action="store_true", default=False)
    parser.add_argument("--overwrite", action="store_true", default=False)
    parser.add_argument("--fail-on-invalid", action="store_true", default=False)
    args = parser.parse_args()

    cfg = H3AggregationConfig(
        mobility_input_path=args.mobility_input,
        memberships_input_path=args.memberships_input,
        output_dir=args.output_dir,
        local_timezone=args.timezone,
        fail_on_invalid=args.fail_on_invalid,
        overwrite=args.overwrite,
    )
    res = run_h3_aggregation(cfg, write_csv=args.write_csv)
    summary = res["summary"]
    print(f"Valid pings: {summary['valid_pings']}, Invalid pings: {summary['invalid_pings']}")
    print(f"Local IST dates: {summary['local_dates']}")
    print(f"Catchment breakdown: {summary['ping_catchment_status_counts']}")
    for r_val, r_stats in summary["resolution_summaries"].items():
        print(f"Res {r_val}: {r_stats}")


if __name__ == "__main__":
    main()
