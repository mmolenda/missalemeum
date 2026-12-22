from datetime import UTC, datetime

import pytest

from api import apiv5, controller, public_dates
from pdf import route


@pytest.fixture(autouse=True)
def freeze_year(monkeypatch):
    monkeypatch.setattr(public_dates, "utc_now", lambda: datetime(2026, 6, 1, tzinfo=UTC))


@pytest.mark.parametrize("path, status", [
    ("calendar/2017", 400),
    ("calendar/2030?format=pdf", 400),
    ("calendar/bad", 422),
    ("proper/1476-01-01", 400),
    ("proper/2017-12-31?format=pdf", 400),
    ("proper/2248-01-01", 400),
    ("proper/2030-01-01?format=pdf", 400),
    ("proper/2023-02-29", 404),
    ("proper/2024-2-29", 404),
    ("proper/2024-01-01T00:00:00", 404),
    ("calendar/range?from=2017-12-31&until=2018-01-01", 400),
    ("calendar/range?from=2029-12-31&until=2030-01-01", 400),
    ("calendar/range?from=2026-02-29&until=2026-03-01", 400),
    ("calendar/range?from=2026-01-01&until=2026-05-03", 400),
    ("calendar/range?from=2026-01-01&until=2026-01-01", 400),
    ("calendar/range?from=2026-01-01", 422),
    ("search/calendar-index/2017-12-25", 400),
    ("search/calendar-index/2030-01-07", 400),
    ("search/calendar-index/2024-02-29", 400),
    ("search/calendar-index/2026-02-29", 422),
])
def test_rejected_before_work(client, monkeypatch, path, status):
    def unexpected(*args, **kwargs):
        pytest.fail("Rejected input reached calendar, proper or PDF code")

    for name in ("get_calendar", "get_day", "get_proper_by_id"):
        monkeypatch.setattr(controller, name, unexpected)
    monkeypatch.setattr(apiv5, "get_pregenerated_proper", unexpected)
    monkeypatch.setattr(route, "generate_pdf", unexpected)
    response = client.get("/pl/api/v5/" + path, headers={"Accept": "application/pdf"})
    assert response.status_code == status
    assert isinstance(response.json()["detail"], list if status == 422 else str)
    assert response.headers["cache-control"] == "no-store"


@pytest.mark.parametrize("day", ["2018-01-01", "2024-02-29", "2029-12-31"])
def test_supported_proper(client, day):
    response = client.get("/en/api/v5/proper/" + day)
    assert response.status_code == 200
    assert response.json()[0]["info"]["date"] == day


@pytest.mark.parametrize("anchor", ["2018-01-01", "2029-12-31"])
def test_search_clips_derived_dates(client, monkeypatch, anchor):
    original = controller.get_calendar

    def checked(year, lang):
        assert 2018 <= year <= 2029
        return original(year, lang)

    monkeypatch.setattr(controller, "get_calendar", checked)
    payload = client.get("/en/api/v5/search/calendar-index/" + anchor).json()
    assert payload and all("2018-01-01" <= row["date"] <= "2029-12-31" for row in payload)


def test_rollover_without_process_restart(client, monkeypatch):
    now = datetime(2026, 12, 31, 23, 59, 59, tzinfo=UTC)
    monkeypatch.setattr(public_dates, "utc_now", lambda: now)
    response = client.get("/en/api/v5/calendar")
    assert response.status_code == 200
    if not controller.no_cache:
        assert response.headers["cache-control"] == "public, max-age=1"
    assert client.get("/en/api/v5/calendar/2030").status_code == 400
    now = datetime(2027, 1, 1, tzinfo=UTC)
    assert client.get("/en/api/v5/calendar/2030").status_code == 200
    assert client.get("/en/api/v5/calendar").json()[0]["id"] == "2027-01-01"
    assert "2018-01-01 to 2030-12-31" in client.get("/en/api/v5/calendar/2017").json()["detail"]
    assert client.get("/en/api/v5/proper/sancti:11-11:3:w").status_code == 200


def test_archived_links_remain_available_after_new_year(client, monkeypatch):
    for now in (datetime(2026, 12, 31, 23, 59, 59, tzinfo=UTC), datetime(2027, 1, 1, tzinfo=UTC)):
        monkeypatch.setattr(public_dates, "utc_now", lambda: now)
        calendar = client.get("/pl/api/v5/calendar/2018")
        assert calendar.status_code == 200
        assert calendar.json()[0]["id"] == "2018-01-01"
        for day in ("2018-01-01", "2023-01-01"):
            proper = client.get(f"/pl/api/v5/proper/{day}", follow_redirects=False)
            assert proper.status_code == 200
            assert proper.json()[0]["info"]["date"] == day


def test_range_across_years(client):
    response = client.get("/en/api/v5/calendar/range?from=2026-12-31&until=2027-01-01")
    assert [row["id"] for row in response.json()] == ["2026-12-31", "2027-01-01"]


def test_openapi_documents_window(client):
    paths = client.get("/openapi.json").json()["paths"]
    for path in ["calendar/{year}", "proper/{date_or_id}", "calendar/range", "search/calendar-index/{week_start}"]:
        get = paths["/{lang}/api/v5/" + path]["get"]
        assert "2018-01-01" in get["description"]
        assert "UTC" in get["description"]
        assert "400" in get["responses"]
