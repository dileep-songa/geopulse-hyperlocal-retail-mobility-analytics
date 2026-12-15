"""Controlled Data-Access Layer for GeoPulse Hyper-Local Mobility API.

Provides clean separation between data retrieval and API routing.
Supports Mock Data Access (offline local development/testing) and Snowflake Data Access.
Snowflake credentials remain strictly server-side.
"""

from abc import ABC, abstractmethod
import csv
from datetime import datetime, timedelta, timezone
import json
import math
import os
from pathlib import Path
import threading
from typing import Any, Dict, List, Optional

from backend.app.config import settings
from backend.app.schemas import (
    CannibalizationKPISchema,
    CrossCatchmentTransitionSchema,
    H3HourlyResponse,
    H3HourlyRowSchema,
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


# UTM Zone 43N / WGS84 Constants for exact inverse projection
WGS84_A = 6378137.0
WGS84_F = 1.0 / 298.257223563
WGS84_E2 = WGS84_F * (2.0 - WGS84_F)
WGS84_E_PRIME_SQ = WGS84_E2 / (1.0 - WGS84_E2)
UTM_K0 = 0.9996
UTM_FALSE_EASTING = 500000.0
UTM_FALSE_NORTHING = 0.0
UTM_ZONE_43_CENTRAL_MERIDIAN = 75.0


def utm43n_to_wgs84(easting: float, northing: float) -> tuple[float, float]:
    """Inverse transverse Mercator projection from UTM Zone 43N (EPSG:32643) to WGS84 (EPSG:4326)."""
    x = easting - UTM_FALSE_EASTING
    y = northing - UTM_FALSE_NORTHING

    e1 = (1.0 - math.sqrt(1.0 - WGS84_E2)) / (1.0 + math.sqrt(1.0 - WGS84_E2))
    M = y / UTM_K0
    mu = M / (WGS84_A * (1.0 - WGS84_E2 / 4.0 - 3.0 * WGS84_E2 * WGS84_E2 / 64.0 - 5.0 * (WGS84_E2 ** 3) / 256.0))

    phi1_rad = (
        mu
        + (3.0 * e1 / 2.0 - 27.0 * (e1 ** 3) / 32.0) * math.sin(2.0 * mu)
        + (21.0 * (e1 ** 2) / 16.0 - 55.0 * (e1 ** 4) / 32.0) * math.sin(4.0 * mu)
        + (151.0 * (e1 ** 3) / 96.0) * math.sin(6.0 * mu)
        + (1097.0 * (e1 ** 4) / 512.0) * math.sin(8.0 * mu)
    )

    sin_phi1 = math.sin(phi1_rad)
    cos_phi1 = math.cos(phi1_rad)
    tan_phi1 = math.tan(phi1_rad)

    N1 = WGS84_A / math.sqrt(1.0 - WGS84_E2 * sin_phi1 * sin_phi1)
    T1 = tan_phi1 * tan_phi1
    C1 = WGS84_E_PRIME_SQ * cos_phi1 * cos_phi1
    R1 = WGS84_A * (1.0 - WGS84_E2) / ((1.0 - WGS84_E2 * sin_phi1 * sin_phi1) ** 1.5)
    D = x / (N1 * UTM_K0)

    lat_rad = phi1_rad - (N1 * tan_phi1 / R1) * (
        (D ** 2) / 2.0
        - (5.0 + 3.0 * T1 + 10.0 * C1 - 4.0 * C1 * C1 - 9.0 * WGS84_E_PRIME_SQ) * (D ** 4) / 24.0
        + (61.0 + 90.0 * T1 + 298.0 * C1 + 45.0 * T1 * T1 - 252.0 * WGS84_E_PRIME_SQ - 3.0 * C1 * C1) * (D ** 6) / 720.0
    )
    lon_rad = math.radians(UTM_ZONE_43_CENTRAL_MERIDIAN) + (
        D
        - (1.0 + 2.0 * T1 + C1) * (D ** 3) / 6.0
        + (5.0 - 2.0 * C1 + 28.0 * T1 - 3.0 * C1 * C1 + 8.0 * WGS84_E_PRIME_SQ + 24.0 * T1 * T1) * (D ** 5) / 120.0
    ) / cos_phi1

    return math.degrees(lon_rad), math.degrees(lat_rad)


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
        """Fetch directional inter-catchment synthetic device transitions."""
        pass

    @abstractmethod
    def get_hourly_activity(
        self,
        store_id: Optional[str] = None,
        calendar_date: Optional[str] = None,
        time_of_day: Optional[str] = None,
    ) -> List[HourlyStoreActivitySchema]:
        """Fetch diurnal store catchment ping activity."""
        pass

    @abstractmethod
    def get_kepler_datasets(self, store_id: Optional[str] = None) -> Dict[str, Any]:
        """Fetch Kepler.gl formatted GeoJSON feature layers."""
        pass

    @abstractmethod
    def get_h3_hourly_activity(
        self,
        h3_resolution: Optional[int] = None,
        local_date: Optional[str] = None,
        hour_of_day: Optional[int] = None,
        observed_only: bool = False,
    ) -> H3HourlyResponse:
        """Fetch Week 4 H3 spatial-temporal hourly aggregates (resolutions 9 and 10)."""
        pass

    @staticmethod
    def _build_kepler_datasets_payload(
        all_stores: List[StoreLocationSchema],
        transitions: List[CrossCatchmentTransitionSchema],
        overlaps: List[PairwiseOverlapSchema],
        hourly_activity: List[HourlyStoreActivitySchema],
        store_id: Optional[str] = None,
        store_feature_prefix: str = "store",
        catchment_feature_prefix: str = "catchment",
        polygon_overrides: Optional[Dict[str, List[tuple[float, float]]]] = None,
    ) -> Dict[str, Any]:
        """Build consistent Kepler.gl GeoJSON feature layers for mock and Snowflake modes."""
        from src.temporal_mobility_analytics import (
            compute_convex_polygon_intersection,
            generate_regular_32gon_vertices,
            wgs84_to_utm43n,
        )

        all_stores_dict = {s.store_id: s for s in all_stores}
        stores_list = [s for s in all_stores if s.store_id == store_id] if store_id else all_stores

        # 1. Candidate Store Point Features
        stores_fc = {
            "type": "FeatureCollection",
            "features": [
                {
                    "type": "Feature",
                    "id": f"{store_feature_prefix}_{s.store_id}",
                    "geometry": {
                        "type": "Point",
                        "coordinates": [s.longitude, s.latitude],
                    },
                    "properties": {
                        "store_id": s.store_id,
                        "store_name": s.store_name,
                        "catchment_radius_m": s.catchment_radius_m,
                        "location_type": s.location_type,
                        "data_provenance": s.data_provenance,
                        "color": s.color,
                    },
                }
                for s in stores_list
            ],
        }

        # 2. 500m Store Catchment Buffers (Regular 32-gons in EPSG:32643 -> WGS84)
        catchments_fc = {
            "type": "FeatureCollection",
            "features": [],
        }
        store_polygons: Dict[str, List[tuple[float, float]]] = {}
        for s in all_stores_dict.values():
            override_poly = polygon_overrides.get(s.store_id) if polygon_overrides else None
            if override_poly:
                poly_utm = override_poly
            else:
                e, n = wgs84_to_utm43n(s.longitude, s.latitude)
                poly_utm = generate_regular_32gon_vertices(e, n, s.catchment_radius_m)
            store_polygons[s.store_id] = poly_utm

            if not store_id or s.store_id == store_id:
                wgs84_ring = [
                    [round(lon, 6), round(lat, 6)]
                    for lon, lat in (utm43n_to_wgs84(pt_e, pt_n) for pt_e, pt_n in poly_utm)
                ]
                if wgs84_ring and wgs84_ring[0] != wgs84_ring[-1]:
                    wgs84_ring.append(wgs84_ring[0])

                catchments_fc["features"].append({
                    "type": "Feature",
                    "id": f"{catchment_feature_prefix}_{s.store_id}",
                    "geometry": {
                        "type": "Polygon",
                        "coordinates": [wgs84_ring],
                    },
                    "properties": {
                        "store_id": s.store_id,
                        "store_name": s.store_name,
                        "catchment_radius_m": s.catchment_radius_m,
                        "geometry_type": "regular_32_gon",
                        "color": s.color,
                    },
                })

        # 3. Directed Cross-Catchment Mobility Transitions
        transitions_fc = {
            "type": "FeatureCollection",
            "features": [],
        }
        for t in transitions:
            orig = all_stores_dict.get(t.origin_store_id)
            dest = all_stores_dict.get(t.destination_store_id)
            if orig and dest:
                transitions_fc["features"].append({
                    "type": "Feature",
                    "id": f"trans_{t.origin_store_id}_{t.destination_store_id}",
                    "geometry": {
                        "type": "LineString",
                        "coordinates": [
                            [orig.longitude, orig.latitude],
                            [dest.longitude, dest.latitude],
                        ],
                    },
                    "properties": {
                        "pair": f"{t.origin_store_id} -> {t.destination_store_id}",
                        "origin_store_id": t.origin_store_id,
                        "destination_store_id": t.destination_store_id,
                        "origin_store_name": t.origin_store_name,
                        "destination_store_name": t.destination_store_name,
                        "total_transitions": t.total_transitions,
                        "pctr_60m": t.pctr_60m,
                        "median_transit_minutes": t.median_transit_minutes,
                        "mean_transit_speed_mps": t.mean_transit_speed_mps,
                    },
                })

        # 4. Catchment Overlap Lens Features (EPSG:32643 Sutherland-Hodgman -> WGS84)
        overlap_fc = {
            "type": "FeatureCollection",
            "features": [],
        }
        for p in overlaps:
            if p.lens_intersection_area_m2 > 0:
                poly_a = store_polygons.get(p.store_id_a)
                poly_b = store_polygons.get(p.store_id_b)
                if poly_a and poly_b:
                    try:
                        inter_vertices = compute_convex_polygon_intersection(poly_a, poly_b)
                    except Exception:
                        inter_vertices = []
                    if inter_vertices:
                        wgs84_coords = [
                            [round(lon, 6), round(lat, 6)]
                            for lon, lat in (utm43n_to_wgs84(e, n) for e, n in inter_vertices)
                        ]
                        if wgs84_coords and wgs84_coords[0] != wgs84_coords[-1]:
                            wgs84_coords.append(wgs84_coords[0])

                        overlap_fc["features"].append({
                            "type": "Feature",
                            "id": f"lens_{p.store_id_a}_{p.store_id_b}",
                            "geometry": {
                                "type": "Polygon",
                                "coordinates": [wgs84_coords],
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
                                "geometry_source": "EPSG:32643 Sutherland-Hodgman polygon clipping reprojected to WGS84",
                            },
                        })

        # 5. Aggregated Mobility Footfall Observations
        mobility_fc = {
            "type": "FeatureCollection",
            "features": [],
        }
        for h in hourly_activity:
            s = all_stores_dict.get(h.store_id)
            if s:
                mobility_fc["features"].append({
                    "type": "Feature",
                    "id": f"obs_{h.store_id}_{h.calendar_date}_{h.hour_of_day}",
                    "geometry": {
                        "type": "Point",
                        "coordinates": [s.longitude, s.latitude],
                    },
                    "properties": {
                        "store_id": h.store_id,
                        "store_name": h.store_name,
                        "calendar_date": h.calendar_date,
                        "hour_of_day": h.hour_of_day,
                        "time_of_day": h.time_of_day,
                        "distinct_devices": h.distinct_device_count,
                        "ping_count": h.ping_count,
                    },
                })

        return {
            "stores": stores_fc,
            "catchments": catchments_fc,
            "overlap_lens": overlap_fc,
            "transitions": transitions_fc,
            "mobility_observations": mobility_fc,
        }

    def get_connection_status(self) -> Dict[str, Any]:
        """Report non-blocking data source connection status."""
        return {
            "connection_status": "mock",
            "snowflake_connected": False,
            "detail": None,
        }

    def close(self) -> None:
        """Release any held data-access resources."""
        pass


class MockDataAccessLayer(DataAccessLayer):
    """Local, offline data access layer using verified repository artifacts."""

    def __init__(self, repo_root: Optional[Path] = None):
        self.repo_root = repo_root or Path(__file__).resolve().parents[2]
        self._h3_hourly_cache: Optional[tuple[str, List[H3HourlyRowSchema]]] = None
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
            observation_window_start_ist="2026-11-16 08:00:07.600",
            observation_window_end_ist="2026-11-17 06:52:00.701",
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
                observation_window_start_ist="2026-11-16 08:00:07.600",
                observation_window_end_ist="2026-11-17 06:52:00.701",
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
                observation_window_start_ist="2026-11-16 08:00:07.600",
                observation_window_end_ist="2026-11-17 06:52:00.701",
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
                observation_window_start_ist="2026-11-16 08:00:07.600",
                observation_window_end_ist="2026-11-17 06:52:00.701",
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
                observation_window_start_ist="2026-11-16 08:00:07.600",
                observation_window_end_ist="2026-11-17 06:52:00.701",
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
                shared_unique_devices=56,
                union_unique_devices=236,
                device_jaccard_index=0.2373,
                overlap_coefficient=0.3836,
                total_shared_lens_pings=60,
                mean_hourly_shared_devices=4.33,
                peak_hourly_shared_devices=9,
                pctr_15m_a_to_b=0.1438,
                pctr_30m_a_to_b=0.1438,
                pctr_60m_a_to_b=0.1575,
                pctr_15m_b_to_a=0.1575,
                pctr_30m_b_to_a=0.1575,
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
                shared_unique_devices=17,
                union_unique_devices=256,
                device_jaccard_index=0.0664,
                overlap_coefficient=0.1339,
                total_shared_lens_pings=0,
                mean_hourly_shared_devices=1.43,
                peak_hourly_shared_devices=3,
                pctr_15m_a_to_b=0.0411,
                pctr_30m_a_to_b=0.0411,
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
                shared_unique_devices=20,
                union_unique_devices=231,
                device_jaccard_index=0.0866,
                overlap_coefficient=0.1905,
                total_shared_lens_pings=0,
                mean_hourly_shared_devices=1.56,
                peak_hourly_shared_devices=3,
                pctr_15m_a_to_b=0.0411,
                pctr_30m_a_to_b=0.0479,
                pctr_60m_a_to_b=0.0616,
                pctr_15m_b_to_a=0.0952,
                pctr_30m_b_to_a=0.0952,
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
                shared_unique_devices=50,
                union_unique_devices=223,
                device_jaccard_index=0.2242,
                overlap_coefficient=0.3937,
                total_shared_lens_pings=16,
                mean_hourly_shared_devices=4.30,
                peak_hourly_shared_devices=7,
                pctr_15m_a_to_b=0.1438,
                pctr_30m_a_to_b=0.1507,
                pctr_60m_a_to_b=0.1507,
                pctr_15m_b_to_a=0.1496,
                pctr_30m_b_to_a=0.1654,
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
                shared_unique_devices=40,
                union_unique_devices=211,
                device_jaccard_index=0.1896,
                overlap_coefficient=0.3810,
                total_shared_lens_pings=19,
                mean_hourly_shared_devices=3.18,
                peak_hourly_shared_devices=6,
                pctr_15m_a_to_b=0.1096,
                pctr_30m_a_to_b=0.1164,
                pctr_60m_a_to_b=0.1233,
                pctr_15m_b_to_a=0.1714,
                pctr_30m_b_to_a=0.1714,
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
                shared_unique_devices=33,
                union_unique_devices=199,
                device_jaccard_index=0.1658,
                overlap_coefficient=0.3143,
                total_shared_lens_pings=0,
                mean_hourly_shared_devices=3.00,
                peak_hourly_shared_devices=5,
                pctr_15m_a_to_b=0.0945,
                pctr_30m_a_to_b=0.0945,
                pctr_60m_a_to_b=0.1102,
                pctr_15m_b_to_a=0.0952,
                pctr_30m_b_to_a=0.1143,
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
                total_origin_devices=146, total_transitions=23, unique_transitioning_devices_15m=21, unique_transitioning_devices_30m=21, unique_transitioning_devices_60m=23,
                pctr_15m=0.1438, pctr_30m=0.1438, pctr_60m=0.1575, median_transit_minutes=0.82, mean_transit_speed_mps=7.48
            ),
            CrossCatchmentTransitionSchema(
                origin_store_id="STORE_B", destination_store_id="STORE_A", origin_store_name="GeoPulse Coffee B", destination_store_name="GeoPulse Coffee A",
                total_origin_devices=146, total_transitions=26, unique_transitioning_devices_15m=23, unique_transitioning_devices_30m=23, unique_transitioning_devices_60m=26,
                pctr_15m=0.1575, pctr_30m=0.1575, pctr_60m=0.1781, median_transit_minutes=0.96, mean_transit_speed_mps=5.96
            ),
            CrossCatchmentTransitionSchema(
                origin_store_id="STORE_B", destination_store_id="STORE_C", origin_store_name="GeoPulse Coffee B", destination_store_name="GeoPulse Coffee C",
                total_origin_devices=146, total_transitions=22, unique_transitioning_devices_15m=21, unique_transitioning_devices_30m=22, unique_transitioning_devices_60m=22,
                pctr_15m=0.1438, pctr_30m=0.1507, pctr_60m=0.1507, median_transit_minutes=0.85, mean_transit_speed_mps=6.94
            ),
            CrossCatchmentTransitionSchema(
                origin_store_id="STORE_C", destination_store_id="STORE_B", origin_store_name="GeoPulse Coffee C", destination_store_name="GeoPulse Coffee B",
                total_origin_devices=127, total_transitions=22, unique_transitioning_devices_15m=19, unique_transitioning_devices_30m=21, unique_transitioning_devices_60m=22,
                pctr_15m=0.1496, pctr_30m=0.1654, pctr_60m=0.1732, median_transit_minutes=0.80, mean_transit_speed_mps=5.94
            ),
            CrossCatchmentTransitionSchema(
                origin_store_id="STORE_B", destination_store_id="STORE_D", origin_store_name="GeoPulse Coffee B", destination_store_name="GeoPulse Coffee D",
                total_origin_devices=146, total_transitions=18, unique_transitioning_devices_15m=16, unique_transitioning_devices_30m=17, unique_transitioning_devices_60m=18,
                pctr_15m=0.1096, pctr_30m=0.1164, pctr_60m=0.1233, median_transit_minutes=0.95, mean_transit_speed_mps=7.79
            ),
            CrossCatchmentTransitionSchema(
                origin_store_id="STORE_D", destination_store_id="STORE_B", origin_store_name="GeoPulse Coffee D", destination_store_name="GeoPulse Coffee B",
                total_origin_devices=105, total_transitions=18, unique_transitioning_devices_15m=18, unique_transitioning_devices_30m=18, unique_transitioning_devices_60m=18,
                pctr_15m=0.1714, pctr_30m=0.1714, pctr_60m=0.1714, median_transit_minutes=0.98, mean_transit_speed_mps=5.89
            ),
            CrossCatchmentTransitionSchema(
                origin_store_id="STORE_C", destination_store_id="STORE_D", origin_store_name="GeoPulse Coffee C", destination_store_name="GeoPulse Coffee D",
                total_origin_devices=127, total_transitions=14, unique_transitioning_devices_15m=12, unique_transitioning_devices_30m=12, unique_transitioning_devices_60m=14,
                pctr_15m=0.0945, pctr_30m=0.0945, pctr_60m=0.1102, median_transit_minutes=1.56, mean_transit_speed_mps=6.23
            ),
            CrossCatchmentTransitionSchema(
                origin_store_id="STORE_D", destination_store_id="STORE_C", origin_store_name="GeoPulse Coffee D", destination_store_name="GeoPulse Coffee C",
                total_origin_devices=105, total_transitions=15, unique_transitioning_devices_15m=10, unique_transitioning_devices_30m=12, unique_transitioning_devices_60m=15,
                pctr_15m=0.0952, pctr_30m=0.1143, pctr_60m=0.1429, median_transit_minutes=5.35, mean_transit_speed_mps=4.60
            ),
            CrossCatchmentTransitionSchema(
                origin_store_id="STORE_A", destination_store_id="STORE_C", origin_store_name="GeoPulse Coffee A", destination_store_name="GeoPulse Coffee C",
                total_origin_devices=146, total_transitions=8, unique_transitioning_devices_15m=6, unique_transitioning_devices_30m=6, unique_transitioning_devices_60m=8,
                pctr_15m=0.0411, pctr_30m=0.0411, pctr_60m=0.0548, median_transit_minutes=4.79, mean_transit_speed_mps=4.89
            ),
            CrossCatchmentTransitionSchema(
                origin_store_id="STORE_C", destination_store_id="STORE_A", origin_store_name="GeoPulse Coffee C", destination_store_name="GeoPulse Coffee A",
                total_origin_devices=127, total_transitions=8, unique_transitioning_devices_15m=5, unique_transitioning_devices_30m=7, unique_transitioning_devices_60m=8,
                pctr_15m=0.0394, pctr_30m=0.0551, pctr_60m=0.0630, median_transit_minutes=9.39, mean_transit_speed_mps=4.60
            ),
            CrossCatchmentTransitionSchema(
                origin_store_id="STORE_A", destination_store_id="STORE_D", origin_store_name="GeoPulse Coffee A", destination_store_name="GeoPulse Coffee D",
                total_origin_devices=146, total_transitions=9, unique_transitioning_devices_15m=6, unique_transitioning_devices_30m=7, unique_transitioning_devices_60m=9,
                pctr_15m=0.0411, pctr_30m=0.0479, pctr_60m=0.0616, median_transit_minutes=1.88, mean_transit_speed_mps=6.57
            ),
            CrossCatchmentTransitionSchema(
                origin_store_id="STORE_D", destination_store_id="STORE_A", origin_store_name="GeoPulse Coffee D", destination_store_name="GeoPulse Coffee A",
                total_origin_devices=105, total_transitions=11, unique_transitioning_devices_15m=10, unique_transitioning_devices_30m=10, unique_transitioning_devices_60m=11,
                pctr_15m=0.0952, pctr_30m=0.0952, pctr_60m=0.1048, median_transit_minutes=1.63, mean_transit_speed_mps=8.30
            ),
        ]
        res = verified_transitions
        if isinstance(origin_store_id, str) and origin_store_id:
            res = [t for t in res if t.origin_store_id == origin_store_id]
        if isinstance(destination_store_id, str) and destination_store_id:
            res = [t for t in res if t.destination_store_id == destination_store_id]
        if isinstance(max_duration_minutes, (int, float)):
            res = [
                t for t in res
                if t.median_transit_minutes is not None and t.median_transit_minutes <= max_duration_minutes
            ]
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
                    hour = int(r["hour_of_day"])
                    res.append(
                        HourlyStoreActivitySchema(
                            store_id=r["store_id"],
                            store_name=r["store_name"],
                            calendar_date=r["calendar_date"],
                            hour_of_day=hour,
                            time_of_day=_derive_time_of_day(hour),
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
        filter_store_id = store_id if isinstance(store_id, str) and store_id else None
        polygon_overrides = {
            s_id: s["polygon_vertices"]
            for s_id, s in self.stores_dict.items()
            if s.get("polygon_vertices")
        }
        return self._build_kepler_datasets_payload(
            all_stores=self.get_stores(),
            transitions=self.get_cross_catchment_transitions(origin_store_id=filter_store_id),
            overlaps=self.get_pairwise_overlap(store_id=filter_store_id),
            hourly_activity=self.get_hourly_activity(store_id=filter_store_id),
            store_id=filter_store_id,
            store_feature_prefix="pt",
            catchment_feature_prefix="poly",
            polygon_overrides=polygon_overrides or None,
        )

    @staticmethod
    def _parse_optional_float(raw: Any) -> Optional[float]:
        if raw is None or raw == "":
            return None
        return float(raw)

    @staticmethod
    def _ist_hour_buckets(local_date: str, hour_of_day: int) -> tuple[str, str]:
        ist_tz = timezone(timedelta(hours=5, minutes=30))
        base = datetime.strptime(local_date, "%Y-%m-%d")
        ist_dt = datetime(base.year, base.month, base.day, hour_of_day, 0, 0, tzinfo=ist_tz)
        utc_dt = ist_dt.astimezone(timezone.utc)
        return utc_dt.strftime("%Y-%m-%dT%H:%M:%SZ"), ist_dt.isoformat()

    def _load_h3_hourly_rows(self) -> tuple[str, List[H3HourlyRowSchema]]:
        if self._h3_hourly_cache is not None:
            return self._h3_hourly_cache

        spark_dir = self.repo_root / "data" / "processed" / "week4_h3_spark" / "h3_hourly_activity"
        spark_csvs = sorted(spark_dir.glob("part-*.csv")) if spark_dir.is_dir() else []
        phase1a_csv = self.repo_root / "data" / "processed" / "week4_h3_activity" / "h3_hourly_activity.csv"

        rows: List[H3HourlyRowSchema] = []
        source_layer = ""

        csv_sources: List[Path] = []
        if spark_csvs:
            csv_sources = spark_csvs
            source_layer = "week4_h3_spark_csv"
        elif phase1a_csv.is_file():
            csv_sources = [phase1a_csv]
            source_layer = "week4_h3_phase1a_csv"

        if csv_sources:
            for path in csv_sources:
                with open(path, "r", encoding="utf-8", newline="") as handle:
                    for r in csv.DictReader(handle):
                        rows.append(
                            H3HourlyRowSchema(
                                h3_resolution=int(r["h3_resolution"]),
                                hex_id=str(r["hex_id"]),
                                local_date=str(r["local_date"]),
                                hour_of_day=int(r["hour_of_day"]),
                                utc_hour_bucket=str(r["utc_hour_bucket"]),
                                ist_hour_bucket=str(r["ist_hour_bucket"]),
                                total_pings=int(r["total_pings"]),
                                distinct_devices=int(r["distinct_devices"]),
                                stationary_dwell_pings=int(r["stationary_dwell_pings"]),
                                pedestrian_pings=int(r["pedestrian_pings"]),
                                vehicular_pings=int(r["vehicular_pings"]),
                                non_vehicular_share=self._parse_optional_float(r.get("non_vehicular_share")),
                                stationary_dwell_ratio=self._parse_optional_float(r.get("stationary_dwell_ratio")),
                                observed_overlapping_store_count_in_hour=int(r["observed_overlapping_store_count_in_hour"]),
                                observed_intersecting_store_ids_in_hour=str(r.get("observed_intersecting_store_ids_in_hour") or ""),
                                observed_catchment_status_in_hour=str(r["observed_catchment_status_in_hour"]),
                                observed_overlapping_store_count_in_local_date=int(r["observed_overlapping_store_count_in_local_date"]),
                                observed_intersecting_store_ids_in_local_date=str(r.get("observed_intersecting_store_ids_in_local_date") or ""),
                                observed_catchment_status_in_local_date=str(r["observed_catchment_status_in_local_date"]),
                            )
                        )
            self._h3_hourly_cache = (source_layer, rows)
            return self._h3_hourly_cache

        bundle_path = Path(__file__).resolve().parent / "data" / "h3_hourly_canonical_10k.json"
        if not bundle_path.is_file():
            raise DataAccessError(f"Canonical H3 hourly reference bundle missing: {bundle_path}")

        bundle = json.loads(bundle_path.read_text(encoding="utf-8"))
        cell_dates = bundle["cell_dates"]
        obs_by_key = {(int(o[0]), int(o[1])): o for o in bundle["observed_hours"]}
        bucket_cache: Dict[tuple[str, int], tuple[str, str]] = {}

        for idx, cd in enumerate(cell_dates):
            res_val, hex_id, local_date, date_cnt, date_stores, date_status = cd
            for hour in range(24):
                b_key = (local_date, hour)
                if b_key not in bucket_cache:
                    bucket_cache[b_key] = self._ist_hour_buckets(local_date, hour)
                utc_b, ist_b = bucket_cache[b_key]
                obs = obs_by_key.get((idx, hour))
                if obs is not None:
                    rows.append(
                        H3HourlyRowSchema(
                            h3_resolution=int(res_val),
                            hex_id=str(hex_id),
                            local_date=str(local_date),
                            hour_of_day=hour,
                            utc_hour_bucket=utc_b,
                            ist_hour_bucket=ist_b,
                            total_pings=int(obs[2]),
                            distinct_devices=int(obs[3]),
                            stationary_dwell_pings=int(obs[4]),
                            pedestrian_pings=int(obs[5]),
                            vehicular_pings=int(obs[6]),
                            non_vehicular_share=obs[7],
                            stationary_dwell_ratio=obs[8],
                            observed_overlapping_store_count_in_hour=int(obs[9]),
                            observed_intersecting_store_ids_in_hour=str(obs[10] or ""),
                            observed_catchment_status_in_hour=str(obs[11]),
                            observed_overlapping_store_count_in_local_date=int(date_cnt),
                            observed_intersecting_store_ids_in_local_date=str(date_stores or ""),
                            observed_catchment_status_in_local_date=str(date_status),
                        )
                    )
                else:
                    rows.append(
                        H3HourlyRowSchema(
                            h3_resolution=int(res_val),
                            hex_id=str(hex_id),
                            local_date=str(local_date),
                            hour_of_day=hour,
                            utc_hour_bucket=utc_b,
                            ist_hour_bucket=ist_b,
                            total_pings=0,
                            distinct_devices=0,
                            stationary_dwell_pings=0,
                            pedestrian_pings=0,
                            vehicular_pings=0,
                            non_vehicular_share=None,
                            stationary_dwell_ratio=None,
                            observed_overlapping_store_count_in_hour=0,
                            observed_intersecting_store_ids_in_hour="",
                            observed_catchment_status_in_hour="no_observation",
                            observed_overlapping_store_count_in_local_date=int(date_cnt),
                            observed_intersecting_store_ids_in_local_date=str(date_stores or ""),
                            observed_catchment_status_in_local_date=str(date_status),
                        )
                    )

        self._h3_hourly_cache = ("week4_h3_canonical_reference", rows)
        return self._h3_hourly_cache

    def get_h3_hourly_activity(
        self,
        h3_resolution: Optional[int] = None,
        local_date: Optional[str] = None,
        hour_of_day: Optional[int] = None,
        observed_only: bool = False,
    ) -> H3HourlyResponse:
        source_layer, all_rows = self._load_h3_hourly_rows()
        available_resolutions = sorted({r.h3_resolution for r in all_rows})
        available_dates = sorted({r.local_date for r in all_rows})

        filtered = all_rows
        if h3_resolution is not None:
            filtered = [r for r in filtered if r.h3_resolution == h3_resolution]
        if local_date:
            filtered = [r for r in filtered if r.local_date == local_date]
        if hour_of_day is not None:
            filtered = [r for r in filtered if r.hour_of_day == hour_of_day]
        if observed_only:
            filtered = [r for r in filtered if r.total_pings > 0]

        observed_count = sum(1 for r in filtered if r.total_pings > 0)
        empty_count = len(filtered) - observed_count

        return H3HourlyResponse(
            data_provenance="geopulse_synthetic_v1",
            source_layer=source_layer,
            timezone="Asia/Kolkata",
            total_rows=len(filtered),
            observed_rows=observed_count,
            empty_observation_rows=empty_count,
            available_resolutions=available_resolutions,
            available_dates=available_dates,
            rows=filtered,
        )


def _derive_time_of_day(hour_of_day: int) -> str:
    """Derive diurnal daypart label from IST hour_of_day (matching dbt staging logic)."""
    if 6 <= hour_of_day <= 11:
        return "morning"
    if 12 <= hour_of_day <= 16:
        return "afternoon"
    if 17 <= hour_of_day <= 21:
        return "evening"
    return "night"


class SnowflakeDataAccessLayer(DataAccessLayer):
    """Production data access layer connecting to Snowflake cloud data warehouse.

    Reuses a single authenticated connection safely across requests via an RLock,
    validates session health before reuse, and closes cleanly on shutdown.
    Credentials and parameters are loaded securely from environment variables.
    """

    _SESSION_EXPIRED_TOKENS = (
        "390114",  # Authentication token has expired
        "390111",  # Session no longer exists
        "08003",   # Connection does not exist
        "session no longer exists",
        "authentication token has expired",
        "connection is closed",
    )

    def __init__(self, settings_override: Optional[Any] = None):
        cfg = settings_override or settings
        self.account = cfg.SNOWFLAKE_ACCOUNT
        self.user = cfg.SNOWFLAKE_USER
        self.password = cfg.SNOWFLAKE_PASSWORD
        self.authenticator = cfg.SNOWFLAKE_AUTHENTICATOR
        self.role = cfg.SNOWFLAKE_ROLE
        self.warehouse = cfg.SNOWFLAKE_WAREHOUSE
        self.database = cfg.SNOWFLAKE_DATABASE
        self.schema = cfg.SNOWFLAKE_SCHEMA
        self.timeout = cfg.SNOWFLAKE_CONNECTION_TIMEOUT
        self._lock = threading.RLock()
        self._conn: Optional[Any] = None
        self._last_error: Optional[str] = None

    def _build_connection_kwargs(self) -> Dict[str, Any]:
        """Build Snowflake connector keyword arguments from active configuration."""
        conn_kwargs: Dict[str, Any] = {
            "account": self.account,
            "user": self.user,
            "warehouse": self.warehouse,
            "database": self.database,
            "schema": self.schema,
            "login_timeout": self.timeout,
        }
        if self.role:
            conn_kwargs["role"] = self.role

        if self.password:
            conn_kwargs["password"] = self.password
        elif self.authenticator:
            conn_kwargs["authenticator"] = self.authenticator
            if self.authenticator.strip().upper() == "OAUTH_AUTHORIZATION_CODE":
                conn_kwargs["client_store_temporary_credential"] = False

        return conn_kwargs

    def _get_connection(self):
        """Establish a new server-side read-only Snowflake connection."""
        if not (self.account and self.user):
            raise DatabaseConnectionError(
                "Snowflake credentials not configured in environment variables (SNOWFLAKE_ACCOUNT, SNOWFLAKE_USER)."
            )
        try:
            # Ensure venv packages are available if running under a hybrid python environment
            import sys
            venv_site = Path(sys.prefix) / "Lib" / "site-packages"
            if venv_site.exists() and str(venv_site) not in sys.path:
                sys.path.insert(0, str(venv_site))

            import snowflake.connector

            conn_kwargs = self._build_connection_kwargs()
            return snowflake.connector.connect(**conn_kwargs)
        except Exception as e:
            raise DatabaseConnectionError(f"Failed to connect to Snowflake data warehouse: {e}") from e

    @staticmethod
    def _is_connection_usable(conn: Any) -> bool:
        """Verify an existing Snowflake connection is open and its session heartbeat is valid."""
        if conn is None:
            return False
        try:
            is_closed = getattr(conn, "is_closed", None)
            if callable(is_closed) and is_closed() is True:
                return False
            is_valid = getattr(conn, "is_valid", None)
            if callable(is_valid) and is_valid() is False:
                return False
        except Exception:
            return False
        return True

    def _should_reconnect_after_error(self, conn: Any, exc: Exception) -> bool:
        """Return True only when an existing cached connection failed due to closed/expired session."""
        if not self._is_connection_usable(conn):
            return True
        msg = str(exc).lower()
        return any(token in msg for token in self._SESSION_EXPIRED_TOKENS)

    def _ensure_connection(self) -> Any:
        """Return an open, validated Snowflake connection, authenticating at most once under lock."""
        with self._lock:
            if self._conn is not None and not self._is_connection_usable(self._conn):
                self.close()

            if self._conn is None:
                try:
                    self._conn = self._get_connection()
                    self._last_error = None
                except Exception as exc:
                    self._last_error = str(exc)
                    raise

            return self._conn

    def _execute_query(
        self,
        sql: str,
        params: Optional[tuple] = None,
        fetch: str = "all",
    ) -> Any:
        """Execute a parameterized read-only query under the connection lock."""
        with self._lock:
            had_existing_conn = self._conn is not None
            conn = self._ensure_connection()
            try:
                with conn.cursor() as cur:
                    if params:
                        cur.execute(sql, params)
                    else:
                        cur.execute(sql)
                    self._last_error = None
                    return cur.fetchone() if fetch == "one" else cur.fetchall()
            except Exception as exc:
                if had_existing_conn and self._should_reconnect_after_error(conn, exc):
                    self.close()
                    conn = self._ensure_connection()
                    try:
                        with conn.cursor() as cur:
                            if params:
                                cur.execute(sql, params)
                            else:
                                cur.execute(sql)
                            self._last_error = None
                            return cur.fetchone() if fetch == "one" else cur.fetchall()
                    except Exception as retry_exc:
                        self._last_error = str(retry_exc)
                        is_closed = getattr(conn, "is_closed", None)
                        if callable(is_closed) and is_closed() is True:
                            self.close()
                        raise retry_exc

                self._last_error = str(exc)
                is_closed = getattr(conn, "is_closed", None)
                if callable(is_closed) and is_closed() is True:
                    self.close()
                raise

    def close(self) -> None:
        """Safely close any cached Snowflake connection."""
        with self._lock:
            conn = self._conn
            self._conn = None
        if conn is not None:
            try:
                conn.close()
            except Exception:
                pass

    def get_connection_status(self) -> Dict[str, Any]:
        """Report current Snowflake connection status without initiating interactive login."""
        if not (self.account and self.user):
            return {
                "connection_status": "unavailable",
                "snowflake_connected": False,
                "detail": "Snowflake credentials not configured in environment variables (SNOWFLAKE_ACCOUNT, SNOWFLAKE_USER).",
            }
        with self._lock:
            if self._conn is not None and self._is_connection_usable(self._conn):
                return {
                    "connection_status": "connected",
                    "snowflake_connected": True,
                    "detail": None,
                }
            if self._last_error:
                return {
                    "connection_status": "unavailable",
                    "snowflake_connected": False,
                    "detail": self._last_error,
                }
            return {
                "connection_status": "configured",
                "snowflake_connected": False,
                "detail": "Snowflake configured; awaiting OAuth connection establishment.",
            }

    def get_stores(self) -> List[StoreLocationSchema]:
        """Fetch candidate store locations from Snowflake STG_STORE_CATCHMENT_MEMBERSHIPS."""
        sql = """
        SELECT DISTINCT
            store_id,
            store_name
        FROM stg_store_catchment_memberships
        ORDER BY store_id
        """
        store_coords = {
            "STORE_A": (77.6320, 12.9760),
            "STORE_B": (77.6400, 12.9780),
            "STORE_C": (77.6480, 12.9810),
            "STORE_D": (77.6380, 12.9860),
        }

        try:
            rows = self._execute_query(sql, fetch="all")
            if not rows:
                raise TableNotFoundError("No store records found in stg_store_catchment_memberships.")
            stores = []
            for r in rows:
                s_id = str(r[0])
                s_name = str(r[1])
                lon, lat = store_coords.get(s_id, (77.6320, 12.9760))
                stores.append(
                    StoreLocationSchema(
                        store_id=s_id,
                        store_name=s_name,
                        longitude=lon,
                        latitude=lat,
                        catchment_radius_m=500.0,
                        location_type="hypothetical_candidate",
                        data_provenance="geopulse_synthetic_v1",
                        color=STORE_COLORS.get(s_id, "#3b82f6"),
                    )
                )
            return stores
        except Exception as e:
            if isinstance(e, DataAccessError):
                raise
            raise DatabaseConnectionError(f"Failed executing get_stores on Snowflake: {e}") from e

    def get_cannibalization_kpis(self) -> CannibalizationKPISchema:
        """Fetch network-wide cannibalization KPIs from FCT_NETWORK_CANNIBALIZATION_SUMMARY."""
        sql = """
        SELECT
            study_area_id,
            total_monitored_stores,
            total_membership_pings,
            distinct_devices_observed_in_any_store,
            distinct_devices_visiting_single_store,
            distinct_devices_visiting_2_or_more_stores,
            multi_store_device_percentage,
            single_store_device_percentage,
            observation_window_start_ist,
            observation_window_end_ist,
            observation_timezone,
            data_provenance,
            analytical_caveat
        FROM fct_network_cannibalization_summary
        LIMIT 1
        """
        try:
            row = self._execute_query(sql, fetch="one")
            if not row:
                raise TableNotFoundError("fct_network_cannibalization_summary returned 0 rows.")
            return CannibalizationKPISchema(
                study_area_id=str(row[0]),
                total_monitored_stores=int(row[1]),
                total_membership_pings=int(row[2]),
                distinct_devices_observed_in_any_store=int(row[3]),
                distinct_devices_visiting_single_store=int(row[4]),
                distinct_devices_visiting_2_or_more_stores=int(row[5]),
                multi_store_device_percentage=float(row[6]) if row[6] is not None else None,
                single_store_device_percentage=float(row[7]) if row[7] is not None else None,
                observation_window_start_ist=str(row[8]) if row[8] is not None else None,
                observation_window_end_ist=str(row[9]) if row[9] is not None else None,
                observation_timezone=str(row[10]),
                data_provenance=str(row[11]),
                analytical_caveat=str(row[12]),
            )
        except Exception as e:
            if isinstance(e, DataAccessError):
                raise
            raise DatabaseConnectionError(f"Failed executing get_cannibalization_kpis on Snowflake: {e}") from e

    def get_store_cannibalization(self, store_id: Optional[str] = None) -> List[StoreCannibalizationSchema]:
        """Fetch store-level cannibalization metrics from FCT_STORE_CANNIBALIZATION_ANALYSIS."""
        sql = """
        SELECT
            store_id,
            store_name,
            total_pings,
            distinct_devices_store,
            exclusive_devices_store,
            multi_store_devices_store,
            store_multi_visit_percentage,
            distinct_devices_observed_in_any_store,
            distinct_devices_visiting_2_or_more_stores,
            network_multi_store_device_percentage,
            observation_window_start_ist,
            observation_window_end_ist,
            observation_timezone,
            data_provenance,
            analytical_caveat
        FROM fct_store_cannibalization_analysis
        """
        params = []
        if store_id:
            sql += " WHERE store_id = %s"
            params.append(store_id)
        sql += " ORDER BY store_id"

        try:
            rows = self._execute_query(sql, tuple(params) if params else None, fetch="all")
            res = []
            for r in rows:
                res.append(
                    StoreCannibalizationSchema(
                        store_id=str(r[0]),
                        store_name=str(r[1]),
                        total_pings=int(r[2]),
                        distinct_devices_store=int(r[3]),
                        exclusive_devices_store=int(r[4]),
                        multi_store_devices_store=int(r[5]),
                        store_multi_visit_percentage=float(r[6]) if r[6] is not None else None,
                        distinct_devices_observed_in_any_store=int(r[7]),
                        distinct_devices_visiting_2_or_more_stores=int(r[8]),
                        network_multi_store_device_percentage=float(r[9]) if r[9] is not None else None,
                        observation_window_start_ist=str(r[10]) if r[10] is not None else None,
                        observation_window_end_ist=str(r[11]) if r[11] is not None else None,
                        observation_timezone=str(r[12]),
                        data_provenance=str(r[13]),
                        analytical_caveat=str(r[14]),
                    )
                )
            return res
        except Exception as e:
            if isinstance(e, DataAccessError):
                raise
            raise DatabaseConnectionError(f"Failed executing get_store_cannibalization on Snowflake: {e}") from e

    def get_pairwise_overlap(self, store_id: Optional[str] = None) -> List[PairwiseOverlapSchema]:
        """Fetch pairwise catchment overlap metrics from FCT_STORE_PAIRWISE_OVERLAP."""
        sql = """
        SELECT
            store_id_a,
            store_name_a,
            store_id_b,
            store_name_b,
            lens_intersection_area_m2,
            union_polygon_area_m2,
            geometric_overlap_ratio,
            unique_devices_store_a,
            unique_devices_store_b,
            shared_unique_devices,
            union_unique_devices,
            device_jaccard_index,
            overlap_coefficient,
            total_shared_lens_pings,
            mean_hourly_shared_devices,
            peak_hourly_shared_devices,
            pctr_15m_a_to_b,
            pctr_30m_a_to_b,
            pctr_60m_a_to_b,
            pctr_15m_b_to_a,
            pctr_30m_b_to_a,
            pctr_60m_b_to_a
        FROM fct_store_pairwise_overlap
        """
        params = []
        if store_id:
            sql += " WHERE store_id_a = %s OR store_id_b = %s"
            params.extend([store_id, store_id])
        sql += " ORDER BY store_id_a, store_id_b"

        try:
            rows = self._execute_query(sql, tuple(params) if params else None, fetch="all")
            res = []
            for r in rows:
                res.append(
                    PairwiseOverlapSchema(
                        store_id_a=str(r[0]),
                        store_name_a=str(r[1]),
                        store_id_b=str(r[2]),
                        store_name_b=str(r[3]),
                        lens_intersection_area_m2=float(r[4]) if r[4] is not None else 0.0,
                        union_polygon_area_m2=float(r[5]) if r[5] is not None else 0.0,
                        geometric_overlap_ratio=float(r[6]) if r[6] is not None else None,
                        unique_devices_store_a=int(r[7]),
                        unique_devices_store_b=int(r[8]),
                        shared_unique_devices=int(r[9]),
                        union_unique_devices=int(r[10]),
                        device_jaccard_index=float(r[11]) if r[11] is not None else None,
                        overlap_coefficient=float(r[12]) if r[12] is not None else None,
                        total_shared_lens_pings=int(r[13]),
                        mean_hourly_shared_devices=float(r[14]) if r[14] is not None else None,
                        peak_hourly_shared_devices=int(r[15]),
                        pctr_15m_a_to_b=float(r[16]) if r[16] is not None else None,
                        pctr_30m_a_to_b=float(r[17]) if r[17] is not None else None,
                        pctr_60m_a_to_b=float(r[18]) if r[18] is not None else None,
                        pctr_15m_b_to_a=float(r[19]) if r[19] is not None else None,
                        pctr_30m_b_to_a=float(r[20]) if r[20] is not None else None,
                        pctr_60m_b_to_a=float(r[21]) if r[21] is not None else None,
                    )
                )
            return res
        except Exception as e:
            if isinstance(e, DataAccessError):
                raise
            raise DatabaseConnectionError(f"Failed executing get_pairwise_overlap on Snowflake: {e}") from e

    def get_cross_catchment_transitions(
        self,
        origin_store_id: Optional[str] = None,
        destination_store_id: Optional[str] = None,
        max_duration_minutes: Optional[float] = None,
    ) -> List[CrossCatchmentTransitionSchema]:
        """Fetch directed transitions from FCT_STORE_CROSS_CATCHMENT_TRANSITIONS."""
        sql = """
        SELECT
            origin_store_id,
            destination_store_id,
            origin_store_name,
            destination_store_name,
            total_origin_devices,
            total_transition_events,
            unique_transitioning_devices_15m,
            unique_transitioning_devices_30m,
            unique_transitioning_devices_60m,
            pctr_15m,
            pctr_30m,
            pctr_60m,
            median_transit_minutes,
            mean_transit_speed_mps
        FROM fct_store_cross_catchment_transitions
        """
        clauses = []
        params = []
        if origin_store_id:
            clauses.append("origin_store_id = %s")
            params.append(origin_store_id)
        if destination_store_id:
            clauses.append("destination_store_id = %s")
            params.append(destination_store_id)
        if max_duration_minutes is not None:
            clauses.append("median_transit_minutes <= %s")
            params.append(max_duration_minutes)

        if clauses:
            sql += " WHERE " + " AND ".join(clauses)
        sql += " ORDER BY origin_store_id, destination_store_id"

        try:
            rows = self._execute_query(sql, tuple(params) if params else None, fetch="all")
            res = []
            for r in rows:
                res.append(
                    CrossCatchmentTransitionSchema(
                        origin_store_id=str(r[0]),
                        destination_store_id=str(r[1]),
                        origin_store_name=str(r[2]),
                        destination_store_name=str(r[3]),
                        total_origin_devices=int(r[4]),
                        total_transitions=int(r[5]),
                        unique_transitioning_devices_15m=int(r[6]),
                        unique_transitioning_devices_30m=int(r[7]),
                        unique_transitioning_devices_60m=int(r[8]),
                        pctr_15m=float(r[9]) if r[9] is not None else None,
                        pctr_30m=float(r[10]) if r[10] is not None else None,
                        pctr_60m=float(r[11]) if r[11] is not None else None,
                        median_transit_minutes=float(r[12]) if r[12] is not None else None,
                        mean_transit_speed_mps=float(r[13]) if r[13] is not None else None,
                    )
                )
            return res
        except Exception as e:
            if isinstance(e, DataAccessError):
                raise
            raise DatabaseConnectionError(f"Failed executing get_cross_catchment_transitions on Snowflake: {e}") from e

    def get_hourly_activity(
        self,
        store_id: Optional[str] = None,
        calendar_date: Optional[str] = None,
        time_of_day: Optional[str] = None,
    ) -> List[HourlyStoreActivitySchema]:
        """Fetch diurnal store footfall activity from FCT_HOURLY_STORE_ACTIVITY."""
        sql = """
        SELECT
            store_id,
            store_name,
            calendar_date,
            hour_of_day,
            distinct_device_count,
            ping_count
        FROM fct_hourly_store_activity
        """
        clauses = []
        params = []
        if store_id:
            clauses.append("store_id = %s")
            params.append(store_id)
        if calendar_date:
            clauses.append("calendar_date = %s")
            params.append(calendar_date)
        if time_of_day:
            clauses.append(
                "(CASE "
                "WHEN hour_of_day BETWEEN 6 AND 11 THEN 'morning' "
                "WHEN hour_of_day BETWEEN 12 AND 16 THEN 'afternoon' "
                "WHEN hour_of_day BETWEEN 17 AND 21 THEN 'evening' "
                "ELSE 'night' END) = %s"
            )
            params.append(time_of_day)

        if clauses:
            sql += " WHERE " + " AND ".join(clauses)
        sql += " ORDER BY store_id, calendar_date, hour_of_day"

        try:
            rows = self._execute_query(sql, tuple(params) if params else None, fetch="all")
            res = []
            for r in rows:
                hour = int(r[3])
                res.append(
                    HourlyStoreActivitySchema(
                        store_id=str(r[0]),
                        store_name=str(r[1]),
                        calendar_date=str(r[2]),
                        hour_of_day=hour,
                        time_of_day=_derive_time_of_day(hour),
                        distinct_device_count=int(r[4]),
                        ping_count=int(r[5]),
                    )
                )
            return res
        except Exception as e:
            if isinstance(e, DataAccessError):
                raise
            raise DatabaseConnectionError(f"Failed executing get_hourly_activity on Snowflake: {e}") from e

    def get_kepler_datasets(self, store_id: Optional[str] = None) -> Dict[str, Any]:
        """Generate Kepler.gl GeoJSON layers by joining live Snowflake metrics to authentic geometries."""
        filter_store_id = store_id if isinstance(store_id, str) and store_id else None
        all_stores = self.get_stores()
        transitions = self.get_cross_catchment_transitions(origin_store_id=filter_store_id)
        overlaps = self.get_pairwise_overlap(store_id=filter_store_id)
        hourly_activity = self.get_hourly_activity(store_id=filter_store_id)
        return self._build_kepler_datasets_payload(
            all_stores=all_stores,
            transitions=transitions,
            overlaps=overlaps,
            hourly_activity=hourly_activity,
            store_id=filter_store_id,
            store_feature_prefix="store",
            catchment_feature_prefix="catchment",
        )

    def get_h3_hourly_activity(
        self,
        h3_resolution: Optional[int] = None,
        local_date: Optional[str] = None,
        hour_of_day: Optional[int] = None,
        observed_only: bool = False,
    ) -> H3HourlyResponse:
        raise TableNotFoundError(
            "Week 4 H3 hourly activity tables are not deployed in Snowflake yet; "
            "no automated H3-to-Snowflake ingestion is configured."
        )


_dal_registry_lock = threading.Lock()
_snowflake_dal_instance: Optional[SnowflakeDataAccessLayer] = None
_snowflake_dal_config_sig: Optional[tuple] = None
_mock_dal_instance: Optional[MockDataAccessLayer] = None
_mock_dal_data_dir: Optional[str] = None


def _current_snowflake_config_signature() -> tuple:
    return (
        settings.SNOWFLAKE_ACCOUNT,
        settings.SNOWFLAKE_USER,
        settings.SNOWFLAKE_PASSWORD,
        settings.SNOWFLAKE_AUTHENTICATOR,
        settings.SNOWFLAKE_ROLE,
        settings.SNOWFLAKE_WAREHOUSE,
        settings.SNOWFLAKE_DATABASE,
        settings.SNOWFLAKE_SCHEMA,
        settings.SNOWFLAKE_CONNECTION_TIMEOUT,
    )


def get_data_access_layer() -> DataAccessLayer:
    """Dependency injector returning a shared Snowflake DAL in live mode or cached Mock DAL offline."""
    global _snowflake_dal_instance, _snowflake_dal_config_sig, _mock_dal_instance, _mock_dal_data_dir
    if settings.DATA_SOURCE_MODE == "snowflake":
        sig = _current_snowflake_config_signature()
        with _dal_registry_lock:
            if _snowflake_dal_instance is None or _snowflake_dal_config_sig != sig:
                if _snowflake_dal_instance is not None:
                    _snowflake_dal_instance.close()
                _snowflake_dal_instance = SnowflakeDataAccessLayer()
                _snowflake_dal_config_sig = sig
            return _snowflake_dal_instance

    with _dal_registry_lock:
        if _mock_dal_instance is None or _mock_dal_data_dir != settings.DATA_DIR:
            _mock_dal_instance = MockDataAccessLayer()
            _mock_dal_data_dir = settings.DATA_DIR
        return _mock_dal_instance


def close_data_access_connections() -> None:
    """Safely close shared data-access instances and caches during application shutdown."""
    global _snowflake_dal_instance, _snowflake_dal_config_sig, _mock_dal_instance, _mock_dal_data_dir
    with _dal_registry_lock:
        if _snowflake_dal_instance is not None:
            _snowflake_dal_instance.close()
            _snowflake_dal_instance = None
            _snowflake_dal_config_sig = None
        if _mock_dal_instance is not None:
            _mock_dal_instance.close()
            _mock_dal_instance = None
            _mock_dal_data_dir = None
