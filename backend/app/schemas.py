"""Pydantic schemas for GeoPulse REST API."""

from datetime import datetime
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class StoreLocationSchema(BaseModel):
    store_id: str = Field(..., examples=["STORE_A"])
    store_name: str = Field(..., examples=["GeoPulse Coffee A"])
    longitude: float = Field(..., examples=[77.6320])
    latitude: float = Field(..., examples=[12.9760])
    catchment_radius_m: float = Field(default=500.0, examples=[500.0])
    location_type: str = Field(default="hypothetical_candidate")
    data_provenance: str = Field(default="geopulse_synthetic_v1")
    geometry_wkt: Optional[str] = None
    color: str = Field(default="#3b82f6")


class CannibalizationKPISchema(BaseModel):
    study_area_id: str = Field(default="GEOPULSE_STUDY_AREA")
    total_monitored_stores: int = Field(default=4)
    total_membership_pings: int = Field(default=4051)
    distinct_devices_observed_in_any_store: int = Field(..., examples=[350])
    distinct_devices_visiting_single_store: int = Field(..., examples=[216])
    distinct_devices_visiting_2_or_more_stores: int = Field(..., examples=[134])
    multi_store_device_percentage: Optional[float] = Field(default=None, examples=[38.29])
    single_store_device_percentage: Optional[float] = Field(default=None, examples=[61.71])
    observation_window_start_ist: Optional[str] = Field(default="2026-11-16 08:00:07.600")
    observation_window_end_ist: Optional[str] = Field(default="2026-11-17 06:52:00.701")
    observation_timezone: str = Field(default="Asia/Kolkata")
    data_provenance: str = Field(default="geopulse_synthetic_v1")
    analytical_caveat: str = Field(
        default="Synthetic trajectory overlap; not indicative of commercial customer cannibalization or revenue loss"
    )


class StoreCannibalizationSchema(BaseModel):
    store_id: str
    store_name: str
    total_pings: int
    distinct_devices_store: int
    exclusive_devices_store: int
    multi_store_devices_store: int
    store_multi_visit_percentage: Optional[float] = None
    distinct_devices_observed_in_any_store: int
    distinct_devices_visiting_2_or_more_stores: int
    network_multi_store_device_percentage: Optional[float] = None
    observation_window_start_ist: Optional[str] = None
    observation_window_end_ist: Optional[str] = None
    observation_timezone: str = "Asia/Kolkata"
    data_provenance: str = "geopulse_synthetic_v1"
    analytical_caveat: str = (
        "Synthetic trajectory overlap; not indicative of commercial customer cannibalization or revenue loss"
    )


class PairwiseOverlapSchema(BaseModel):
    store_id_a: str
    store_name_a: str
    store_id_b: str
    store_name_b: str
    lens_intersection_area_m2: float
    union_polygon_area_m2: float
    geometric_overlap_ratio: Optional[float] = None
    unique_devices_store_a: int
    unique_devices_store_b: int
    shared_unique_devices: int
    union_unique_devices: int
    device_jaccard_index: Optional[float] = None
    overlap_coefficient: Optional[float] = None
    total_shared_lens_pings: int
    mean_hourly_shared_devices: Optional[float] = None
    peak_hourly_shared_devices: int
    pctr_15m_a_to_b: Optional[float] = None
    pctr_30m_a_to_b: Optional[float] = None
    pctr_60m_a_to_b: Optional[float] = None
    pctr_15m_b_to_a: Optional[float] = None
    pctr_30m_b_to_a: Optional[float] = None
    pctr_60m_b_to_a: Optional[float] = None


class CrossCatchmentTransitionSchema(BaseModel):
    origin_store_id: str
    destination_store_id: str
    origin_store_name: str
    destination_store_name: str
    total_origin_devices: int
    total_transitions: int
    unique_transitioning_devices_15m: int
    unique_transitioning_devices_30m: int
    unique_transitioning_devices_60m: int
    pctr_15m: Optional[float] = None
    pctr_30m: Optional[float] = None
    pctr_60m: Optional[float] = None
    median_transit_minutes: Optional[float] = None
    mean_transit_speed_mps: Optional[float] = None


class HourlyStoreActivitySchema(BaseModel):
    store_id: str
    store_name: str
    calendar_date: str
    hour_of_day: int
    time_of_day: str
    distinct_device_count: int
    ping_count: int


class KeplerDatasetsResponse(BaseModel):
    type: str = "FeatureCollection"
    stores: Dict[str, Any]
    catchments: Dict[str, Any]
    overlap_lens: Dict[str, Any]
    transitions: Dict[str, Any]
    mobility_observations: Dict[str, Any]


class HealthResponse(BaseModel):
    status: str
    service: str
    version: str
    data_source_mode: str
    connection_status: str = "mock"
    snowflake_connected: bool = False
    detail: Optional[str] = None
    timestamp: datetime


class H3HourlyRowSchema(BaseModel):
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
    non_vehicular_share: Optional[float] = None
    stationary_dwell_ratio: Optional[float] = None
    observed_overlapping_store_count_in_hour: int
    observed_intersecting_store_ids_in_hour: str = ""
    observed_catchment_status_in_hour: str
    observed_overlapping_store_count_in_local_date: int
    observed_intersecting_store_ids_in_local_date: str = ""
    observed_catchment_status_in_local_date: str


class H3HourlyResponse(BaseModel):
    data_provenance: str = "geopulse_synthetic_v1"
    source_layer: str
    timezone: str = "Asia/Kolkata"
    total_rows: int
    observed_rows: int
    empty_observation_rows: int
    available_resolutions: List[int]
    available_dates: List[str]
    rows: List[H3HourlyRowSchema]
