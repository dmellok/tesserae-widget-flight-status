"""Unit tests for flight_status.

The HTTP layer is monkeypatched, so these run offline and cost no AeroAPI
calls. The interesting logic is _pick: a flight number repeats daily, and the
panel has to choose which of ~15 returned legs to show.
"""

from __future__ import annotations

import time
from typing import Any

import server


def _leg(**over: Any) -> dict[str, Any]:
    base = {
        "ident": "QFA1",
        "ident_iata": "QF1",
        "ident_icao": "QFA1",
        "operator_iata": "QF",
        "aircraft_type": "A388",
        "registration": "VH-OQL",
        "status": "Scheduled",
        "progress_percent": 0,
        "cancelled": False,
        "diverted": False,
        "position_only": False,
        "origin": {
            "code_iata": "SIN", "code": "WSSS", "name": "Singapore Changi",
            "city": "Singapore", "timezone": "Asia/Singapore",
        },
        "destination": {
            "code_iata": "LHR", "code": "EGLL", "name": "London Heathrow",
            "city": "London", "timezone": "Europe/London",
        },
        "scheduled_out": "2026-08-16T15:20:00Z",
        "estimated_out": "2026-08-16T15:20:00Z",
        "actual_out": None,
        "actual_off": None,
        "scheduled_on": "2026-08-17T05:25:00Z",
        "estimated_on": "2026-08-17T05:25:00Z",
        "actual_on": None,
        "scheduled_in": "2026-08-17T05:35:00Z",
        "estimated_in": "2026-08-17T05:35:00Z",
        "actual_in": None,
        "departure_delay": 0,
        "arrival_delay": 0,
        "gate_origin": None,
        "gate_destination": None,
        "terminal_origin": None,
        "terminal_destination": None,
        "baggage_claim": None,
        "route_distance": 6769,
        "filed_ete": 50100,
    }
    base.update(over)
    # AeroAPI always carries an estimate, and _best prefers it over the schedule.
    # A fixture that moved only scheduled_out would leave every leg sharing one
    # stale estimate, and the selection tests would compare identical times.
    if "estimated_out" not in over:
        base["estimated_out"] = base["scheduled_out"]
    return base


def _iso(offset_s: float) -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(time.time() + offset_s))


def _install(monkeypatch, flights: list[dict[str, Any]]) -> None:
    monkeypatch.setattr(server, "_http_json", lambda url, key: ({"flights": flights}, 200, None))


def test_missing_flight_number_is_a_friendly_error(tmp_path):
    out = server.fetch({}, {"aeroapi_key": "k"}, ctx={"data_dir": str(tmp_path)})
    assert "error" in out
    assert "flight number" in out["error"].lower()


def test_missing_key_is_a_friendly_error(tmp_path):
    out = server.fetch({"flight": "QF1"}, {}, ctx={"data_dir": str(tmp_path)})
    assert "error" in out
    assert "aeroapi" in out["error"].lower()


def test_airborne_leg_wins_over_a_later_scheduled_one(monkeypatch, tmp_path):
    live = _leg(
        progress_percent=50, status="En Route / On Time",
        scheduled_out=_iso(-7200), actual_out=_iso(-7200), actual_off=_iso(-5400),
        estimated_in=_iso(9000), arrival_delay=-2700,
    )
    later = _leg(scheduled_out=_iso(86400))
    _install(monkeypatch, [later, live])

    out = server.fetch(
        {"flight": "QF1", "leg": "auto"}, {"aeroapi_key": "k"}, ctx={"data_dir": str(tmp_path)}
    )
    assert out.get("error") is None
    assert out["state"] == "enroute"
    assert out["progress"] == 50
    assert out["origin_code"] == "SIN"
    assert out["dest_code"] == "LHR"
    assert out["arr_delay_min"] == -45
    assert out["dep_time"] and out["arr_time"]


def test_next_departure_is_chosen_when_nothing_is_airborne(monkeypatch, tmp_path):
    soon = _leg(scheduled_out=_iso(3600))
    far = _leg(scheduled_out=_iso(90000))
    done = _leg(progress_percent=100, actual_out=_iso(-90000), actual_on=_iso(-40000))
    _install(monkeypatch, [far, soon, done])

    out = server.fetch(
        {"flight": "QF1", "leg": "next"}, {"aeroapi_key": "k"}, ctx={"data_dir": str(tmp_path)}
    )
    assert out["dep"]["scheduled"] == soon["scheduled_out"]


def test_last_means_most_recently_arrived_not_most_recently_departed(monkeypatch, tmp_path):
    """The flight in the air is always the latest departure — it must not win here."""
    flying = _leg(progress_percent=60, actual_out=_iso(-7200), scheduled_out=_iso(-7200))
    landed = _leg(
        progress_percent=100, actual_out=_iso(-90000), actual_on=_iso(-40000),
        scheduled_out=_iso(-90000),
    )
    _install(monkeypatch, [flying, landed])

    out = server.fetch(
        {"flight": "QF1", "leg": "last"}, {"aeroapi_key": "k"}, ctx={"data_dir": str(tmp_path)}
    )
    assert out["progress"] == 100
    assert out["dep"]["actual"] == landed["actual_out"]


def test_live_only_reports_when_not_airborne(monkeypatch, tmp_path):
    _install(monkeypatch, [_leg(scheduled_out=_iso(3600))])
    out = server.fetch(
        {"flight": "QF1", "leg": "live"}, {"aeroapi_key": "k"}, ctx={"data_dir": str(tmp_path)}
    )
    assert "not airborne" in out["error"]


def test_actual_arrival_is_surfaced_once_landed(monkeypatch, tmp_path):
    landed = _leg(
        progress_percent=100, status="Arrived / Gate Arrival",
        actual_out=_iso(-50000), actual_off=_iso(-49000),
        actual_on=_iso(-600), arrival_delay=537,
        gate_destination="D46", terminal_destination="3", baggage_claim="2",
    )
    _install(monkeypatch, [landed])

    out = server.fetch(
        {"flight": "QF1"}, {"aeroapi_key": "k"}, ctx={"data_dir": str(tmp_path)}
    )
    assert out["state"] in ("arrived", "landed")
    assert out["arr"]["on"] == landed["actual_on"]
    assert out["arr_delay_min"] == 9
    assert out["destination"]["gate"] == "D46"
    assert out["destination"]["baggage"] == "2"


def test_pin_to_a_date_selects_that_departure(monkeypatch, tmp_path):
    a = _leg(scheduled_out="2026-08-16T15:20:00Z")   # 23:20 in Singapore, 16 Aug
    b = _leg(scheduled_out="2026-08-17T15:20:00Z")
    _install(monkeypatch, [b, a])

    out = server.fetch(
        {"flight": "QF1", "date": "2026-08-16"},
        {"aeroapi_key": "k"},
        ctx={"data_dir": str(tmp_path)},
    )
    assert out["dep"]["scheduled"] == a["scheduled_out"]

    missing = server.fetch(
        {"flight": "QF1", "date": "2020-01-01"},
        {"aeroapi_key": "k"},
        ctx={"data_dir": str(tmp_path)},
    )
    assert "No QF1 departing" in missing["error"]


def test_upstream_failure_returns_a_message_not_an_exception(monkeypatch, tmp_path):
    monkeypatch.setattr(server, "_http_json", lambda url, key: (None, 401, server.ERR_BAD_KEY))
    out = server.fetch(
        {"flight": "QF1"}, {"aeroapi_key": "bad"}, ctx={"data_dir": str(tmp_path)}
    )
    assert out["error"] == server.ERR_BAD_KEY


def test_display_options_do_not_cost_a_second_call(monkeypatch, tmp_path):
    calls = {"n": 0}

    def counted(url, key):
        calls["n"] += 1
        return {"flights": [_leg(progress_percent=50, actual_out=_iso(-3600))]}, 200, None

    monkeypatch.setattr(server, "_http_json", counted)
    args = ({"flight": "QF1"}, {"aeroapi_key": "k"})
    server.fetch(*args, ctx={"data_dir": str(tmp_path)})
    out = server.fetch({"flight": "QF1", "tz": "utc"}, {"aeroapi_key": "k"},
                       ctx={"data_dir": str(tmp_path)})
    assert calls["n"] == 1
    assert out["tz_mode"] == "utc"
