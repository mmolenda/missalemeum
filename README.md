# Missale Meum

1962 Roman Catholic Missal for the Traditional Latin Mass.

The application consists of a Python/FastAPI backend, serving calendar and propers for a given day, and a Nextjs/React frontend consuming 
and presenting the data. The application utilizes data files from
 [Divinum Officium](https://github.com/DivinumOfficium/divinum-officium), which is linked through a
 [git submodule](./backend/resources).

## Features 

* Calculates the 1962 calendar for given liturgical year
* Shows Proprium Missae (variable parts of the Mass) for a given date
* Provides Ordo Missae (fixed parts of the Mass)
* Provides votive Masses, prayers, chants and other supplements
* Exposes calendar in iCal format
* Generates high-quality, well-styled PDF documents
* Shows everything in a slick, responsive UI

At the moment the application supports English and Polish vernacular languages. As the data for many other languages
is available in Divinum Officium, it is relatively easy to support them. Volunteers are welcome to contribute (see below). 

## API specification

The Missale Meum API is available free to use. You can access every aspect of the app, such as the calendar, propers, prayers, PDFs and more, programmatically.

For the OpenAPI specification, check out either [Swagger UI](https://www.missalemeum.com/docs) or [ReDoc](https://www.missalemeum.com/redoc).

### Public calendar window

**Breaking change for external v5 clients.** The public API now rejects dates
outside the archive even if the calendar engine can calculate them. The archive
starts on **January 1, 2018**, when Missale Meum began. It extends through
**December 31 of the current UTC year plus three**, inclusive. At 00:00 UTC
each January 1, one more year becomes available without a restart. The start
date stays fixed so existing links remain valid.

Use Gregorian civil dates in `YYYY-MM-DD` format with zero-padded months and
days. The calendar engine and CLI remain unrestricted.

Use `/en/api/v5` or `/pl/api/v5` before each path below. All examples assume
that the current UTC year is 2026, so the window is 2018-01-01 through 2029-12-31.

| GET path | Result |
| --- | --- |
| `/calendar` | 200, current UTC year |
| `/calendar/2029` | 200, all days of the final supported year |
| `/proper/2018-01-01` | 200, daily propers |
| `/proper/2024-02-29?format=pdf&variant=a4` | 200, PDF for leap day |
| `/proper/sancti:11-11:3:w` or `/proper/rorate` | 200, observance ID or votive slug, independent of the window |
| `/calendar/range?from=2026-12-31&until=2027-01-01` | 200, both days. The start must precede the end by 1 to 120 days |
| `/search/calendar-index/2029-12-31` | 200, Monday anchor. The derived search interval is clipped to the window |
| `/calendar/2030` or `/proper/2017-12-31?format=pdf` | 400, outside the window |
| `/calendar/range?from=2029-12-31&until=2030-01-01` | 400, the entire range is rejected |
| `/search/calendar-index/2017-12-25` | 400, Monday outside the window |
| `/proper/2026-02-29` | 404, nonexistent date |
| `/calendar/range?from=2026-01-01` | 422, missing required query parameter |

Errors are JSON, including when PDF output was requested via `format=pdf` or
`Accept: application/pdf`. A valid date outside the window returns **400** with
the actual bounds in a string field, for example

```json
{"detail":"Supported calendar dates: 2018-01-01 to 2029-12-31 (inclusive, UTC)."}
```

Malformed range dates, reversed or oversized ranges and non-Monday search
anchors also return **400** with a string `detail`. Invalid dates and unknown
IDs on `/proper` return **404** with a string `detail`. FastAPI parameter validation
errors such as a non-integer year or invalid search date return **422** with
`{"detail":[{"loc":[...],"msg":"...","type":"...", ...}]}` (schematic).

Compute the upper bound in UTC before sending requests. Refresh it at New Year
and avoid retrying rejected dates. To display the text of a known
observance outside the window, use its ID. This does not reconstruct the day's
calendar context. The v5 iCalendar feeds and deprecated v3 redirects take a
rank only and are unchanged. Unsupported calendar dates on the website return **404**
without redirecting to today.


## Running the application

### Prerequisites

* Python >=3.13
* node

### Installation

Clone the repository using `--recursive` switch to also fetch [divinum-officium](https://github.com/DivinumOfficium/divinum-officium)
as a submodule - it's used to display propers.

Create a virtualenv and install backend dependencies:

```bash
pip install -e "./backend[dev]"
```

### Configuration

| Environment variable | Description |
|-----------------------|-------------|
| `MISSAL_NO_CACHE` | Any nonempty value disables the annual LRU in `api.controller.get_calendar`. Days are looked up directly in their calendar. |
| `API_URL` | Backend API base URL used by the application. |
| `NEXT_PUBLIC_API_URL` | Public-facing API URL exposed to the frontend build. |
| `NEXT_PUBLIC_BUILD_VERSION` | Build or commit identifier embedded in the application (used for version reporting and the server fetch cache key). |
| `PDF_CACHE_DIR` | Filesystem path where rendered PDFs are cached. If unset, PDF caching is disabled. |
| `PDF_CACHE_SIZE_BYTES` | Maximum total size of the on-disk PDF cache (default: **1 GiB**). Old entries are evicted automatically when the limit is reached. |

### Run the python development API

```bash
$ python -m api.app
```

and navigate to http://0.0.0.0:8000/en/api/v5/version.

### Run the nextjs development UI

Provide local dev API URL in variable `API_URL`:

```bash
export API_URL=http://localhost:8000
```

Navigate to `./frontend`

```
npm ci
npm run dev
```

and navigate to http://0.0.0.0:3000.

For local network testing, use `make dev` from the repository root and open
`http://<LAN-IP>:3000`. Browser API requests use the frontend's origin; Next.js
forwards them to `API_URL` in development. `make dev` leaves `NEXT_PUBLIC_API_URL`
empty so other devices do not try to connect to their own `localhost`. Production
API routing remains handled by Caddy.

## Docker

Docker compose setup for this project runs three containers - backend, frontend and caddy server as a reverse proxy.

```bash
$ docker compose up --build
```

and navigate to http://0.0.0.0:8000/.

Production notes:
- `docker-compose.prod.yaml` configures Docker log rotation for all services.
- The backend PDF cache is persisted in a named volume and capped by `PDF_CACHE_SIZE_BYTES`.
- Production deploys prune unused Docker images older than 7 days to keep `overlay2` from growing without bound across releases.

See [cache policy, crawler controls and rollout checks](docs/performance.md) for operational details.

## Command line (CLI)

Calculate the calendar
```bash
# current year
$ python -m api.cli calendar

# selected year
$ python -m api.cli calendar 2020
```

Show Proprium Missae for a given date
```bash
$ python -m api.cli date 2018-05-03
```

Show Proprium Missae for a given observance

*Observance ID can be obtained from calendar's output*
```bash
# Second Sunday of Advent
$ python -m api.cli proper tempora:Adv2-0:1:v

# The Seven Dolors of the Blessed Virgin Mary
$ python -m api.cli proper sancti:09-15:2:w
```

Show Proprium Missae for a given date or ID in columns format
```bash
$ python -m api.cli proper-cols 2018-05-03
```

## Localization

### Backend

1. Copy folder [backend/api/constants/en](backend/api/constants/en) into `backend/api/constants/<your-lang-ISO-639-1>` and translate the files
2. Copy folder [backend/resources/divinum-officium-local/web/www/missa/English](backend/resources/divinum-officium-local/web/www/missa/English) into `backend/resources/divinum-officium-local/web/www/missa/<Your-language>` and translate the files if needed
3. Copy folder [backend/resources/ordo/en](backend/resources/ordo/en) into `backend/resources/ordo/<Your-language>` and translate the files
4. Copy folder [backend/resources/supplement/en](backend/resources/supplement/en) into `backend/resources/supplement/<Your-language>` and translate the files
5. Add mapping between your language ISO-639-1 code and [Divinum Officium language folder](https://github.com/DivinumOfficium/divinum-officium/tree/master/web/www/missa) in `LANGUAGES` in `backend/api/constants/common.py`
6. Add tests to your language version in [test_propers.py](backend/tests/test_propers.py). You can use  `generate_fixtures_for_propers_by_dates` from [backend/tests/util.py](backend/tests/util.py) to generate fixtures

English commentary links are maintained in [`backend/api/constants/en/supplements.py`](backend/api/constants/en/supplements.py).
Its `SUPPLEMENTS` dictionary maps proper IDs to Sermonry URLs, so links follow a feast when its date is transferred.
The Sermonry `all-souls` commentary matches the first Mass (`SANCTI_11_02_1`), not the second or third Mass.

### Frontend

1. Add languages and translations in [frontend/components/intl.tsx](frontend/components/intl.tsx)

### Verification

Run the application and verify everything is being displayed properly. Check at least one full year from now. Most likely you'll encounter 
some issues with Divinum Officium source files. In such case correct them in [backend/resources/divinum-officium-local](backend/resources/divinum-officium-local).

[backend/resources/divinum-officium-local](backend/resources/divinum-officium-local) serves as an intermediary data layer between Missale Meum and Divinum Officium to 
separate MM from DF complexities (stemming from multiple missal versions, not too clean code and hectic changes). For 
simplicity and easier management (at cost of higher redundancy), "local" layer resolves ONLY first level references defined
inside sections. 

For example if `Sancti/11-11.txt` has

```
[Lectio]
@Commune/C4
```

It will resolve only to `Commune/C4:Lectio` and it is expected that `Commune/C4:Lectio` will contain the final text, not another reference, as it won't be resolved further. Also global referneces in target files, like for example

```
[Rule]
ex C11;
```

will not be resolved either. So each file in "local" data folder must implement all sections explicitly, except if it is a vernacular 
language, it will inherit from corresponding Latin file from "local", so for instance if English version of `Sancti/12-24.txt` has exactly 
same references as its Latin counterpart, it can and should be left empty.

## Dev info

`kalendar.factory.MissalFactory#create` instantiates and builds `kalendar.models.Calendar` object.

`kalendar.models.Calendar` internally keeps the data in an ordered dict where a key is a `datetime.date` object, and the
value is an instance of `kalendar.models.Day` class.

Each `kalendar.models.Day` contains three list properties, `tempora`, `celebration` and `commemoration`, each one 
containing `kalendar.models.Observance` objects, representing given observance. `tempora` refers to the liturgical
time, such as "The first Friday after Pentecost", `celebration` holds `kalendar.models.Observance`s that are actually
celebrated in given day, such as "Assumption of Mary". `commemoration` contains objects representing observances
that should be commemorated with the main celebration.  

Each `kalendar.models.Day` has method `get_proper`, which calculates the actual readings in vernacular and Latin for given
calendar day. 

Each `kalendar.models.Observance` has method `get_proper`, which returns the readings for the given observance (regardless
of its place in the calendar).

## Tests

Install backend dependencies first (`pip install -e "./backend[test]"`) and run:

```bash
pytest backend
```
