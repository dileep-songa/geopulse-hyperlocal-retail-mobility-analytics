"""GeoPulse Hyper-Local Retail Mobility Analytics — FastAPI Application Entry Point."""

from contextlib import asynccontextmanager
from datetime import datetime, timezone
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from backend.app.api.endpoints import router as api_router
from backend.app.config import settings
from backend.app.data_access import close_data_access_connections, get_data_access_layer
from backend.app.schemas import HealthResponse


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Manage startup and graceful connection teardown on application shutdown."""
    try:
        yield
    finally:
        close_data_access_connections()


app = FastAPI(
    title=settings.API_TITLE,
    version=settings.API_VERSION,
    description=settings.API_DESCRIPTION,
    docs_url="/docs",
    redoc_url="/redoc",
    openapi_url="/openapi.json",
    lifespan=lifespan,
)

# Enable CORS for React frontend integration
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Mount endpoints
app.include_router(api_router)


@app.get("/api/health", response_model=HealthResponse, tags=["Health"])
def health_check():
    """Verify service availability and honest data source connection status."""
    dal = get_data_access_layer()
    status_info = dal.get_connection_status()
    conn_status = status_info["connection_status"]
    overall_status = "degraded" if conn_status == "unavailable" else "healthy"
    return HealthResponse(
        status=overall_status,
        service="geopulse-mobility-api",
        version=settings.API_VERSION,
        data_source_mode=settings.DATA_SOURCE_MODE,
        connection_status=conn_status,
        snowflake_connected=status_info["snowflake_connected"],
        detail=status_info["detail"],
        timestamp=datetime.now(timezone.utc),
    )


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("backend.app.main:app", host="0.0.0.0", port=8000, reload=True)
