"""flight_status — one flight, followed end to end, from FlightAware AeroAPI.

Runs on the Tesserae side, never the client. Returns a JSON-serialisable dict,
or {"error": "friendly message"}; never raises — helpers hand back
``(value, error)`` tuples so the failure path stays a plain return.

AeroAPI's /flights/{ident} returns roughly a fortnight of departures for a
flight number, oldest last. A flight number repeats daily, so the interesting
work is picking WHICH of those the panel should show: the one in the air, else
the next to leave, else the one that just landed. That choice is the ``leg``
option; ``date`` pins it to a single departure date instead.

Times are passed through as ISO-8601 UTC and formatted client-side, because the
right zone depends on a per-cell option (each airport's local time, the
device's, or UTC) and the client already has Intl.

Caches in ctx["data_dir"]:
  result_<slug>.json    assembled payload (TTL = refresh_min)
"""

from __future__ import annotations

import contextlib
import hashlib
import json
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

API = "https://aeroapi.flightaware.com/aeroapi"
USER_AGENT = "tesserae/0.1 (+flight_status)"
HTTP_TIMEOUT_S = 15

ERR_NO_KEY = (
    "Add your FlightAware AeroAPI key in Settings → Widgets → Flight Status "
    "(FlightAware → AeroAPI → My Keys)."
)
ERR_BAD_KEY = "FlightAware rejected the API key — copy it again from AeroAPI → My Keys."
ERR_QUOTA = "FlightAware AeroAPI quota reached. Lower the refresh rate or raise the cap."
ERR_NO_FLIGHT = "No flight number set. Open this cell's settings and enter one, e.g. QF1."


def _http_json(url: str, key: str) -> tuple[Any | None, int, str | None]:
    """GET url with the AeroAPI key header → (parsed, status, friendly_error)."""
    req = urllib.request.Request(
        url, headers={"x-apikey": key, "Accept": "application/json", "User-Agent": USER_AGENT}
    )
    try:
        with urllib.request.urlopen(req, timeout=HTTP_TIMEOUT_S) as resp:
            return json.loads(resp.read().decode("utf-8")), resp.status, None
    except urllib.error.HTTPError as err:
        if err.code in (401, 403):
            return None, err.code, ERR_BAD_KEY
        if err.code == 429:
            return None, err.code, ERR_QUOTA
        if err.code == 404:
            return None, err.code, "FlightAware has no such flight number."
        return None, err.code, f"FlightAware returned HTTP {err.code}."
    except (urllib.error.URLError, TimeoutError, OSError, json.JSONDecodeError):
        return None, 0, "Couldn't reach FlightAware right now."


# ----- picking the right departure ------------------------------------


def _iso_to_epoch(value: Any) -> float | None:
    if not isinstance(value, str) or not value:
        return None
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00")).timestamp()
    except ValueError:
        return None


def _best(flight: dict[str, Any], *keys: str) -> str | None:
    """First non-empty of the given time keys — actual beats estimated beats scheduled."""
    for k in keys:
        v = flight.get(k)
        if isinstance(v, str) and v:
            return v
    return None


def _is_airborne(flight: dict[str, Any]) -> bool:
    progress = flight.get("progress_percent")
    if not isinstance(progress, int):
        return False
    return 0 < progress < 100 and not flight.get("cancelled")


def _departure_date(flight: dict[str, Any]) -> str:
    """SCHEDULED local calendar date of departure at the origin, YYYY-MM-DD.

    Two things this must not get wrong. AeroAPI reports every time in UTC, so a
    late-evening departure carries the next day's UTC date; the comparison has to
    be against the origin's own clock or it picks the wrong leg either side of
    midnight. And it reads the SCHEDULED time, not the best-known one: a flight
    pinned to a date is pinned to the date on the ticket, so a delay past
    midnight must not move it to the following day and lose the flight.
    """
    epoch = _iso_to_epoch(_best(flight, "scheduled_out", "estimated_out", "actual_out"))
    if epoch is None:
        return ""
    tzname = (flight.get("origin") or {}).get("timezone")
    if isinstance(tzname, str) and tzname:
        with contextlib.suppress(Exception):
            from zoneinfo import ZoneInfo

            return datetime.fromtimestamp(epoch, ZoneInfo(tzname)).strftime("%Y-%m-%d")
    return datetime.fromtimestamp(epoch, timezone.utc).strftime("%Y-%m-%d")


def _pick(flights: list[dict[str, Any]], leg: str, pin_date: str) -> dict[str, Any] | None:
    usable = [f for f in flights if isinstance(f, dict) and not f.get("position_only")]
    if not usable:
        return None

    if pin_date:
        same = [f for f in usable if _departure_date(f) == pin_date]
        return same[0] if same else None

    now = time.time()
    airborne = [f for f in usable if _is_airborne(f)]
    if leg == "live":
        return airborne[0] if airborne else None

    def dep_epoch(f: dict[str, Any]) -> float:
        return _iso_to_epoch(_best(f, "actual_out", "estimated_out", "scheduled_out")) or 0.0

    upcoming = sorted(
        (f for f in usable if dep_epoch(f) >= now - 900 and not f.get("cancelled")),
        key=dep_epoch,
    )
    past = sorted((f for f in usable if dep_epoch(f) < now), key=dep_epoch, reverse=True)

    if leg == "next":
        return upcoming[0] if upcoming else (airborne[0] if airborne else None)
    if leg == "last":
        # "most recent completed" means most recently ARRIVED, not most recently
        # departed — the flight in the air right now is the latest departure and
        # would otherwise always win here.
        done = sorted(
            (f for f in usable if (f.get("progress_percent") or 0) >= 100), key=dep_epoch, reverse=True
        )
        if done:
            return done[0]
        return past[0] if past else None
    # auto: whatever is happening now, then whatever is next, then whatever just was
    if airborne:
        return airborne[0]
    return upcoming[0] if upcoming else (past[0] if past else None)


# ----- shaping --------------------------------------------------------


def _state(flight: dict[str, Any]) -> str:
    if flight.get("cancelled"):
        return "cancelled"
    if flight.get("diverted"):
        return "diverted"
    progress = flight.get("progress_percent") or 0
    if flight.get("actual_in") or (progress == 100 and flight.get("actual_on")):
        return "arrived"
    if progress >= 100:
        return "landed"
    if _is_airborne(flight):
        return "enroute"
    if flight.get("actual_out"):
        return "departed"
    return "scheduled"


def _airport(node: Any, gate: Any, terminal: Any, baggage: Any = None) -> dict[str, Any]:
    node = node if isinstance(node, dict) else {}
    return {
        "code": str(node.get("code_iata") or node.get("code") or "???"),
        "name": str(node.get("name") or ""),
        "city": str(node.get("city") or ""),
        "tz": str(node.get("timezone") or "UTC"),
        "gate": str(gate or ""),
        "terminal": str(terminal or ""),
        "baggage": str(baggage or ""),
    }


def _display(opts: dict[str, Any]) -> dict[str, Any]:
    """The three options that only change how the plate is drawn.

    Named separately because they must be re-applied over a cached payload:
    switching time zone or the clock format is a display change and must not
    cost an AeroAPI call, but the cached dict was written with the old values.
    """
    return {
        "tz_mode": opts["tz"],
        "clock24": opts["clock24"],
        "show_details": opts["show_details"],
        "show_icons": opts["show_icons"],
    }


def _minutes(seconds: Any) -> int:
    try:
        return int(round(float(seconds) / 60.0))
    except (TypeError, ValueError):
        return 0


def _shape(flight: dict[str, Any], opts: dict[str, Any]) -> dict[str, Any]:
    origin = _airport(flight.get("origin"), flight.get("gate_origin"), flight.get("terminal_origin"))
    dest = _airport(
        flight.get("destination"),
        flight.get("gate_destination"),
        flight.get("terminal_destination"),
        flight.get("baggage_claim"),
    )
    state = _state(flight)
    progress = flight.get("progress_percent")
    progress = progress if isinstance(progress, int) else 0

    dep = {
        "scheduled": flight.get("scheduled_out"),
        "estimated": flight.get("estimated_out"),
        "actual": flight.get("actual_out"),
        "off": flight.get("actual_off"),
    }
    arr = {
        "scheduled": flight.get("scheduled_in") or flight.get("scheduled_on"),
        "estimated": flight.get("estimated_in") or flight.get("estimated_on"),
        "actual": flight.get("actual_in"),
        "on": flight.get("actual_on"),
    }

    distance_nm = flight.get("route_distance")
    try:
        distance_km = int(round(float(distance_nm) * 1.852)) if distance_nm else 0
    except (TypeError, ValueError):
        distance_km = 0

    return {
        "ident": str(flight.get("ident_iata") or flight.get("ident") or ""),
        "ident_icao": str(flight.get("ident_icao") or ""),
        "operator": str(flight.get("operator_iata") or flight.get("operator") or ""),
        "aircraft": str(flight.get("aircraft_type") or ""),
        "registration": str(flight.get("registration") or ""),
        "status": str(flight.get("status") or ""),
        "state": state,
        "progress": max(0, min(100, progress)),
        "cancelled": bool(flight.get("cancelled")),
        "diverted": bool(flight.get("diverted")),
        "origin": origin,
        "destination": dest,
        "dep": dep,
        "arr": arr,
        "origin_code": origin["code"],
        "dest_code": dest["code"],
        "dep_time": dep["actual"] or dep["estimated"] or dep["scheduled"] or "",
        "arr_time": arr["actual"] or arr["on"] or arr["estimated"] or arr["scheduled"] or "",
        "dep_delay_min": _minutes(flight.get("departure_delay")),
        "arr_delay_min": _minutes(flight.get("arrival_delay")),
        "distance_km": distance_km,
        "ete_min": _minutes(flight.get("filed_ete")),
        **_display(opts),
        "fetched_at": int(time.time()),
    }


# ----- plugin contract ------------------------------------------------


def fetch(
    options: dict[str, Any], settings: dict[str, Any], *, ctx: dict[str, Any]
) -> dict[str, Any]:
    key = str(settings.get("aeroapi_key") or "").strip()
    ident = str(options.get("flight") or "").strip().upper().replace(" ", "")
    leg = str(options.get("leg") or "auto").strip() or "auto"
    pin_date = str(options.get("date") or "").strip()
    opts = {
        "tz": str(options.get("tz") or "airport"),
        "clock24": options.get("clock24", True) is not False,
        "show_details": options.get("show_details", True) is not False,
        "show_icons": options.get("show_icons", True) is not False,
    }
    try:
        refresh_min = max(1, int(options.get("refresh_min", 5)))
    except (TypeError, ValueError):
        refresh_min = 5

    if not ident:
        return {"error": ERR_NO_FLIGHT, **_display(opts)}
    if not key:
        return {"error": ERR_NO_KEY, "ident": ident, **_display(opts)}

    data_dir = Path(ctx.get("data_dir") or ".")
    with contextlib.suppress(OSError):
        data_dir.mkdir(parents=True, exist_ok=True)
    slug = hashlib.sha1(f"{ident}|{leg}|{pin_date}".encode()).hexdigest()[:12]
    result_path = data_dir / f"result_{slug}.json"

    now = int(time.time())
    if result_path.exists() and now - int(result_path.stat().st_mtime) < refresh_min * 60:
        with contextlib.suppress(OSError, json.JSONDecodeError):
            cached = json.loads(result_path.read_text(encoding="utf-8"))
            if isinstance(cached, dict):
                cached.update(_display(opts))  # display-only change, no call
                return cached

    url = f"{API}/flights/{urllib.parse.quote(ident, safe='')}"
    payload, _status, err = _http_json(url, key)
    if err or payload is None:
        return {"error": err or "Couldn't load the flight right now.", "ident": ident, **_display(opts)}

    flights = payload.get("flights") if isinstance(payload, dict) else None
    flights = flights if isinstance(flights, list) else []
    if not flights:
        return {"error": f"FlightAware knows {ident} but has no scheduled legs.", "ident": ident, **_display(opts)}

    chosen = _pick(flights, leg, pin_date)
    if chosen is None:
        if pin_date:
            msg = f"No {ident} departing on {pin_date}."
        elif leg == "live":
            msg = f"{ident} is not airborne right now."
        else:
            msg = f"No usable {ident} departure found."
        return {"error": msg, "ident": ident, **_display(opts)}

    result = _shape(chosen, opts)
    with contextlib.suppress(OSError):
        result_path.write_text(json.dumps(result), encoding="utf-8")
    return result
