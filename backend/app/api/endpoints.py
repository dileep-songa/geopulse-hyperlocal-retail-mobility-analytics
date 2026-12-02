"""API route handlers for GeoPulse Hyper-Local Mobility Analytics."""

from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status

from backend.app.data_access import DataAccessError, DataAccessLayer, get_data_access_layer
from backend.app.schemas import (
    CannibalizationKPISchema,
    CrossCatchmentTransitionSchema,
    HourlyStoreActivitySchema,
    PairwiseOverlapSchema,
    StoreCannibalizationSchema,
    StoreLocationSchema,
)

router = APIRouter(prefix="/api", tags=["Mobility Analytics"])


@router.get("/stores", response_model=List[StoreLocationSchema], summary="Get monitored store locations")
def get_stores(dal: DataAccessLayer = Depends(get_data_access_layer)):
    """Retrieve candidate store locations, coordinates, and 500m catchment geometries."""
    try:
        return dal.get_stores()
    except DataAccessError as e:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(e))


@router.get("/kpis/cannibalization", response_model=CannibalizationKPISchema, summary="Get network cannibalization KPIs")
def get_cannibalization_kpis(dal: DataAccessLayer = Depends(get_data_access_layer)):
    """Retrieve overall study-area customer mobility & cannibalization KPIs.

    Includes multi-store device percentage (38.29%), unique devices across any store (350),
    and unique multi-store devices visiting >= 2 catchments (134).
    """
    try:
        return dal.get_cannibalization_kpis()
    except DataAccessError as e:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(e))


@router.get(
    "/analytics/store-cannibalization",
    response_model=List[StoreCannibalizationSchema],
    summary="Get store-level cannibalization and exclusivity metrics",
)
def get_store_cannibalization(
    store_id: Optional[str] = Query(None, description="Filter by candidate store (e.g. STORE_A, STORE_B)"),
    dal: DataAccessLayer = Depends(get_data_access_layer),
):
    """Retrieve store-level breakdown of unique devices, exclusive visitors, and multi-catchment overlap."""
    try:
        return dal.get_store_cannibalization(store_id=store_id)
    except DataAccessError as e:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(e))


@router.get(
    "/analytics/pairwise-overlap",
    response_model=List[PairwiseOverlapSchema],
    summary="Get pairwise store catchment overlap metrics",
)
def get_pairwise_overlap(
    store_id: Optional[str] = Query(None, description="Filter pairs containing specific store"),
    dal: DataAccessLayer = Depends(get_data_access_layer),
):
    """Retrieve symmetric pairwise competition metrics: GOR, DJI, DOC, PCTR, and shared lens counts."""
    try:
        return dal.get_pairwise_overlap(store_id=store_id)
    except DataAccessError as e:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(e))


@router.get(
    "/analytics/cross-catchment-transitions",
    response_model=List[CrossCatchmentTransitionSchema],
    summary="Get directional customer transit statistics",
)
def get_cross_catchment_transitions(
    origin_store_id: Optional[str] = Query(None, description="Origin store filter"),
    destination_store_id: Optional[str] = Query(None, description="Destination store filter"),
    max_duration_minutes: Optional[float] = Query(None, description="Max median transit duration in minutes"),
    dal: DataAccessLayer = Depends(get_data_access_layer),
):
    """Retrieve directional customer mobility transitions across candidate store catchments."""
    try:
        return dal.get_cross_catchment_transitions(
            origin_store_id=origin_store_id,
            destination_store_id=destination_store_id,
            max_duration_minutes=max_duration_minutes,
        )
    except DataAccessError as e:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(e))


@router.get(
    "/analytics/hourly-activity",
    response_model=List[HourlyStoreActivitySchema],
    summary="Get diurnal store footfall activity",
)
def get_hourly_activity(
    store_id: Optional[str] = Query(None, description="Filter by store ID"),
    calendar_date: Optional[str] = Query(None, description="Filter by date (YYYY-MM-DD)"),
    time_of_day: Optional[str] = Query(None, description="Filter by daypart (morning, afternoon, evening, night)"),
    dal: DataAccessLayer = Depends(get_data_access_layer),
):
    """Retrieve diurnal store activity aggregated by store, date, and hour."""
    try:
        return dal.get_hourly_activity(
            store_id=store_id,
            calendar_date=calendar_date,
            time_of_day=time_of_day,
        )
    except DataAccessError as e:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(e))


@router.get("/kepler/datasets", summary="Get Kepler.gl formatted map layers")
def get_kepler_datasets(
    store_id: Optional[str] = Query(None, description="Optional store filter for map layers"),
    dal: DataAccessLayer = Depends(get_data_access_layer),
) -> Dict[str, Any]:
    """Retrieve pre-packaged GeoJSON layers specifically formatted for Kepler.gl visual mapping:
    - Candidate store coordinates
    - 500-metre 32-gon catchment polygons
    - Directed transition movement vectors (arcs)
    """
    try:
        return dal.get_kepler_datasets(store_id=store_id)
    except DataAccessError as e:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(e))


@router.get("/kepler/config", summary="Get Kepler.gl map viewport and layer configuration")
def get_kepler_config() -> Dict[str, Any]:
    """Returns production Kepler.gl map configuration including Bangalore study area coordinates, zoom, and layer styles."""
    return {
        "version": "v1",
        "config": {
            "visState": {
                "filters": [],
                "layers": [
                    {
                        "id": "catchment_buffers",
                        "type": "geojson",
                        "config": {
                            "dataId": "catchments",
                            "label": "500m Store Catchment Buffers (32-gon)",
                            "color": [37, 99, 235],
                            "highlightColor": [252, 211, 77, 255],
                            "columns": {"geojson": "geometry"},
                            "isVisible": True,
                            "visConfig": {
                                "opacity": 0.35,
                                "strokeOpacity": 0.85,
                                "thickness": 2,
                                "strokeColor": [30, 64, 175],
                                "filled": True,
                                "stroked": True,
                            },
                        },
                    },
                    {
                        "id": "store_locations",
                        "type": "point",
                        "config": {
                            "dataId": "stores",
                            "label": "Candidate Store Locations",
                            "color": [220, 38, 38],
                            "columns": {"lat": "latitude", "lng": "longitude"},
                            "isVisible": True,
                            "visConfig": {"radius": 12, "fixedRadius": False, "opacity": 0.9},
                        },
                    },
                    {
                        "id": "transition_vectors",
                        "type": "geojson",
                        "config": {
                            "dataId": "transitions",
                            "label": "Inter-Catchment Mobility Transitions",
                            "color": [245, 158, 11],
                            "columns": {"geojson": "geometry"},
                            "isVisible": True,
                            "visConfig": {"opacity": 0.7, "thickness": 3},
                        },
                    },
                ],
            },
            "mapState": {
                "bearing": 0,
                "dragRotate": False,
                "latitude": 12.980,
                "longitude": 77.640,
                "pitch": 0,
                "zoom": 13.8,
                "isSplit": False,
            },
            "mapStyle": {
                "styleType": "dark",
                "topLayerGroups": {},
                "visibleLayerGroups": {"label": True, "places": True, "road": True, "water": True},
            },
        },
    }
