import os
import traceback
from contextlib import asynccontextmanager
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse, FileResponse
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.cors import CORSMiddleware
from openai import APIError
from starlette.concurrency import run_in_threadpool
from services.pgvector_service import initialize_database, close_database, VectorStoreUnavailable
from services.api_error_service import api_error_status, describe_api_error
from api.document import router as document_router
from api.query import router as query_router
from api.settings import router as settings_router

@asynccontextmanager
async def lifespan(app: FastAPI):
    await run_in_threadpool(initialize_database)
    try:
        yield
    finally:
        await run_in_threadpool(close_database)


app = FastAPI(title="项目知识库", version="1.0.0", lifespan=lifespan)


@app.exception_handler(VectorStoreUnavailable)
async def vector_store_exception_handler(request: Request, exc: VectorStoreUnavailable):
    return JSONResponse(status_code=503, content={"detail": str(exc)})


@app.exception_handler(APIError)
async def model_api_exception_handler(request: Request, exc: APIError):
    return JSONResponse(status_code=api_error_status(exc), content={"detail": describe_api_error(exc)})


@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    tb = traceback.format_exception(type(exc), exc, exc.__traceback__)
    return JSONResponse(status_code=500, content={"detail": str(exc), "traceback": "".join(tb)})

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(document_router)
app.include_router(query_router)
app.include_router(settings_router)


@app.get("/api/health")
async def health():
    return {"status": "ok"}


_static_dir = os.path.join(os.path.dirname(__file__), "static")
if os.path.isdir(_static_dir):
    app.mount("/assets", StaticFiles(directory=os.path.join(_static_dir, "assets")), name="assets")

    @app.get("/{full_path:path}")
    async def serve_spa(full_path: str):
        file_path = os.path.join(_static_dir, full_path)
        if full_path and os.path.isfile(file_path):
            return FileResponse(file_path)
        return FileResponse(os.path.join(_static_dir, "index.html"))
