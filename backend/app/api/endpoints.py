"""API route handlers for GeoPulse Hyper-Local Mobility Analytics."""

from typing import Annotated, Any, Dict, List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status

from backend.app.data_access import (
    DataAccessError,
    DataAccessLayer,
    TableNotFoundError,
    get_data_access_layer,
)
from backend.app.schemas import (
    CannibalizationKPISchema,
    CrossCatchmentTransitionSchema,
    H3HourlyResponse,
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
    """Retrieve overall study-area synthetic device catchment overlap KPIs.

    Includes multi-store device percentage (38.29%), distinct catchment-reached devices (350),
    and distinct multi-store devices active in >= 2 catchments (134).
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
    """Retrieve store-level breakdown of unique devices, exclusive devices, and multi-catchment overlap."""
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
    summary="Get directional cross-catchment transition statistics",
)
def get_cross_catchment_transitions(
    origin_store_id: Optional[str] = Query(None, description="Origin store filter"),
    destination_store_id: Optional[str] = Query(None, description="Destination store filter"),
    max_duration_minutes: Optional[float] = Query(None, description="Max median transit duration in minutes"),
    dal: DataAccessLayer = Depends(get_data_access_layer),
):
    """Retrieve directional synthetic device transitions across candidate store catchments."""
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
    summary="Get diurnal store catchment ping activity",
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


@router.get(
    "/analytics/h3-hourly",
    response_model=H3HourlyResponse,
    summary="Get Week 4 H3 spatial-temporal hourly activity",
)
def get_h3_hourly_activity(
    h3_resolution: Annotated[
        Optional[int], Query(description="Optional H3 resolution filter (9 or 10)")
    ] = None,
    local_date: Annotated[
        Optional[str], Query(description="Optional IST local date filter (YYYY-MM-DD)")
    ] = None,
    hour_of_day: Annotated[
        Optional[int], Query(ge=0, le=23, description="Optional IST hour filter (0-23)")
    ] = None,
    observed_only: Annotated[
        bool, Query(description="Return only observed hours (total_pings > 0)")
    ] = False,
    dal: DataAccessLayer = Depends(get_data_access_layer),
):
    """Retrieve Week 4 Uber H3 hourly activity aggregates at resolutions 9 and 10."""
    if h3_resolution is not None and h3_resolution not in (9, 10):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="h3_resolution must be 9 or 10.",
        )
    try:
        return dal.get_h3_hourly_activity(
            h3_resolution=h3_resolution,
            local_date=local_date,
            hour_of_day=hour_of_day,
            observed_only=observed_only,
        )
    except TableNotFoundError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e))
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
