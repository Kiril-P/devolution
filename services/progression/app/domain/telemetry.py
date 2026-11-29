"""Balancing telemetry (#126): what happened between two saves, as events.

Progression already holds the stored save and the new one for every PUT it accepts, so the
events come from comparing the two, with no extra call from the browser. Only saves that
passed `validate_transition` are compared, so made-up progress never becomes data.

An event is `{"type", "day", "level", "data"}`. `data` always has the studio's state at the
time (`cash`, `xp`, `office`, `team`), plus the event's own details. No event holds a save
id: the repo stores `game_key(save_id)` with them. Before an event is stored, `stamped()`
adds the build of the game it came from (`build`, the short git SHA CD deployed).
"""

import hashlib
import math
import re

from app.domain.saves import level_of, month_index

# Problem strings kept per rejected save, and the length each is cut to.
MAX_PROBLEMS = 5
MAX_PROBLEM_CHARS = 200


# A build id: the deployed commit's short SHA, or "dev" locally.
BUILD_PATTERN = r"^[A-Za-z0-9._-]{1,40}$"
# Fields the server sets, never the browser's data.
RESERVED = ("session", "build", "client_build", "smoke")
UNKNOWN_BUILD = "unknown"


def valid_build(value) -> bool:
    return isinstance(value, str) and re.fullmatch(BUILD_PATTERN, value) is not None


def stamped(events: list[dict], build: str, **extra) -> list[dict]:
    """The events with the server's `build` (and any `extra` fields) in their data."""
    return [{**e, "data": {**e["data"], **extra, "build": build}} for e in events]


def game_key(save_id: str) -> str:
    """The same 12 hex digits for every event of one game, but no way back to its id."""
    return hashlib.sha256(save_id.encode()).hexdigest()[:12]


def event(c: dict, save: dict, kind: str, /, **detail) -> dict:
    staff = save.get("staff") or {}
    return {
        "type": kind,
        "day": save["day"],
        "level": level_of(c, save["xp"]),
        "data": {
            "cash": save["cash"],
            "xp": save["xp"],
            "office": save["office"],
            "team": sum(staff.values()),
            **detail,
        },
    }


def _added(prev: list, nxt: list) -> list:
    """Items in `nxt` that weren't in `prev`, in `nxt`'s order."""
    before = set(prev)
    return [item for item in nxt if item not in before]


def _app_detail(app: dict) -> dict:
    spec = app["spec"]
    return {
        "id": app["id"],
        "size": spec["size"],
        "genre": spec["genre"],
        "topic": spec["topic"],
        "model": spec["model"],
        "platforms": len(spec["platforms"]),
        "features": len(spec["features"]),
        "sequel": spec.get("sequel_of") is not None,
        "review": app["review"],
        "appeal": app["appeal"],
        "lifetime": app["lifetime"],
        "open_bugs": app["open_bugs"],
    }


def game_started(c: dict, save: dict) -> list[dict]:
    return [event(c, save, "game_started")]


def save_rejected(c: dict, stored: dict, problems: list[str]) -> list[dict]:
    """One event for a refused save, at the stored save's state (the one the game goes on
    from). The problems are the validator's own sentences, cut short."""
    kept = [p[:MAX_PROBLEM_CHARS] for p in problems[:MAX_PROBLEMS]]
    return [event(c, stored, "save_rejected", problems=kept, count=len(problems))]


def _project_detail(p: dict) -> dict:
    contract, spec = p.get("contract") or {}, p.get("app") or {}
    tier = (contract.get("offer") or {}).get("tier") if contract else spec.get("size")
    return {"id": p["id"], "kind": p["kind"], "tier": tier, "loc": p["loc"]}


def _project_events(prev: dict, nxt: dict, add) -> None:
    """Projects started (a contract taken or an app begun) and projects dropped. A project
    leaves the list when it is delivered or shipped, which needs all its code written, or
    when the player cancels it: one that left unfinished was cancelled."""
    before = {p["id"]: p for p in prev["projects"]}
    now = {p["id"] for p in nxt["projects"]}
    for p in nxt["projects"]:
        if p["id"] not in before:
            add("project_started", **_project_detail(p))
    for pid, p in before.items():
        if pid not in now and p["done"] < p["loc"]:
            done = round(p["done"] / p["loc"], 3) if p["loc"] else 0
            add("project_cancelled", **_project_detail(p), done=done)


def events_between(c: dict, prev: dict, nxt: dict) -> list[dict]:
    """Everything worth counting for balancing that happened from `prev` to `nxt`."""
    out: list[dict] = []

    def add(kind: str, /, **detail) -> None:
        out.append(event(c, nxt, kind, **detail))

    before, after = level_of(c, prev["xp"]), level_of(c, nxt["xp"])
    if after > before:
        add("level_up", **{"from": before, "to": after})
    if nxt["office"] != prev["office"]:
        add("office_moved", **{"from": prev["office"], "to": nxt["office"]})

    staff_before, staff_after = prev.get("staff") or {}, nxt.get("staff") or {}
    for role in sorted(set(staff_before) | set(staff_after)):
        change = staff_after.get(role, 0) - staff_before.get(role, 0)
        if change:
            add("hired" if change > 0 else "let_go", role=role, n=abs(change))

    for upgrade in _added(prev["upgrades"], nxt["upgrades"]):
        add("upgrade_bought", id=upgrade)
    for key in _added(prev["unlocked"], nxt["unlocked"]):
        add("unlock_bought", id=key)
    for genre in _added(prev["researched"], nxt["researched"]):
        add("researched", id=genre)
    for achievement in _added(prev["achievements"], nxt["achievements"]):
        add("achievement", id=achievement)

    delivered = nxt["stats"]["contracts_done"] - prev["stats"]["contracts_done"]
    if delivered > 0:
        add("contract_delivered", n=delivered)
    known = {app["id"] for app in prev["apps"]}
    for app in nxt["apps"]:
        if app["id"] not in known:
            add("app_shipped", **_app_detail(app))

    _project_events(prev, nxt, add)

    if nxt["strike"] != prev["strike"]:
        add("strike_started" if nxt["strike"] else "strike_ended")

    month = month_index(c, nxt["day"])
    if month > month_index(c, prev["day"]):
        stats = nxt["stats"]
        add(
            "month",
            month=month,
            bank=nxt["bank"],
            loc_written=stats["loc_written"],
            earned=stats["earned"],
            clicks=stats["clicks"],
            contracts_done=stats["contracts_done"],
            apps=len(nxt["apps"]),
            projects=len(nxt["projects"]),
        )
    return out


# ---------------------------------------------------------------- from the browser

# What the game itself reports (POST /telemetry/client): what a save can't show.
CLIENT_TYPES = frozenset(
    {
        "session_start",  # the game loaded: viewport size
        "session_ping",  # every minute: seconds active, idle and hidden since the last one
        "session_end",  # the tab closed or hid: the same totals for the whole session
        "window_opened",  # a window, tab or dialog: `window`
        "tutorial_step",  # the onboarding hint changed: `step`
        "client_error",  # an uncaught error or rejection: `message`, `where`
        "save_problem",  # a save that failed: `reason` (offline, rejected, stale)
    }
)
MAX_CLIENT_EVENTS = 50
MAX_CLIENT_KEYS = 12
MAX_CLIENT_STRING = 200
# How old an event in a batch may say it is (the browser sends every 30 s, and on close).
MAX_CLIENT_AGE_MS = 10 * 60 * 1000


def _client_value(value):
    if isinstance(value, bool) or value is None:
        return value
    if isinstance(value, int | float):
        return value if math.isfinite(value) else None
    if isinstance(value, str):
        return value[:MAX_CLIENT_STRING]
    raise ValueError("data values must be strings, numbers, booleans or null")


def client_events(c: dict, stored: dict, session: str, batch: list) -> list[tuple[int, dict]]:
    """The browser's events as (milliseconds ago, event), at the stored save's day and
    level. Raises ValueError for anything not on the list or not flat and small."""
    if not isinstance(batch, list) or not 1 <= len(batch) <= MAX_CLIENT_EVENTS:
        raise ValueError(f"events must be a list of 1 to {MAX_CLIENT_EVENTS}")
    out = []
    for item in batch:
        if not isinstance(item, dict):
            raise ValueError("each event must be an object")
        kind, data, ago = item.get("type"), item.get("data", {}), item.get("ms_ago", 0)
        if kind not in CLIENT_TYPES:
            raise ValueError(f"unknown event type {str(kind)[:30]!r}")
        if not isinstance(data, dict) or len(data) > MAX_CLIENT_KEYS:
            raise ValueError(f"data must be an object with at most {MAX_CLIENT_KEYS} fields")
        if isinstance(ago, bool) or not isinstance(ago, int) or ago < 0:
            raise ValueError("ms_ago must be a whole number >= 0")
        clean = {str(k)[:30]: _client_value(v) for k, v in data.items()}
        for key in RESERVED:  # set by the server
            clean.pop(key, None)
        out.append((min(ago, MAX_CLIENT_AGE_MS), event(c, stored, kind, **clean, session=session)))
    return out


# ---------------------------------------------------------------- reading them back


def spread(values: list) -> dict:
    """How many, and the 25th, 50th and 75th percentiles (linear between the two nearest).
    Values that aren't numbers (a field an older row doesn't have) are left out."""
    xs = sorted(v for v in values if isinstance(v, int | float) and not isinstance(v, bool))

    def at(f: float) -> float | None:
        if not xs:
            return None
        pos = f * (len(xs) - 1)
        low = int(pos)
        high = min(low + 1, len(xs) - 1)
        return round(xs[low] + (xs[high] - xs[low]) * (pos - low), 2)

    return {"n": len(xs), "p25": at(0.25), "median": at(0.5), "p75": at(0.75)}


def _by(rows: list[dict], kind: str, field: str) -> dict:
    """The rows of one type, grouped by one of their data fields (rows without it are
    skipped, so one odd row never breaks the summary)."""
    out: dict = {}
    for row in rows:
        value = row["data"].get(field)
        if row["type"] == kind and isinstance(value, str | int):
            out.setdefault(value, []).append(row)
    return out


def _reached(rows: list[dict], kind: str, field: str, starts: dict) -> dict:
    """For each level (or office) reached: in-game days and real minutes from the start of
    the game, over the games that reached it (minutes only for games whose start we have)."""
    out = {}
    groups = _by(rows, kind, field)
    for value, group in sorted(groups.items()):
        minutes = [
            (r["at"] - starts[r["game"]]).total_seconds() / 60 for r in group if r["game"] in starts
        ]
        out[str(value)] = {
            "games": len({r["game"] for r in group}),
            "day": spread([r["day"] for r in group]),
            "minutes": spread(minutes),
        }
    return out


def _bought(rows: list[dict], kind: str) -> dict:
    groups = _by(rows, kind, "id")
    return {
        item: {
            "n": len(group),
            "level": spread([r["level"] for r in group])["median"],
            "day": spread([r["day"] for r in group])["median"],
        }
        for item, group in sorted(groups.items(), key=lambda kv: (-len(kv[1]), kv[0]))
    }


def _strikes(rows: list[dict], games: int) -> dict:
    """Games that ran out of money with staff (strike), and how many in-game days each
    strike lasted (only strikes that ended)."""
    began: dict[str, float] = {}
    lengths, struck = [], set()
    for row in rows:
        if row["type"] == "strike_started":
            began[row["game"]] = row["day"]
            struck.add(row["game"])
        elif row["type"] == "strike_ended" and row["game"] in began:
            lengths.append(row["day"] - began.pop(row["game"]))
    rate = round(len(struck) / games, 3) if games else None
    return {
        "games": len(struck),
        "rate": rate,
        "started": sum(r["type"] == "strike_started" for r in rows),
        "days": spread(lengths),
    }


def _apps(rows: list[dict], field: str) -> dict:
    groups = _by(rows, "app_shipped", field)
    return {
        value: {
            "n": len(group),
            "review": spread([r["data"].get("review") for r in group])["median"],
            "lifetime": spread([r["data"].get("lifetime") for r in group])["median"],
        }
        for value, group in sorted(groups.items())
    }


def _months(rows: list[dict]) -> dict:
    groups = _by(rows, "month", "month")
    keys = ("cash", "bank", "team", "xp", "loc_written", "earned")
    return {
        str(month): {"games": len(group)}
        | {k: spread([r["data"].get(k) for r in group])["median"] for k in keys}
        for month, group in sorted(groups.items())
    }


def _rejections(rows: list[dict], top: int = 10) -> dict:
    """The most common rejection reasons, by the part before the first colon ("cash")."""
    counts: dict[str, int] = {}
    for row in rows:
        if row["type"] == "save_rejected":
            for problem in row["data"].get("problems", []):
                rule = problem.split(":", 1)[0]
                counts[rule] = counts.get(rule, 0) + 1
    return dict(sorted(counts.items(), key=lambda kv: (-kv[1], kv[0]))[:top])


def _sessions(rows: list[dict]) -> dict:
    """Sessions from the browser's own reports: how many, and the minutes each spent
    active (input in the last 30 s), idle (open but untouched) and hidden. A session that
    never sent session_end counts up to its last ping."""
    last: dict[tuple, dict] = {}
    for row in rows:
        session = row["data"].get("session")
        if row["type"] in ("session_ping", "session_end") and isinstance(session, str):
            key = (row["game"], session)
            totals = last.setdefault(key, {"active": 0.0, "idle": 0.0, "hidden": 0.0})
            for k in totals:
                value = row["data"].get(k)
                if isinstance(value, int | float) and not isinstance(value, bool):
                    # A ping carries the seconds since the previous one, the end the total.
                    totals[k] = value if row["type"] == "session_end" else totals[k] + value
    started = {(r["game"], r["data"].get("session")) for r in rows if r["type"] == "session_start"}
    minutes = {k: [t[k] / 60 for t in last.values()] for k in ("active", "idle", "hidden")}
    return {"started": len(started), "measured": len(last)} | {
        k: spread(v) for k, v in minutes.items()
    }


def _counts(rows: list[dict], kind: str, field: str, top: int = 20) -> dict:
    counts: dict = {}
    for value, group in _by(rows, kind, field).items():
        counts[value] = len(group)
    return dict(sorted(counts.items(), key=lambda kv: (-kv[1], str(kv[0])))[:top])


def _projects(rows: list[dict]) -> dict:
    out: dict = {}
    for row in rows:
        if row["type"] in ("project_started", "project_cancelled"):
            key = f"{row['data'].get('kind')}:{row['data'].get('tier')}"
            entry = out.setdefault(key, {"started": 0, "cancelled": 0})
            entry["started" if row["type"] == "project_started" else "cancelled"] += 1
    return dict(sorted(out.items()))


def smoke_games(rows: list[dict]) -> set[str]:
    """Games the deploy smoke test made (their game_started says `smoke`)."""
    return {r["game"] for r in rows if r["type"] == "game_started" and r["data"].get("smoke")}


def _builds(rows: list[dict]) -> dict:
    """Games and events per build; rows from before builds were recorded are "unknown"."""
    out: dict[str, dict] = {}
    for row in rows:
        build = row["data"].get("build")
        key = build if isinstance(build, str) else UNKNOWN_BUILD
        entry = out.setdefault(key, {"games": set(), "events": 0})
        entry["games"].add(row["game"])
        entry["events"] += 1
    return {b: {"games": len(e["games"]), "events": e["events"]} for b, e in sorted(out.items())}


def summarize(rows: list[dict]) -> dict:
    """The balancing numbers from stored events. Each row is an event plus `game` and `at`
    (the server time it was recorded)."""
    starts = {r["game"]: r["at"] for r in rows if r["type"] == "game_started"}
    games = len({r["game"] for r in rows})
    types: dict[str, int] = {}
    for row in rows:
        types[row["type"]] = types.get(row["type"], 0) + 1
    hired = _by(rows, "hired", "role")
    let_go = _by(rows, "let_go", "role")
    return {
        "games": games,
        "events": dict(sorted(types.items())),
        "builds": _builds(rows),
        "levels": _reached(rows, "level_up", "to", starts),
        "offices": _reached(rows, "office_moved", "to", starts),
        "upgrades": _bought(rows, "upgrade_bought"),
        "unlocks": _bought(rows, "unlock_bought"),
        "research": _bought(rows, "researched"),
        "hires": {
            role: {
                "hired": sum(r["data"].get("n", 0) for r in hired.get(role, [])),
                "let_go": sum(r["data"].get("n", 0) for r in let_go.get(role, [])),
                "level": spread([r["level"] for r in hired.get(role, [])])["median"],
            }
            for role in sorted(set(hired) | set(let_go))
        },
        "strikes": _strikes(rows, games),
        "apps": {"by_size": _apps(rows, "size"), "by_model": _apps(rows, "model")},
        "months": _months(rows),
        "rejections": _rejections(rows),
        "projects": _projects(rows),
        "sessions": _sessions(rows),
        "windows": _counts(rows, "window_opened", "window"),
        "tutorial": _counts(rows, "tutorial_step", "step"),
        "client_errors": _counts(rows, "client_error", "message", top=10),
        "save_problems": _counts(rows, "save_problem", "reason"),
    }
