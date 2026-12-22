"""Public HTTP calendar policy. The calendar engine and CLI are unrestricted."""
import datetime
import re
from dataclasses import dataclass

from fastapi import HTTPException

WINDOW_DESCRIPTION = (
    "Dates are supported from 2018-01-01 through December 31 of the current UTC year "
    "plus 3, inclusive. Only the end date advances each January 1 at 00:00 UTC. "
    "Outside this window the API returns HTTP 400, including for PDF requests."
)
DATE_ERRORS = {
    400: {
        "description": "Outside the supported calendar window or invalid request.",
        "content": {"application/json": {
            "schema": {"type": "object", "required": ["detail"], "properties": {"detail": {"type": "string"}}},
            "example": {"detail": "Supported calendar dates: 2018-01-01 to 2029-12-31 (inclusive, UTC)."},
        }},
    },
}


def utc_now() -> datetime.datetime:
    return datetime.datetime.now(datetime.UTC)


@dataclass(frozen=True)
class CalendarWindow:
    year: int

    first = datetime.date(2018, 1, 1)

    @property
    def last(self) -> datetime.date:
        return datetime.date(self.year + 3, 12, 31)

    def check_year(self, year: int) -> None:
        if not self.first.year <= year <= self.last.year:
            raise HTTPException(400, f"Supported calendar dates: {self.first} to {self.last} (inclusive, UTC).")

    def parse(self, value: str, field: str, invalid_status: int = 400) -> datetime.date:
        try:
            if not re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", value):
                raise ValueError
            day = datetime.date.fromisoformat(value)
        except ValueError as exc:
            raise HTTPException(invalid_status, f"Invalid {field} date. Use YYYY-MM-DD.") from exc
        self.check_year(day.year)
        return day


def current_window() -> CalendarWindow:
    return CalendarWindow(utc_now().year)
