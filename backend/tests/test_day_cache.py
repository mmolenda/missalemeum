import gc
import weakref
from datetime import date

from api import controller


def test_calendar_cache_is_the_only_owner_of_cached_days():
    day = controller.get_day(date(2026, 1, 1), "en")
    calendar = weakref.ref(day.calendar)
    again = controller.get_day(date(2026, 1, 1), "en")
    assert (again is day) == (not controller.no_cache)
    del again
    del day
    controller.get_calendar.cache_clear()
    gc.collect()
    assert calendar() is None
