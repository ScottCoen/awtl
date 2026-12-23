import os
from fastapi import FastAPI, HTTPException
from fastapi.staticfiles import StaticFiles
from sqlalchemy import create_engine, URL, text
from sqlalchemy.exc import SQLAlchemyError

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
db = create_engine(URL.create("postgresql+psycopg", username="league",
    password=os.environ["POSTGRESQL_PASSWORD"], host=os.getenv("DB_HOST", "postgres"),
    database="league"), pool_pre_ping=True, connect_args={"connect_timeout": 3})

@app.get("/health/live")
def live():
    return {"status": "ok"}

@app.get("/health/ready")
def ready():
    try:
        with db.connect() as conn:
            conn.execute(text("SELECT 1"))
    except SQLAlchemyError:
        raise HTTPException(503, "Database unavailable")
    return {"status": "ready"}

app.mount("/", StaticFiles(directory="static", html=True))
