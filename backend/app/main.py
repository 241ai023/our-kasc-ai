from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from app.core.config import settings
from app.routes import ai, auth, documents, subjects
from app.services.supabase_service import supabase

app = FastAPI(
    title=settings.APP_NAME,
    description="Backend API for OUR KASC AI - Smart Academic Learning Assistant",
    version="0.4.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.FRONTEND_URL],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Register route modules
app.include_router(auth.router)
app.include_router(subjects.router)
app.include_router(documents.router)
app.include_router(ai.router)


@app.get("/")
def read_root():
    return {
        "message": f"Welcome to {settings.APP_NAME} API",
        "status": "running",
    }


@app.get("/health")
def health_check():
    return {
        "status": "ok",
        "service": settings.APP_NAME,
    }


@app.get("/health/supabase")
def supabase_health_check():
    try:
        buckets = supabase.storage.list_buckets()
        return {
            "status": "connected",
            "message": "Backend successfully connected to Supabase.",
            "storage_buckets_count": len(buckets),
        }
    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"Failed to connect to Supabase: {str(e)}",
        )
