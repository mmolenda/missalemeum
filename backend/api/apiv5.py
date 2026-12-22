import calendar
import datetime
import hashlib
import json
import logging
import os
import re
import sys
from enum import Enum
from typing import Any

import yaml
from fastapi import APIRouter, Depends, HTTPException, Path, Query, Request, status
from fastapi.responses import PlainTextResponse, Response

from api.public_dates import DATE_ERRORS, WINDOW_DESCRIPTION, current_window
from api.version import __version__
from api import controller
from api.exceptions import InvalidInput, ProperNotFound, SectionNotFound, SupplementNotFound
from api.constants import TRANSLATION
from api.constants.common import LANGUAGES, ORDO_DIR, SUPPLEMENT_DIR
from api.kalendar.models import Calendar, Day
from api.utils import (
    add_proper_id_date_tag,
    format_propers,
    get_pregenerated_proper,
    get_supplement,
    supplement_index,
)
from api.examples import (
    CALENDAR_ITEMS_EXAMPLE,
    ICALENDAR_EXAMPLE,
    ORDO_EXAMPLE,
    PROPER_EXAMPLE,
    SUPPLEMENT_CONTENT_EXAMPLE,
    SUPPLEMENT_LIST_EXAMPLE,
    VOTIVE_LIST_EXAMPLE,
    get_json_response,
    get_text_response,
)
from pdf import PDFAwareRoute, PdfOptions, get_pdf_options
from api.schemas import CalendarItem, ContentItem, Info, Proper, SearchResult, VersionInfo


class LanguageCode(str, Enum):
    EN = "en"
    PL = "pl"


class SupplementCategory(str, Enum):
    SUPPLEMENT = "supplement"
    ORATIO = "oratio"
    CANTICUM = "canticum"

logging.basicConfig(
    stream=sys.stdout,
    level=logging.INFO,
    format='[%(asctime)s ] %(levelname)s in %(module)s: %(message)s')


router = APIRouter(route_class=PDFAwareRoute)


def validate_locale(
    lang: LanguageCode = Path(..., description="Language of the response."),
) -> str:
    value = lang.value
    if value not in LANGUAGES:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not found")
    return value


def _parse_propers(payload: list[dict[str, Any]]) -> list[Proper]:
    return [Proper.model_validate(item) for item in payload]


@router.get(
    '/{lang}/api/v5/proper/{date_or_id}',
    response_model=list[Proper],
    summary="Get Proper by date or observance ID",
    description=(
        "Get the Proper for an observance by ID or date. The ID can be a date in "
        "`YYYY-MM-DD` format (e.g., `2025-11-11`) or a votive ID from the `/votive` "
        "endpoint (e.g., `cordis-mariae`). IDs are unrestricted. " + WINDOW_DESCRIPTION
    ),
    responses={
        **get_json_response(PROPER_EXAMPLE), **DATE_ERRORS,
        404: {"description": "Unknown proper ID or invalid calendar date. JSON object with a string detail."},
    }
)
def v5_proper(
    date_or_id: str = Path(
        ...,
        description="Observance ID, votive slug or YYYY-MM-DD. " + WINDOW_DESCRIPTION,
        json_schema_extra={
            "example": "2025-11-11"
        },
    ),
    lang: str = Depends(validate_locale),
    _pdf_options: PdfOptions = Depends(get_pdf_options),
) -> list[Proper]:
    if not re.match(r"\d{4}(?:-|$)", date_or_id):
        proper_id = {i['ref']: i['id'] for i in TRANSLATION[lang].VOTIVE_MASSES}.get(date_or_id, date_or_id)
        try:
            pregenerated_proper = get_pregenerated_proper(lang, proper_id)
            if pregenerated_proper is not None:
                add_proper_id_date_tag(pregenerated_proper, lang, proper_id)
                return _parse_propers(pregenerated_proper)
            proper_vernacular, proper_latin = controller.get_proper_by_id(proper_id, lang)
            formatted_propers = format_propers([[proper_vernacular, proper_latin]])
            add_proper_id_date_tag(formatted_propers, lang, proper_id)
            return _parse_propers(formatted_propers)
        except InvalidInput as e:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e)) from e
        except ProperNotFound as e:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e)) from e
        except SectionNotFound as e:
            raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(e)) from e
    else:
        date_object = current_window().parse(date_or_id, "proper", invalid_status=404)
        day: Day = controller.get_day(date_object, lang)
        pregenerated_proper = get_pregenerated_proper(lang, day.get_celebration_id(), day.get_tempora_id())
        if pregenerated_proper:
            return _parse_propers(pregenerated_proper)
        return _parse_propers(format_propers(day.get_proper(), day))


@router.get(
    '/{lang}/api/v5/ordo',
    response_model=list[ContentItem],
    summary="Get Ordinary",
    description="Get the Ordinary of the Mass — the invariable texts.",
    responses=get_json_response(ORDO_EXAMPLE)
)
def v5_ordo(
    lang: str = Depends(validate_locale),
    _pdf_options: PdfOptions = Depends(get_pdf_options),
) -> list[ContentItem]:
    with open(os.path.join(ORDO_DIR, lang, 'ordo.yaml')) as fh:
        raw_content = yaml.full_load(fh) or []
        if isinstance(raw_content, dict):
            raw_content = [raw_content]
        return [ContentItem.model_validate(item) for item in raw_content]


def supplement_response(
    lang: str,
    id_: str,
    subdir: SupplementCategory | str | None,
) -> list[ContentItem]:
    directory = subdir.value if isinstance(subdir, SupplementCategory) else subdir
    try:
        supplement_yaml = get_supplement(lang, id_, directory)
    except SupplementNotFound:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not found")
    content = ContentItem.model_validate(supplement_yaml)
    return [content]


@router.get(
    '/{lang}/api/v5/supplement/{id_}',
    response_model=list[ContentItem],
    summary="Get Supplement Content (Default)",
    description="Get supplement content from the default directory.",
    responses=get_json_response(SUPPLEMENT_CONTENT_EXAMPLE),
)
def v5_supplement(
    id_: str = Path(
        ...,
        description="ID of the resource.",
        json_schema_extra={"example": "info"},
    ),
    lang: str = Depends(validate_locale),
    _pdf_options: PdfOptions = Depends(get_pdf_options),
) -> list[ContentItem]:
    return supplement_response(lang, id_, None)


def _build_calendar_response(lang: str, year: int, month: int | None = None) -> list[CalendarItem]:
    missal: Calendar = controller.get_calendar(year, lang)
    container = []
    for date_, day in missal.items():
        if month is not None and date_.month != month:
            continue
        container.append(_calendar_item_from_day(date_, day))
    return container


def _calendar_item_from_day(date_: datetime.date, day: Day) -> CalendarItem:
    title = day.get_celebration_name()
    tempora = day.get_tempora_name()
    tags: list[str] = []
    if tempora and title != tempora:
        tags.append(tempora)
    payload = {
        "title": title,
        "tags": tags,
        "colors": day.get_celebration_colors(),
        "rank": day.get_celebration_rank(),
        "id": date_.strftime("%Y-%m-%d"),
        "commemorations": [{"id": observance.id, "title": observance.title} for observance in day.get_commemorations()],
        "displaced": [{"id": observance.id, "title": observance.title} for observance in day.get_displaced()],
    }
    return CalendarItem.model_validate(payload)


@router.get(
    '/{lang}/api/v5/calendar',
    response_model=list[CalendarItem],
    summary="Get Calendar (current)",
    description="Get the liturgical calendar for the current UTC year.",
    responses=get_json_response(CALENDAR_ITEMS_EXAMPLE),
)
def v5_calendar_current(
    lang: str = Depends(validate_locale),
    _pdf_options: PdfOptions = Depends(get_pdf_options),
) -> list[CalendarItem]:
    target_year = current_window().year
    return _build_calendar_response(lang, target_year)


@router.get(
    '/{lang}/api/v5/calendar/range',
    response_model=list[CalendarItem],
    summary="Get Calendar (range)",
    description=(
        "Get the liturgical calendar between two dates (inclusive). "
        "Require `from < until`, at most 120 days apart. " + WINDOW_DESCRIPTION
    ),
    responses={**get_json_response(CALENDAR_ITEMS_EXAMPLE), **DATE_ERRORS},
)
def v5_calendar_range(
    from_: str = Query(
        ...,
        alias="from",
        description="Start date in YYYY-MM-DD format. " + WINDOW_DESCRIPTION,
        json_schema_extra={"example": "2025-01-01"},
    ),
    until: str = Query(
        ...,
        description="End date in YYYY-MM-DD format. " + WINDOW_DESCRIPTION,
        json_schema_extra={"example": "2025-03-01"},
    ),
    lang: str = Depends(validate_locale),
) -> list[CalendarItem]:
    window = current_window()
    start_date = window.parse(from_, "from")
    end_date = window.parse(until, "until")

    if start_date >= end_date:
        detail = "`from` must be earlier than `until`."
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=detail)

    if (end_date - start_date).days > 120:
        detail = "The range cannot exceed 120 days."
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=detail)

    years = {start_date.year, end_date.year}
    calendars = {year: controller.get_calendar(year, lang) for year in years}

    items: list[CalendarItem] = []
    current = start_date
    while current <= end_date:
        calendar = calendars[current.year]
        day = calendar.get_day(current)
        if day is None:
            detail = f"Calendar data not found for {current.isoformat()}."
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=detail)
        items.append(_calendar_item_from_day(current, day))
        current += datetime.timedelta(days=1)

    return items


@router.get(
    '/{lang}/api/v5/calendar/{year}',
    response_model=list[CalendarItem],
    summary="Get Calendar (year)",
    description="Get the liturgical calendar for a given year. " + WINDOW_DESCRIPTION,
    responses={**get_json_response(CALENDAR_ITEMS_EXAMPLE), **DATE_ERRORS},
)
def v5_calendar_year(
    year: int = Path(
        ...,
        description="Year of the calendar. " + WINDOW_DESCRIPTION,
        json_schema_extra={"example": 2025},
    ),
    lang: str = Depends(validate_locale),
    _pdf_options: PdfOptions = Depends(get_pdf_options),
) -> list[CalendarItem]:
    current_window().check_year(year)
    return _build_calendar_response(lang, year)

@router.get(
    '/{lang}/api/v5/votive',
    response_model=list[Info],
    summary="List Votive Masses",
    description="List available votive Masses.",
    responses=get_json_response(VOTIVE_LIST_EXAMPLE),
)
def v5_votive(lang: str = Depends(validate_locale)) -> list[Info]:
    index = TRANSLATION[lang].VOTIVE_MASSES
    return [
        Info.model_validate({
            "id": i['ref'],
            "title": i['title'],
            "tags": i['tags'],
        })
        for i in index
    ]


@router.get(
    '/{lang}/api/v5/oratio',
    response_model=list[Info],
    summary="List Prayers",
    description="List available prayers.",
    responses=get_json_response(SUPPLEMENT_LIST_EXAMPLE),
)
def v5_oratio(lang: str = Depends(validate_locale)) -> list[Info]:
    return [Info.model_validate(item) for item in supplement_index.get_oratio_index(lang)]


@router.get(
    '/{lang}/api/v5/oratio/{id_}',
    response_model=list[ContentItem],
    summary="Get Prayer",
    description=(
        "Get a specific prayer’s content. This endpoint is a shortcut to "
        "`/{lang}/api/v5/supplement/{subdir}/{id_}`."
    ),
    responses=get_json_response(SUPPLEMENT_CONTENT_EXAMPLE),
)
def v5_oratio_by_id(
    id_: str = Path(
        ...,
        description="ID of the resource.",
        json_schema_extra={"example": "magnificat"},
    ),
    lang: str = Depends(validate_locale),
    _pdf_options: PdfOptions = Depends(get_pdf_options),
) -> list[ContentItem]:
    return supplement_response(lang, id_, SupplementCategory.ORATIO)


@router.get(
    '/{lang}/api/v5/canticum',
    response_model=list[Info],
    summary="List Chants",
    description="List available chants.",
    responses=get_json_response(SUPPLEMENT_LIST_EXAMPLE),
)
def v5_canticum(lang: str = Depends(validate_locale)) -> list[Info]:
    return [Info.model_validate(item) for item in supplement_index.get_canticum_index(lang)]


@router.get(
    '/{lang}/api/v5/canticum/{id_}',
    response_model=list[ContentItem],
    summary="Get Chant",
    description=(
        "Get a specific chant’s content. This endpoint is a shortcut to "
        "`/{lang}/api/v5/supplement/{subdir}/{id_}`."
    ),
    responses=get_json_response(SUPPLEMENT_CONTENT_EXAMPLE),
)
def v5_canticum_by_id(
    id_: str = Path(
        ...,
        description="ID of the resource.",
        json_schema_extra={"example": "salve-regina"},
    ),
    lang: str = Depends(validate_locale),
    _pdf_options: PdfOptions = Depends(get_pdf_options),
) -> list[ContentItem]:
    return supplement_response(lang, id_, SupplementCategory.CANTICUM)


def _search_cached_response(payload: list[dict[str, Any]], request: Request, cache_control: str) -> Response:
    body = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode()
    etag = f'"{hashlib.sha256(body).hexdigest()}"'
    headers = {"Cache-Control": cache_control, "ETag": etag}
    if request.headers.get("if-none-match") == etag:
        return Response(status_code=status.HTTP_304_NOT_MODIFIED, headers=headers)
    return Response(content=body, media_type="application/json", headers=headers)


def _content_search_index(lang: str) -> list[dict[str, Any]]:
    translation = TRANSLATION[lang]
    items: list[dict[str, Any]] = [{
        "id": item["ref"], "title": item["title"],
        "tags": [*item["tags"], *translation.PAGES.get(item["id"], [])],
        "type": "mass", "source": "proper", "path": f"mass/{item['ref']}",
    } for item in translation.VOTIVE_MASSES]
    votive_ids = {item["id"] for item in translation.VOTIVE_MASSES}
    items.extend({
        "id": proper_id, "title": translation.TITLES[proper_id], "tags": pages,
        "type": "mass", "source": "proper", "path": f"mass/{proper_id}",
        "page_only": True,
    } for proper_id, pages in translation.PAGES.items()
        if pages and proper_id in translation.TITLES and proper_id not in votive_ids)
    items.extend({
        **item, "type": "prayer", "source": "prayer", "path": f"oratio/{item['id']}",
    } for item in supplement_index.get_oratio_index(lang))
    items.extend({
        **item, "type": "chant", "source": "chant", "path": f"canticum/{item['id']}",
    } for item in supplement_index.get_canticum_index(lang))
    for filename in sorted(os.listdir(os.path.join(SUPPLEMENT_DIR, lang))):
        if not filename.endswith(".yaml"):
            continue
        resource_id = filename.rsplit(".", 1)[0]
        content = get_supplement(lang, resource_id)
        items.append({
            "id": resource_id, "title": content["info"]["title"],
            "tags": content["info"].get("tags", []), "type": "supplement",
            "source": "supplement", "path": f"supplement/{resource_id}",
        })
    with open(os.path.join(ORDO_DIR, lang, "ordo.yaml")) as fh:
        ordinary = yaml.full_load(fh) or []
    for index, content in enumerate(ordinary if isinstance(ordinary, list) else [ordinary]):
        items.append({
            "id": f"ordo-{index}", "title": content["info"]["title"], "tags": [],
            "type": "ordinary", "source": "ordinary", "path": "ordo",
        })
    return [SearchResult.model_validate(item).model_dump(exclude_none=True) for item in items]


def _add_months(date_: datetime.date, months: int) -> datetime.date:
    month_index = date_.month - 1 + months
    year = date_.year + month_index // 12
    month = month_index % 12 + 1
    return datetime.date(year, month, min(date_.day, calendar.monthrange(year, month)[1]))


def _calendar_search_index(lang: str, start: datetime.date, end: datetime.date) -> list[dict[str, Any]]:
    items: list[dict[str, Any]] = []
    for year in range(start.year, end.year + 1):
        missal = controller.get_calendar(year, lang)
        for date_, day in missal.items():
            if not start <= date_ <= end:
                continue
            calendar_item = _calendar_item_from_day(date_, day)
            base = {"date": calendar_item.id, "type": "mass", "source": "calendar"}
            items.append({
                **base, "id": calendar_item.id, "title": calendar_item.title,
                "tags": calendar_item.tags, "path": f"calendar/{calendar_item.id}",
            })
            items.extend({
                **base, "id": f"{calendar_item.id}-{observance.id or observance.title}",
                "title": observance.title, "tags": calendar_item.tags,
                "status": "commemoration", "path": f"calendar/{calendar_item.id}",
            } for observance in calendar_item.commemorations)
            items.extend({
                **base, "id": f"{calendar_item.id}-{observance.id}",
                "title": observance.title, "tags": calendar_item.tags,
                "source": "proper", "status": "displaced",
                "path": f"mass/{observance.id}",
            } for observance in day.get_displaced() if observance.has_proper())
    return [SearchResult.model_validate(item).model_dump(exclude_none=True) for item in items]


@router.get('/{lang}/api/v5/search/index', response_model=list[SearchResult], summary="Search content index")
def v5_search_index(request: Request, lang: str = Depends(validate_locale)) -> Response:
    return _search_cached_response(_content_search_index(lang), request, "no-cache")


@router.get(
    '/{lang}/api/v5/search/calendar-index/{week_start}',
    response_model=list[SearchResult], summary="Weekly calendar search index",
    description="The anchor must be a Monday. Results are clipped to the supported window. " + WINDOW_DESCRIPTION,
    responses=DATE_ERRORS,
)
def v5_search_calendar_index(
    request: Request,
    week_start: datetime.date = Path(..., description="Monday, YYYY-MM-DD. " + WINDOW_DESCRIPTION),
    lang: str = Depends(validate_locale),
) -> Response:
    window = current_window()
    window.check_year(week_start.year)
    if week_start.weekday() != 0:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="week_start must be a Monday.")
    return _search_cached_response(
        _calendar_search_index(
            lang, max(window.first, _add_months(week_start, -1)),
            min(window.last, _add_months(week_start, 12) + datetime.timedelta(days=6)),
        ), request,
        "no-cache",
    )


def _ical_response(lang: str, rank: int | None = None) -> PlainTextResponse:
    target_rank = rank if rank is not None else 2
    if target_rank not in range(1, 5):
        target_rank = 2

    content = controller.get_ical(lang, target_rank)
    return PlainTextResponse(content, media_type='text/calendar; charset=utf-8')


@router.get(
    '/{lang}/api/v5/icalendar',
    summary="Get Calendar (iCalendar Format)",
    description=(
        "Get the calendar in iCalendar format, which can be imported into calendar "
        "software such as Google Calendar. By default, only feasts with ranks 1 and 2 "
        "are included; set `rank` to include lower ranks."
    ),
    responses=get_text_response(ICALENDAR_EXAMPLE, media_type='text/calendar'),
)
def v5_ical_current(lang: str = Depends(validate_locale)) -> PlainTextResponse:
    return _ical_response(lang)


@router.get(
    '/{lang}/api/v5/icalendar/{rank}',
    summary="Get Calendar (iCalendar Format)",
    description="Get the calendar in iCalendar format for a specific rank.",
    responses=get_text_response(ICALENDAR_EXAMPLE, media_type='text/calendar'),
)
def v5_ical(
    rank: int = Path(
        ...,
        ge=1,
        le=4,
        description="Only show the feasts of this rank and higher (1-4).",
        json_schema_extra={"example": 2},
    ),
    lang: str = Depends(validate_locale),
) -> PlainTextResponse:
    return _ical_response(lang, rank)


@router.get(
    '/{lang}/api/v5/version',
    response_model=VersionInfo,
    summary="Get API Version",
)
def v5_version(lang: str = Depends(validate_locale)) -> VersionInfo:
    return VersionInfo(version=__version__)


# Backwards compatibility for modules that still import `api`.
api = router
