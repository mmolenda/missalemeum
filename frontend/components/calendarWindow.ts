// Keep in sync with backend/api/public_dates.py. Calendar dates are civil
// YYYY-MM-DD values. The archive starts in 2018 and expands every January 1 UTC.
export function calendarWindow(now = new Date()) {
  const year = now.getUTCFullYear();
  return {
    first: "2018-01-01",
    last: `${year + 3}-12-31`,
    today: now.toISOString().slice(0, 10),
  };
}

export function supportedDate(value: unknown, bounds = calendarWindow()): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)
      || value < bounds.first || value > bounds.last) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function supportedProper(id: string, bounds = calendarWindow()) {
  return supportedDate(id, bounds) || /^[a-zA-Z:][\w.:-]*$/.test(id);
}

export function shiftDay(day: string, delta: number) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + delta);
  return date.toISOString().slice(0, 10);
}

export function initialRange(anchor: string, bounds = calendarWindow()) {
  if (!supportedDate(anchor, bounds)) return null;
  const from = shiftDay(anchor, -10);
  const until = shiftDay(anchor, 10);
  return {from: from < bounds.first ? bounds.first : from, until: until > bounds.last ? bounds.last : until};
}

function supportedPath(parts: string[], bounds: ReturnType<typeof calendarWindow>) {
  const [section, id] = parts;
  if (parts.length === 1 && /^\d{4}-\d{2}-\d{2}$/.test(section)) return supportedDate(section, bounds);
  if (section === "calendar") return parts.length === 1 || (parts.length === 2 && supportedDate(id, bounds));
  if (section === "mass" || section === "votive") {
    return parts.length === 1 || (parts.length === 2 && supportedProper(id, bounds));
  }
  if (section === "widgets" && id === "propers") {
    return parts.length === 2 || (parts.length === 3 && supportedProper(parts[2], bounds));
  }
  return true;
}

// Reject before Next can stream loading.tsx with a 200 status. Validate the
// return path too, including a list anchor carried inside a ref parameter.
export function supportedNavigation(pathname: string, query: URLSearchParams, bounds = calendarWindow()) {
  const validAnchor = (params: URLSearchParams) => {
    const dates = params.getAll("fromDate");
    return dates.length === 0 || (dates.length === 1 && supportedDate(dates[0], bounds));
  };
  const refs = query.getAll("ref");
  if (!validAnchor(query) || refs.length > 1) return false;
  try {
    const parts = pathname.split("/").filter(Boolean).map(decodeURIComponent);
    if (!supportedPath(parts.slice(1), bounds)) return false;
    if (refs.length) {
      const [path, search] = refs[0].split("#")[0].split("?");
      const back = path.split("/").filter(Boolean).map(decodeURIComponent);
      if (back.some(part => part === ".." || part === "." || /[/\\?#]/.test(part)) || !supportedPath(back, bounds)) return false;
      if (!validAnchor(new URLSearchParams(search))) return false;
    }
    return true;
  } catch {
    return false;
  }
}
