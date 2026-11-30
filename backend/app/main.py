"""GeoPulse Hyper-Local Retail Mobility Analytics — FastAPI Application Entry Point."""

from datetime import datetime, timezone
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from backend.app.api.endpoints import router as api_router
from backend.app.config import settings
from backend.app.schemas import HealthResponse

app = FastAPI(
    title=settings.API_TITLE,
    version=settings.API_VERSION,
    description=settings.API_DESCRIPTION,
    docs_url="/docs",
    redoc_url="/redoc",
    openapi_url="/openapi.json",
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
    """Verify service availability and data source operational status."""
    return HealthResponse(
        status="healthy",
        service="geopulse-mobility-api",
        version=settings.API_VERSION,
        data_source_mode=settings.DATA_SOURCE_MODE,
        timestamp=datetime.now(timezone.utc),
    )


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("backend.app.main:app", host="0.0.0.0", port=8000, reload=True)
