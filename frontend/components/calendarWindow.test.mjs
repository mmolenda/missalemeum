import assert from "node:assert/strict";
import {test} from "node:test";
import {calendarWindow, initialRange, shiftDay, supportedDate, supportedNavigation} from "./calendarWindow.ts";

const bounds = calendarWindow(new Date("2026-01-01T00:00:00Z"));

test("the end of the public window advances at midnight UTC independent of the client offset", () => {
  assert.deepEqual(calendarWindow(new Date("2026-01-01T00:59:59+01:00")),
    {first: "2018-01-01", last: "2028-12-31", today: "2025-12-31"});
  assert.deepEqual(calendarWindow(new Date("2025-12-31T16:00:00-08:00")), bounds);
  assert.deepEqual(bounds, {first: "2018-01-01", last: "2029-12-31", today: "2026-01-01"});
});

test("archived links remain valid when the next year opens", () => {
  const before = calendarWindow(new Date("2026-12-31T23:59:59Z"));
  const after = calendarWindow(new Date("2027-01-01T00:00:00Z"));
  for (const day of ["2018-01-01", "2023-01-01"]) {
    for (const window of [before, after]) {
      assert.ok(supportedNavigation(`/pl/calendar/${day}`, new URLSearchParams(), window));
      assert.ok(supportedNavigation("/en/calendar", new URLSearchParams({fromDate: day}), window));
      assert.ok(supportedNavigation(`/en/widgets/propers/${day}`, new URLSearchParams(), window));
    }
  }
  assert.equal(supportedDate("2030-01-01", before), false);
  assert.equal(supportedDate("2030-01-01", after), true);
  assert.equal(supportedDate("2017-12-31", after), false);
});

test("strict civil dates and initial list at each boundary", () => {
  for (const id of ["2017-12-31", "2030-01-01", "2025-02-29", "2024-02-30", "2024-2-29", "2025-13-01", "2025", ["2025-01-01"]]) {
    assert.equal(initialRange(id, bounds), null);
  }
  assert.deepEqual(initialRange(bounds.first, bounds), {from: bounds.first, until: "2018-01-11"});
  assert.deepEqual(initialRange(bounds.last, bounds), {from: "2029-12-21", until: bounds.last});
  assert.deepEqual(initialRange("2024-02-29", bounds), {from: "2024-02-19", until: "2024-03-10"});
  assert.equal(shiftDay("2024-03-01", -1), "2024-02-29");
  assert.equal(supportedDate(shiftDay(bounds.first, -1), bounds), false);
  assert.equal(supportedDate(shiftDay(bounds.last, 1), bounds), false);
});

test("validate dated routes and navigation parameters before SSR", () => {
  const valid = path => {
    const url = new URL(path, "https://example.org");
    return supportedNavigation(url.pathname, url.searchParams, bounds);
  };
  for (const prefix of ["calendar", "widgets/propers", "mass", "votive"]) {
    for (const id of ["2017-12-31", "2030-01-01", "2024-02-30", "2023-1-2", "%31%35%30%30-01-01"]) {
      assert.equal(valid(`/en/${prefix}/${id}`), false);
    }
    assert.ok(valid(`/pl/${prefix}/2024-02-29`));
  }
  for (const path of ["/pl/widgets/propers/2024-02-29/extra", "/en/calendar?fromDate=",
    "/calendar?fromDate=2024-01-01&fromDate=2023-01-01", "/en/mass/rorate?ref=calendar%2F1500-01-01",
    "/en/supplement/info?ref=calendar%3FfromDate%3D2030-01-01"]) assert.equal(valid(path), false, path);
  for (const path of ["/pl/mass/sancti%3A11-11%3A3%3Aw?ref=calendar/2024-02-29", "/en/votive/rorate",
    "/en/widgets/propers?theme=dark", "/pl/calendar?fromDate=2018-01-01"]) assert.ok(valid(path), path);
});
