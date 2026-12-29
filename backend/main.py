
import os
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import inspect

from backend.database.db import engine, Base
from backend.database import models
from backend.routers.auth import router as auth_router
from backend.routers.rbac import router as rbac_router
from backend.routers.admin import router as admin_router
from backend.routers.documents import router as documents_router
from backend.routers.chat import router as chat_router

# Initialize database when application starts
@asynccontextmanager
async def lifespan(app: FastAPI):

    print("Initializing CampusAI database...")

    Base.metadata.create_all(bind=engine)

    print("CampusAI database initialized successfully!")

    yield


app = FastAPI(
    title="CampusAI API",
    description="RAG-Based Smart Campus Assistant",
    version="1.0.0",
    lifespan=lifespan
)
app.include_router(auth_router)
app.include_router(rbac_router)
app.include_router(admin_router)
app.include_router(documents_router)
app.include_router(chat_router)

# Frontend connection
allowed_origins = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
]
extra_origin = os.getenv("FRONTEND_ORIGIN", "").strip()
if extra_origin and extra_origin not in allowed_origins:
    allowed_origins.append(extra_origin)

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/")
def home():

    return {
        "project": "CampusAI",
        "message": "Welcome to CampusAI Backend",
        "status": "Running"
    }


@app.get("/health")
def health_check():

    return {
        "status": "healthy",
        "service": "CampusAI API"
    }


@app.get("/health/db")
def database_health():

    inspector = inspect(engine)

    tables = inspector.get_table_names()

    return {
        "database": "SQLite",
        "status": "connected",
        "tables": tables
    }
