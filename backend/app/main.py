"""ScamShield backend: FastAPI app, CORS, routers and the static audio mount."""
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from . import config, db, errors
from .engine import model
from .routers import complaints, demo, feedback, health, metrics, payments


@asynccontextmanager
async def lifespan(_: FastAPI):
    db.init_db()
    config.AUDIO_DIR.mkdir(parents=True, exist_ok=True)
    model.warm_up()  # load the classifier now so the first payment check is fast
    yield


app = FastAPI(title="ScamShield API", version="1.0.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=config.CORS_ORIGINS,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)
errors.install(app)

PREFIX = "/api/v1"
for module in (payments, feedback, complaints, metrics, demo, health):
    app.include_router(module.router, prefix=PREFIX)

config.AUDIO_DIR.mkdir(parents=True, exist_ok=True)
app.mount("/static", StaticFiles(directory=config.STATIC_DIR), name="static")
