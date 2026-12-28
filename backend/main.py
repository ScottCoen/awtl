import os
import json
from fastapi.responses import FileResponse, RedirectResponse
from fastapi import Request
from fastapi.middleware.gzip import GZipMiddleware
from urllib.parse import quote
from fastapi import FastAPI, HTTPException
from fastapi.staticfiles import StaticFiles
from sqlalchemy import create_engine, URL, text
from sqlalchemy.exc import SQLAlchemyError

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
app.add_middleware(GZipMiddleware,minimum_size=2000,compresslevel=4)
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

import shared
shared.install(db)
app.include_router(shared.router)
import office
app.include_router(office.router)
import insights
app.include_router(insights.router)

def page(request:Request):
    if request.url.path not in ('/login','/register','/recover'):
        with db.connect() as c:
            if not shared.actor(c,request):
                target=request.url.path+('?' + request.url.query if request.url.query else '')
                return RedirectResponse('/login?next='+quote(target,safe=''),303,headers={'Cache-Control':'no-store'})
    return FileResponse("static/index.html",headers={'Cache-Control':'no-store'})

with open("pages.json", encoding="utf-8") as routes:
    for path in json.load(routes).values():
        app.add_api_route(path, page, methods=["GET"])

app.mount("/", StaticFiles(directory="static", html=True))



