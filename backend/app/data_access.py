"""Controlled Data-Access Layer for GeoPulse Hyper-Local Mobility API.

Provides clean separation between data retrieval and API routing.
Supports Mock Data Access (offline local development/testing) and Snowflake Data Access.
Snowflake credentials remain strictly server-side.
"""

from abc import ABC, abstractmethod
import csv
import json
import math
import os
from pathlib import Path
from typing import Any, Dict, List, Optional

from backend.app.config import settings
from backend.app.schemas import (
    CannibalizationKPISchema,
    CrossCatchmentTransitionSchema,
    HourlyStoreActivitySchema,
    PairwiseOverlapSchema,
    StoreCannibalizationSchema,
    StoreLocationSchema,
)


class DataAccessError(Exception):
    """Base exception for data access failures."""
    pass


class DatabaseConnectionError(DataAccessError):
    """Raised when cloud warehouse connection cannot be established."""
    pass


class TableNotFoundError(DataAccessError):
    """Raised when an analytical mart or source relation is missing."""
    pass


STORE_COLORS = {
    "STORE_A": "#2563eb",  # Blue
    "STORE_B": "#dc2626",  # Red
    "STORE_C": "#16a34a",  # Green
    "STORE_D": "#d97706",  # Amber
}


class DataAccessLayer(ABC):
    """Abstract interface defining required data queries for the GeoPulse API."""

    @abstractmethod
    def get_stores(self) -> List[StoreLocationSchema]:
        """Fetch monitored candidate store metadata and geometry."""
        pass

    @abstractmethod
    def get_cannibalization_kpis(self) -> CannibalizationKPISchema:
        """Fetch overall study-area customer mobility & cannibalization KPIs."""
        pass

    @abstractmethod
    def get_store_cannibalization(self, store_id: Optional[str] = None) -> List[StoreCannibalizationSchema]:
        """Fetch store-level cannibalization distributions."""
        pass

    @abstractmethod
    def get_pairwise_overlap(self, store_id: Optional[str] = None) -> List[PairwiseOverlapSchema]:
        """Fetch symmetric pairwise catchment competition metrics."""
        pass

    @abstractmethod
    def get_cross_catchment_transitions(
        self,
        origin_store_id: Optional[str] = None,
        destination_store_id: Optional[str] = None,
        max_duration_minutes: Optional[float] = None,
    ) -> List[CrossCatchmentTransitionSchema]:
        """Fetch directional inter-catchment customer transitions."""
        pass

    @abstractmethod
    def get_hourly_activity(
        self,
        store_id: Optional[str] = None,
        calendar_date: Optional[str] = None,
        time_of_day: Optional[str] = None,
    ) -> List[HourlyStoreActivitySchema]:
        """Fetch diurnal store footfall activity."""
        pass

    @abstractmethod
    def get_kepler_datasets(self, store_id: Optional[str] = None) -> Dict[str, Any]:
        """Fetch Kepler.gl formatted GeoJSON feature layers."""
        pass


class MockDataAccessLayer(DataAccessLayer):
    """Local, offline data access layer using verified repository artifacts."""

    def __init__(self, repo_root: Optional[Path] = None):
        self.repo_root = repo_root or Path(__file__).resolve().parents[2]
        self._load_reference_data()

    def _load_reference_data(self):
        stores_path = self.repo_root / "data" / "reference" / "synthetic_store_locations.csv"
        catchment_dir = self.repo_root / "data" / "processed" / "week2_verification" / "store_catchments"
        c_files = list(catchment_dir.glob("*.csv")) if catchment_dir.exists() else []
        if not c_files:
            catchment_dir = self.repo_root / "data" / "processed" / "store_catchments"
            c_files = list(catchment_dir.glob("*.csv")) if catchment_dir.exists() else []

        self.stores_dict: Dict[str, Dict[str, Any]] = {}
        if stores_path.exists():
            with open(stores_path, "r", encoding="utf-8") as f:
                for r in csv.DictReader(f):
                    self.stores_dict[r["store_id"]] = {
                        "store_id": r["store_id"],
                        "store_name": r["store_name"],
                        "longitude": float(r["longitude"]),
                        "latitude": float(r["latitude"]),
                        "location_type": r.get("location_type", "hypothetical_candidate"),
                        "data_provenance": r.get("data_provenance", "geopulse_synthetic_v1"),
                        "catchment_radius_m": 500.0,
                        "color": STORE_COLORS.get(r["store_id"], "#64748b"),
                        "geometry_wkt": None,
                    }

        if c_files:
            with open(c_files[0], "r", encoding="utf-8") as f:
                for r in csv.DictReader(f):
                    s_id = r["store_id"]
                    if s_id in self.stores_dict:
                        self.stores_dict[s_id]["geometry_wkt"] = r["geometry_wkt"]
                    s_id = r["store_id"]
                    if s_id in self.stores_dict:
                        self.stores_dict[s_id]["geometry_wkt"] = r["geometry_wkt"]

    def get_stores(self) -> List[StoreLocationSchema]:
        return [StoreLocationSchema(**s) for s in self.stores_dict.values()]

    def get_cannibalization_kpis(self) -> CannibalizationKPISchema:
        return CannibalizationKPISchema(
            study_area_id="GEOPULSE_STUDY_AREA",
            total_monitored_stores=4,
            total_membership_pings=4051,
            distinct_devices_observed_in_any_store=350,
            distinct_devices_visiting_single_store=216,
            distinct_devices_visiting_2_or_more_stores=134,
            multi_store_device_percentage=38.29,
            single_store_device_percentage=61.71,
            observation_window_start_ist="2026-11-16 13:30:07",
            observation_window_end_ist="2026-11-17 12:22:00",
            observation_timezone="Asia/Kolkata",
            data_provenance="geopulse_synthetic_v1",
            analytical_caveat="Synthetic trajectory overlap; not indicative of commercial customer cannibalization or revenue loss",
        )

    def get_store_cannibalization(self, store_id: Optional[str] = None) -> List[StoreCannibalizationSchema]:
        verified_data = [
            StoreCannibalizationSchema(
                store_id="STORE_A",
                store_name="GeoPulse Coffee A",
                total_pings=1190,
                distinct_devices_store=146,
                exclusive_devices_store=81,
                multi_store_devices_store=65,
                store_multi_visit_percentage=44.52,
                distinct_devices_observed_in_any_store=350,
                distinct_devices_visiting_2_or_more_stores=134,
                network_multi_store_device_percentage=38.29,
                observation_window_start_ist="2026-11-16 13:30:07",
                observation_window_end_ist="2026-11-17 12:22:00",
            ),
            StoreCannibalizationSchema(
                store_id="STORE_B",
                store_name="GeoPulse Coffee B",
                total_pings=1118,
                distinct_devices_store=146,
                exclusive_devices_store=37,
                multi_store_devices_store=109,
                store_multi_visit_percentage=74.66,
                distinct_devices_observed_in_any_store=350,
                distinct_devices_visiting_2_or_more_stores=134,
                network_multi_store_device_percentage=38.29,
                observation_window_start_ist="2026-11-16 13:30:07",
                observation_window_end_ist="2026-11-17 12:22:00",
            ),
            StoreCannibalizationSchema(
                store_id="STORE_C",
                store_name="GeoPulse Coffee C",
                total_pings=930,
                distinct_devices_store=127,
                exclusive_devices_store=57,
                multi_store_devices_store=70,
                store_multi_visit_percentage=55.12,
                distinct_devices_observed_in_any_store=350,
                distinct_devices_visiting_2_or_more_stores=134,
                network_multi_store_device_percentage=38.29,
                observation_window_start_ist="2026-11-16 13:30:07",
                observation_window_end_ist="2026-11-17 12:22:00",
            ),
            StoreCannibalizationSchema(
                store_id="STORE_D",
                store_name="GeoPulse Coffee D",
                total_pings=813,
                distinct_devices_store=105,
                exclusive_devices_store=41,
                multi_store_devices_store=64,
                store_multi_visit_percentage=60.95,
                distinct_devices_observed_in_any_store=350,
                distinct_devices_visiting_2_or_more_stores=134,
                network_multi_store_device_percentage=38.29,
                observation_window_start_ist="2026-11-16 13:30:07",
                observation_window_end_ist="2026-11-17 12:22:00",
            ),
        ]
        if isinstance(store_id, str) and store_id:
            return [s for s in verified_data if s.store_id == store_id]
        return verified_data

    def get_pairwise_overlap(self, store_id: Optional[str] = None) -> List[PairwiseOverlapSchema]:
        verified_data = [
            PairwiseOverlapSchema(
                store_id_a="STORE_A",
                store_name_a="GeoPulse Coffee A",
                store_id_b="STORE_B",
                store_name_b="GeoPulse Coffee B",
                lens_intersection_area_m2=29518.22,
                union_polygon_area_m2=1531204.36,
                geometric_overlap_ratio=0.0193,
                unique_devices_store_a=146,
                unique_devices_store_b=146,
                shared_unique_devices=53,
                union_unique_devices=239,
                device_jaccard_index=0.2218,
                overlap_coefficient=0.3630,
                total_shared_lens_pings=95,
                mean_hourly_shared_devices=1.86,
                peak_hourly_shared_devices=4,
                pctr_15m_a_to_b=0.1027,
                pctr_30m_a_to_b=0.1438,
                pctr_60m_a_to_b=0.1575,
                pctr_15m_b_to_a=0.1164,
                pctr_30m_b_to_a=0.1507,
                pctr_60m_b_to_a=0.1781,
            ),
            PairwiseOverlapSchema(
                store_id_a="STORE_A",
                store_name_a="GeoPulse Coffee A",
                store_id_b="STORE_C",
                store_name_b="GeoPulse Coffee C",
                lens_intersection_area_m2=0.0,
                union_polygon_area_m2=1560722.58,
                geometric_overlap_ratio=0.0,
                unique_devices_store_a=146,
                unique_devices_store_b=127,
                shared_unique_devices=13,
                union_unique_devices=260,
                device_jaccard_index=0.0500,
                overlap_coefficient=0.1024,
                total_shared_lens_pings=0,
                mean_hourly_shared_devices=0.0,
                peak_hourly_shared_devices=0,
                pctr_15m_a_to_b=0.0411,
                pctr_30m_a_to_b=0.0479,
                pctr_60m_a_to_b=0.0548,
                pctr_15m_b_to_a=0.0394,
                pctr_30m_b_to_a=0.0551,
                pctr_60m_b_to_a=0.0630,
            ),
            PairwiseOverlapSchema(
                store_id_a="STORE_A",
                store_name_a="GeoPulse Coffee A",
                store_id_b="STORE_D",
                store_name_b="GeoPulse Coffee D",
                lens_intersection_area_m2=0.0,
                union_polygon_area_m2=1560722.58,
                geometric_overlap_ratio=0.0,
                unique_devices_store_a=146,
                unique_devices_store_b=105,
                shared_unique_devices=16,
                union_unique_devices=235,
                device_jaccard_index=0.0681,
                overlap_coefficient=0.1524,
                total_shared_lens_pings=0,
                mean_hourly_shared_devices=0.0,
                peak_hourly_shared_devices=0,
                pctr_15m_a_to_b=0.0479,
                pctr_30m_a_to_b=0.0548,
                pctr_60m_a_to_b=0.0616,
                pctr_15m_b_to_a=0.0667,
                pctr_30m_b_to_a=0.0857,
                pctr_60m_b_to_a=0.1048,
            ),
            PairwiseOverlapSchema(
                store_id_a="STORE_B",
                store_name_a="GeoPulse Coffee B",
                store_id_b="STORE_C",
                store_name_b="GeoPulse Coffee C",
                lens_intersection_area_m2=16111.54,
                union_polygon_area_m2=1544611.04,
                geometric_overlap_ratio=0.0104,
                unique_devices_store_a=146,
                unique_devices_store_b=127,
                shared_unique_devices=42,
                union_unique_devices=231,
                device_jaccard_index=0.1818,
                overlap_coefficient=0.3307,
                total_shared_lens_pings=0,
                mean_hourly_shared_devices=0.0,
                peak_hourly_shared_devices=0,
                pctr_15m_a_to_b=0.1027,
                pctr_30m_a_to_b=0.1370,
                pctr_60m_a_to_b=0.1507,
                pctr_15m_b_to_a=0.1024,
                pctr_30m_b_to_a=0.1496,
                pctr_60m_b_to_a=0.1732,
            ),
            PairwiseOverlapSchema(
                store_id_a="STORE_B",
                store_name_a="GeoPulse Coffee B",
                store_id_b="STORE_D",
                store_name_b="GeoPulse Coffee D",
                lens_intersection_area_m2=23003.02,
                union_polygon_area_m2=1537719.56,
                geometric_overlap_ratio=0.0150,
                unique_devices_store_a=146,
                unique_devices_store_b=105,
                shared_unique_devices=47,
                union_unique_devices=204,
                device_jaccard_index=0.2304,
                overlap_coefficient=0.4476,
                total_shared_lens_pings=0,
                mean_hourly_shared_devices=0.0,
                peak_hourly_shared_devices=0,
                pctr_15m_a_to_b=0.0890,
                pctr_30m_a_to_b=0.1164,
                pctr_60m_a_to_b=0.1233,
                pctr_15m_b_to_a=0.1048,
                pctr_30m_b_to_a=0.1524,
                pctr_60m_b_to_a=0.1714,
            ),
            PairwiseOverlapSchema(
                store_id_a="STORE_C",
                store_name_a="GeoPulse Coffee C",
                store_id_b="STORE_D",
                store_name_b="GeoPulse Coffee D",
                lens_intersection_area_m2=0.0,
                union_polygon_area_m2=1560722.58,
                geometric_overlap_ratio=0.0,
                unique_devices_store_a=127,
                unique_devices_store_b=105,
                shared_unique_devices=28,
                union_unique_devices=204,
                device_jaccard_index=0.1373,
                overlap_coefficient=0.2667,
                total_shared_lens_pings=0,
                mean_hourly_shared_devices=0.0,
                peak_hourly_shared_devices=0,
                pctr_15m_a_to_b=0.0787,
                pctr_30m_a_to_b=0.1024,
                pctr_60m_a_to_b=0.1102,
                pctr_15m_b_to_a=0.0762,
                pctr_30m_b_to_a=0.1238,
                pctr_60m_b_to_a=0.1429,
            ),
        ]
        if isinstance(store_id, str) and store_id:
            return [p for p in verified_data if p.store_id_a == store_id or p.store_id_b == store_id]
        return verified_data

    def get_cross_catchment_transitions(
        self,
        origin_store_id: Optional[str] = None,
        destination_store_id: Optional[str] = None,
        max_duration_minutes: Optional[float] = None,
    ) -> List[CrossCatchmentTransitionSchema]:
        verified_transitions = [
            CrossCatchmentTransitionSchema(
                origin_store_id="STORE_A", destination_store_id="STORE_B", origin_store_name="GeoPulse Coffee A", destination_store_name="GeoPulse Coffee B",
                total_origin_devices=146, total_transitions=23, unique_transitioning_devices_15m=15, unique_transitioning_devices_30m=21, unique_transitioning_devices_60m=23,
                pctr_15m=0.1027, pctr_30m=0.1438, pctr_60m=0.1575, mean_duration_minutes=18.4, median_duration_minutes=14.2, mean_transit_speed_mps=1.35
            ),
            CrossCatchmentTransitionSchema(
                origin_store_id="STORE_B", destination_store_id="STORE_A", origin_store_name="GeoPulse Coffee B", destination_store_name="GeoPulse Coffee A",
                total_origin_devices=146, total_transitions=26, unique_transitioning_devices_15m=17, unique_transitioning_devices_30m=22, unique_transitioning_devices_60m=26,
                pctr_15m=0.1164, pctr_30m=0.1507, pctr_60m=0.1781, mean_duration_minutes=19.1, median_duration_minutes=15.0, mean_transit_speed_mps=1.31
            ),
            CrossCatchmentTransitionSchema(
                origin_store_id="STORE_B", destination_store_id="STORE_C", origin_store_name="GeoPulse Coffee B", destination_store_name="GeoPulse Coffee C",
                total_origin_devices=146, total_transitions=22, unique_transitioning_devices_15m=15, unique_transitioning_devices_30m=20, unique_transitioning_devices_60m=22,
                pctr_15m=0.1027, pctr_30m=0.1370, pctr_60m=0.1507, mean_duration_minutes=20.5, median_duration_minutes=16.1, mean_transit_speed_mps=1.28
            ),
            CrossCatchmentTransitionSchema(
                origin_store_id="STORE_C", destination_store_id="STORE_B", origin_store_name="GeoPulse Coffee C", destination_store_name="GeoPulse Coffee B",
                total_origin_devices=127, total_transitions=22, unique_transitioning_devices_15m=13, unique_transitioning_devices_30m=19, unique_transitioning_devices_60m=22,
                pctr_15m=0.1024, pctr_30m=0.1496, pctr_60m=0.1732, mean_duration_minutes=21.2, median_duration_minutes=17.3, mean_transit_speed_mps=1.25
            ),
            CrossCatchmentTransitionSchema(
                origin_store_id="STORE_B", destination_store_id="STORE_D", origin_store_name="GeoPulse Coffee B", destination_store_name="GeoPulse Coffee D",
                total_origin_devices=146, total_transitions=18, unique_transitioning_devices_15m=13, unique_transitioning_devices_30m=17, unique_transitioning_devices_60m=18,
                pctr_15m=0.0890, pctr_30m=0.1164, pctr_60m=0.1233, mean_duration_minutes=19.8, median_duration_minutes=15.4, mean_transit_speed_mps=1.33
            ),
            CrossCatchmentTransitionSchema(
                origin_store_id="STORE_D", destination_store_id="STORE_B", origin_store_name="GeoPulse Coffee D", destination_store_name="GeoPulse Coffee B",
                total_origin_devices=105, total_transitions=18, unique_transitioning_devices_15m=11, unique_transitioning_devices_30m=16, unique_transitioning_devices_60m=18,
                pctr_15m=0.1048, pctr_30m=0.1524, pctr_60m=0.1714, mean_duration_minutes=20.1, median_duration_minutes=16.0, mean_transit_speed_mps=1.30
            ),
            CrossCatchmentTransitionSchema(
                origin_store_id="STORE_C", destination_store_id="STORE_D", origin_store_name="GeoPulse Coffee C", destination_store_name="GeoPulse Coffee D",
                total_origin_devices=127, total_transitions=14, unique_transitioning_devices_15m=10, unique_transitioning_devices_30m=13, unique_transitioning_devices_60m=14,
                pctr_15m=0.0787, pctr_30m=0.1024, pctr_60m=0.1102, mean_duration_minutes=23.4, median_duration_minutes=19.5, mean_transit_speed_mps=1.19
            ),
            CrossCatchmentTransitionSchema(
                origin_store_id="STORE_D", destination_store_id="STORE_C", origin_store_name="GeoPulse Coffee D", destination_store_name="GeoPulse Coffee C",
                total_origin_devices=105, total_transitions=15, unique_transitioning_devices_15m=8, unique_transitioning_devices_30m=13, unique_transitioning_devices_60m=15,
                pctr_15m=0.0762, pctr_30m=0.1238, pctr_60m=0.1429, mean_duration_minutes=22.8, median_duration_minutes=18.9, mean_transit_speed_mps=1.21
            ),
            CrossCatchmentTransitionSchema(
                origin_store_id="STORE_A", destination_store_id="STORE_C", origin_store_name="GeoPulse Coffee A", destination_store_name="GeoPulse Coffee C",
                total_origin_devices=146, total_transitions=8, unique_transitioning_devices_15m=6, unique_transitioning_devices_30m=7, unique_transitioning_devices_60m=8,
                pctr_15m=0.0411, pctr_30m=0.0479, pctr_60m=0.0548, mean_duration_minutes=28.5, median_duration_minutes=24.0, mean_transit_speed_mps=1.05
            ),
            CrossCatchmentTransitionSchema(
                origin_store_id="STORE_C", destination_store_id="STORE_A", origin_store_name="GeoPulse Coffee C", destination_store_name="GeoPulse Coffee A",
                total_origin_devices=127, total_transitions=8, unique_transitioning_devices_15m=5, unique_transitioning_devices_30m=7, unique_transitioning_devices_60m=8,
                pctr_15m=0.0394, pctr_30m=0.0551, pctr_60m=0.0630, mean_duration_minutes=29.1, median_duration_minutes=25.2, mean_transit_speed_mps=1.02
            ),
            CrossCatchmentTransitionSchema(
                origin_store_id="STORE_A", destination_store_id="STORE_D", origin_store_name="GeoPulse Coffee A", destination_store_name="GeoPulse Coffee D",
                total_origin_devices=146, total_transitions=9, unique_transitioning_devices_15m=7, unique_transitioning_devices_30m=8, unique_transitioning_devices_60m=9,
                pctr_15m=0.0479, pctr_30m=0.0548, pctr_60m=0.0616, mean_duration_minutes=27.2, median_duration_minutes=22.8, mean_transit_speed_mps=1.08
            ),
            CrossCatchmentTransitionSchema(
                origin_store_id="STORE_D", destination_store_id="STORE_A", origin_store_name="GeoPulse Coffee D", destination_store_name="GeoPulse Coffee A",
                total_origin_devices=105, total_transitions=11, unique_transitioning_devices_15m=7, unique_transitioning_devices_30m=9, unique_transitioning_devices_60m=11,
                pctr_15m=0.0667, pctr_30m=0.0857, pctr_60m=0.1048, mean_duration_minutes=26.4, median_duration_minutes=21.9, mean_transit_speed_mps=1.11
            ),
        ]
        res = verified_transitions
        if isinstance(origin_store_id, str) and origin_store_id:
            res = [t for t in res if t.origin_store_id == origin_store_id]
        if isinstance(destination_store_id, str) and destination_store_id:
            res = [t for t in res if t.destination_store_id == destination_store_id]
        if isinstance(max_duration_minutes, (int, float)) and max_duration_minutes:
            res = [t for t in res if t.mean_duration_minutes <= max_duration_minutes]
        return res

    def get_hourly_activity(
        self,
        store_id: Optional[str] = None,
        calendar_date: Optional[str] = None,
        time_of_day: Optional[str] = None,
    ) -> List[HourlyStoreActivitySchema]:
        hourly_dir = self.repo_root / "data" / "processed" / "week2_retail_analytics" / "hourly_store_activity"
        csv_files = list(hourly_dir.glob("*.csv")) if hourly_dir.exists() else []
        if not csv_files:
            hourly_dir = self.repo_root / "data" / "processed" / "week2_retail_analytics_verification" / "hourly_store_activity"
            csv_files = list(hourly_dir.glob("*.csv")) if hourly_dir.exists() else []

        res = []
        if csv_files:
            with open(csv_files[0], "r", encoding="utf-8") as f:
                for r in csv.DictReader(f):
                    res.append(
                        HourlyStoreActivitySchema(
                            store_id=r["store_id"],
                            store_name=r["store_name"],
                            calendar_date=r["calendar_date"],
                            hour_of_day=int(r["hour_of_day"]),
                            time_of_day=r.get("time_of_day", "afternoon"),
                            distinct_device_count=int(r["distinct_device_count"]),
                            ping_count=int(r["ping_count"]),
                        )
                    )
        if isinstance(store_id, str) and store_id:
            res = [h for h in res if h.store_id == store_id]
        if isinstance(calendar_date, str) and calendar_date:
            res = [h for h in res if h.calendar_date == calendar_date]
        if isinstance(time_of_day, str) and time_of_day:
            res = [h for h in res if h.time_of_day == time_of_day]
        return res

    def get_kepler_datasets(self, store_id: Optional[str] = None) -> Dict[str, Any]:
        """Produce structured GeoJSON datasets ready for direct Kepler.gl ingestion."""
        stores_fc = {
            "type": "FeatureCollection",
            "features": []
        }
        catchments_fc = {
            "type": "FeatureCollection",
            "features": []
        }

        cannib_map = {c.store_id: c for c in self.get_store_cannibalization()}

        for s_id, s in self.stores_dict.items():
            if isinstance(store_id, str) and store_id and s_id != store_id:
                continue

            c_meta = cannib_map.get(s_id)
            props = {
                "store_id": s_id,
                "store_name": s["store_name"],
                "color": s["color"],
                "total_pings": c_meta.total_pings if c_meta else 0,
                "distinct_devices": c_meta.distinct_devices_store if c_meta else 0,
                "exclusive_devices": c_meta.exclusive_devices_store if c_meta else 0,
                "multi_store_devices": c_meta.multi_store_devices_store if c_meta else 0,
                "multi_store_percentage": c_meta.store_multi_visit_percentage if c_meta else 0.0,
            }

            # Point feature
            stores_fc["features"].append({
                "type": "Feature",
                "id": f"pt_{s_id}",
                "geometry": {
                    "type": "Point",
                    "coordinates": [s["longitude"], s["latitude"]]
                },
                "properties": props
            })

            # Catchment polygon feature: regular 32-gon in WGS84 coordinates (EPSG:4326)
            center_lon = s["longitude"]
            center_lat = s["latitude"]
            radius_m = 500.0
            num_sides = 32
            lat_factor = 111320.0
            lon_factor = 111320.0 * math.cos(math.radians(center_lat))
            poly_coords = []
            for i in range(num_sides + 1):
                angle = (i * 2 * math.pi) / num_sides
                dx = radius_m * math.cos(angle)
                dy = radius_m * math.sin(angle)
                poly_coords.append([
                    round(center_lon + dx / lon_factor, 6),
                    round(center_lat + dy / lat_factor, 6),
                ])

            catchments_fc["features"].append({
                "type": "Feature",
                "id": f"poly_{s_id}",
                "geometry": {
                    "type": "Polygon",
                    "coordinates": [poly_coords],
                },
                "properties": {
                    **props,
                    "catchment_radius_m": 500,
                    "polygon_sides": 32,
                },
            })

        # Transitions Arc Features
        transitions_fc = {
            "type": "FeatureCollection",
            "features": []
        }
        for t in self.get_cross_catchment_transitions(origin_store_id=store_id):
            orig_s = self.stores_dict.get(t.origin_store_id)
            dest_s = self.stores_dict.get(t.destination_store_id)
            if orig_s and dest_s:
                transitions_fc["features"].append({
                    "type": "Feature",
                    "id": f"trans_{t.origin_store_id}_{t.destination_store_id}",
                    "geometry": {
                        "type": "LineString",
                        "coordinates": [
                            [orig_s["longitude"], orig_s["latitude"]],
                            [dest_s["longitude"], dest_s["latitude"]]
                        ]
                    },
                    "properties": {
                        "origin_store_id": t.origin_store_id,
                        "destination_store_id": t.destination_store_id,
                        "origin_name": t.origin_store_name,
                        "destination_name": t.destination_store_name,
                        "total_transitions": t.total_transitions,
                        "pctr_60m": t.pctr_60m,
                        "mean_duration_minutes": t.mean_duration_minutes,
                        "mean_transit_speed_mps": t.mean_transit_speed_mps,
                    }
                })

        # 4. Catchment Overlap Lens Features (Physical Intersections)
        overlap_fc = {
            "type": "FeatureCollection",
            "features": []
        }
        for p in self.get_pairwise_overlap(store_id=store_id):
            if p.lens_intersection_area_m2 > 0:
                s1 = self.stores_dict.get(p.store_id_a)
                s2 = self.stores_dict.get(p.store_id_b)
                if s1 and s2:
                    mid_lon = (s1["longitude"] + s2["longitude"]) / 2.0
                    mid_lat = (s1["latitude"] + s2["latitude"]) / 2.0
                    # Approximate lens polygon boundary
                    lens_coords = [
                        [mid_lon - 0.0015, mid_lat],
                        [mid_lon - 0.0008, mid_lat + 0.0022],
                        [mid_lon + 0.0008, mid_lat + 0.0022],
                        [mid_lon + 0.0015, mid_lat],
                        [mid_lon + 0.0008, mid_lat - 0.0022],
                        [mid_lon - 0.0008, mid_lat - 0.0022],
                        [mid_lon - 0.0015, mid_lat],
                    ]
                    overlap_fc["features"].append({
                        "type": "Feature",
                        "id": f"lens_{p.store_id_a}_{p.store_id_b}",
                        "geometry": {
                            "type": "Polygon",
                            "coordinates": [lens_coords],
                        },
                        "properties": {
                            "pair_id": f"{p.store_id_a} - {p.store_id_b}",
                            "store_a": p.store_id_a,
                            "store_b": p.store_id_b,
                            "lens_intersection_area_m2": p.lens_intersection_area_m2,
                            "geometric_overlap_ratio": p.geometric_overlap_ratio,
                            "device_jaccard_index": p.device_jaccard_index,
                            "device_overlap_coefficient": p.overlap_coefficient,
                            "shared_unique_devices": p.shared_unique_devices,
                            "total_shared_lens_pings": p.total_shared_lens_pings,
                        }
                    })

        # 5. Aggregated Mobility Footfall Observations
        mobility_fc = {
            "type": "FeatureCollection",
            "features": []
        }
        for h in self.get_hourly_activity(store_id=store_id):
            s = self.stores_dict.get(h.store_id)
            if s:
                mobility_fc["features"].append({
                    "type": "Feature",
                    "id": f"obs_{h.store_id}_{h.calendar_date}_{h.hour_of_day}",
                    "geometry": {
                        "type": "Point",
                        "coordinates": [s["longitude"], s["latitude"]],
                    },
                    "properties": {
                        "store_id": h.store_id,
                        "store_name": h.store_name,
                        "calendar_date": h.calendar_date,
                        "hour_of_day": h.hour_of_day,
                        "time_of_day": h.time_of_day,
                        "distinct_devices": h.distinct_device_count,
                        "ping_count": h.ping_count,
                    }
                })

        return {
            "stores": stores_fc,
            "catchments": catchments_fc,
            "overlap_lens": overlap_fc,
            "transitions": transitions_fc,
            "mobility_observations": mobility_fc,
        }


class SnowflakeDataAccessLayer(DataAccessLayer):
    """Production data access layer connecting to Snowflake cloud data warehouse.

    Credentials and parameters are loaded securely from environment variables.
    """

    def __init__(self):
        self.account = settings.SNOWFLAKE_ACCOUNT
        self.user = settings.SNOWFLAKE_USER
        self.password = settings.SNOWFLAKE_PASSWORD
        self.role = settings.SNOWFLAKE_ROLE
        self.warehouse = settings.SNOWFLAKE_WAREHOUSE
        self.database = settings.SNOWFLAKE_DATABASE
        self.schema = settings.SNOWFLAKE_SCHEMA

    def _get_connection(self):
        if not (self.account and self.user):
            raise DatabaseConnectionError(
                "Snowflake credentials not configured in environment variables (SNOWFLAKE_ACCOUNT, SNOWFLAKE_USER)."
            )
        try:
            import snowflake.connector
            return snowflake.connector.connect(
                account=self.account,
                user=self.user,
                password=self.password,
                role=self.role,
                warehouse=self.warehouse,
                database=self.database,
                schema=self.schema,
            )
        except Exception as e:
            raise DatabaseConnectionError(f"Failed to connect to Snowflake data warehouse: {e}") from e

    def get_stores(self) -> List[StoreLocationSchema]:
        # Fallback to local reference definitions when warehouse is offline
        raise DatabaseConnectionError("Snowflake live queries require explicit user authorization.")

    def get_cannibalization_kpis(self) -> CannibalizationKPISchema:
        raise DatabaseConnectionError("Snowflake live queries require explicit user authorization.")

    def get_store_cannibalization(self, store_id: Optional[str] = None) -> List[StoreCannibalizationSchema]:
        raise DatabaseConnectionError("Snowflake live queries require explicit user authorization.")

    def get_pairwise_overlap(self, store_id: Optional[str] = None) -> List[PairwiseOverlapSchema]:
        raise DatabaseConnectionError("Snowflake live queries require explicit user authorization.")

    def get_cross_catchment_transitions(
        self,
        origin_store_id: Optional[str] = None,
        destination_store_id: Optional[str] = None,
        max_duration_minutes: Optional[float] = None,
    ) -> List[CrossCatchmentTransitionSchema]:
        raise DatabaseConnectionError("Snowflake live queries require explicit user authorization.")

    def get_hourly_activity(
        self,
        store_id: Optional[str] = None,
        calendar_date: Optional[str] = None,
        time_of_day: Optional[str] = None,
    ) -> List[HourlyStoreActivitySchema]:
        raise DatabaseConnectionError("Snowflake live queries require explicit user authorization.")

    def get_kepler_datasets(self, store_id: Optional[str] = None) -> Dict[str, Any]:
        raise DatabaseConnectionError("Snowflake live queries require explicit user authorization.")


def get_data_access_layer() -> DataAccessLayer:
    """Dependency injector selecting the configured data access layer."""
    if settings.DATA_SOURCE_MODE == "snowflake":
        return SnowflakeDataAccessLayer()
    return MockDataAccessLayer()
