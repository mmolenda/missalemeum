// Run after next build. Use a fresh API origin so an earlier Data Cache cannot mask requests.
import {spawn} from "node:child_process";
import {once} from "node:events";
import {createServer} from "node:http";
import {test} from "node:test";
import assert from "node:assert/strict";
import {setTimeout as delay} from "node:timers/promises";
import {calendarWindow, shiftDay} from "../components/calendarWindow.ts";

async function listen(server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return server.address().port;
}

test("production SSR rejects unsupported dates before fetch and reuses a daily proper", async t => {
  const calls = [];
  const api = createServer((req, res) => {
    calls.push(req.url);
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(req.url.includes("calendar/range") ? [] :
      [{info: {title: "Test Proper", rank: 2, colors: ["w"]}, sections: []}]));
  });
  const apiPort = await listen(api);
  t.after(() => api.close());
  const reservation = createServer();
  const port = await listen(reservation);
  reservation.close();
  const next = spawn(process.execPath, [".next/standalone/server.js"], {
    stdio: "inherit",
    env: {...process.env, HOSTNAME: "127.0.0.1", PORT: String(port), API_URL: `http://127.0.0.1:${apiPort}`},
  });
  t.after(() => next.kill());
  const get = path => fetch(`http://127.0.0.1:${port}${path}`, {redirect: "manual"});
  for (let i = 0; i < 100; i++) {
    if (await get("/").catch(() => null)) break;
    await delay(100);
  }
  const {first, last} = calendarWindow();
  assert.equal(first, "2018-01-01");
  const before = shiftDay(first, -1);
  const after = shiftDay(last, 1);
  for (const path of ["/pl/calendar/1476-01-01", "/en/calendar/2248-01-01",
    `/pl/${before}`, `/pl/calendar/${before}`, `/en/calendar?fromDate=${after}`, "/en/calendar/2024-02-30",
    `/en/mass/${after}`, `/pl/votive/${before}`, `/en/widgets/propers/${after}`,
    `/pl/mass/rorate?ref=calendar%2F${before}`, `/en/supplement/info?ref=calendar/${after}`]) {
    const response = await get(path);
    assert.equal(response.status, 404, path);
    assert.equal(response.headers.get("location"), null, path);
  }
  const legacy = await get(`/pl/${first}`);
  assert.equal(legacy.status, 301);
  assert.ok(legacy.headers.get("location").endsWith(`/pl/calendar/${first}`));
  assert.deepEqual(calls, []);
  for (const day of [first, last]) {
    const path = `/en/calendar/${day}`;
    const html = await (await get(path)).text();
    assert.match(html, /<title>Test Proper/);
    await (await get(path)).text();
    assert.deepEqual(calls.splice(0), [`/en/api/v5/proper/${day}`]);
    const widget = await (await get(`/en/widgets/propers/${day}`)).text();
    assert.ok(widget.includes(`href="/en/widgets/propers/${shiftDay(day, day === first ? 1 : -1)}`));
    assert.ok(!widget.includes(before) && !widget.includes(after));
    await (await get(`/en/calendar?fromDate=${day}`)).text();
    const from = day === first ? first : shiftDay(last, -10);
    const until = day === last ? last : shiftDay(first, 10);
    assert.deepEqual(calls.splice(0), [`/en/api/v5/calendar/range?from=${from}&until=${until}`]);
  }
});
