import datetime
import logging
import os
import sys

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware

from api import public_dates
from api.version import __version__
from api.apiv3 import router as apiv3_router
from api.apiv5 import router as apiv5_router

no_cache = bool(os.environ.get('MISSAL_NO_CACHE'))

logging.basicConfig(
    stream=sys.stdout,
    level=logging.INFO,
    format='[%(asctime)s ] %(levelname)s in %(module)s: %(message)s'
)


app = FastAPI(
    title="Missale Meum API", version=__version__,
    description=(
        "**Compatibility change for v5 clients.** " + public_dates.WINDOW_DESCRIPTION +
        " In 2026, `/en/api/v5/proper/2018-01-01` succeeds and `/en/api/v5/calendar/2030` "
        "returns 400 with a string `detail`. Observance IDs and iCalendar feeds are unaffected."
    ),
)


app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "https://latinmasshelper.com"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"]
)


@app.middleware("http")
async def add_cache_header(request: Request, call_next):
    now = public_dates.utc_now()
    response = await call_next(request)
    if response.status_code >= 400:
        response.headers.setdefault("Cache-Control", "no-store")
    elif not no_cache:
        # The current-year calendar changes at midnight UTC on January 1.
        rollover = datetime.datetime(now.year + 1, 1, 1, tzinfo=datetime.UTC)
        ttl = max(0, min(604800, int((rollover - public_dates.utc_now()).total_seconds())))
        response.headers.setdefault("Cache-Control", f"public, max-age={ttl}")
    return response


app.include_router(apiv3_router)
app.include_router(apiv5_router)


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=8000)
