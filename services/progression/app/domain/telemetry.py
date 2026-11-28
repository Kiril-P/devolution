"""Balancing telemetry (#126): what happened between two saves, as events.

Progression already holds the stored save and the new one for every PUT it accepts, so the
events come from comparing the two, with no extra call from the browser. Only saves that
passed `validate_transition` are compared, so made-up progress never becomes data.

An event is `{"type", "day", "level", "data"}`. `data` always has the studio's state at the
time (`cash`, `xp`, `office`, `team`), plus the event's own details. No event holds a save
id: the repo stores `game_key(save_id)` with them.
"""

import hashlib

from app.domain.saves import level_of, month_index

# Problem strings kept per rejected save, and the length each is cut to.
MAX_PROBLEMS = 5
MAX_PROBLEM_CHARS = 200


def game_key(save_id: str) -> str:
    """The same 12 hex digits for every event of one game, but no way back to its id."""
    return hashlib.sha256(save_id.encode()).hexdigest()[:12]


def event(c: dict, save: dict, kind: str, **detail) -> dict:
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


def events_between(c: dict, prev: dict, nxt: dict) -> list[dict]:
    """Everything worth counting for balancing that happened from `prev` to `nxt`."""
    out: list[dict] = []

    def add(kind: str, **detail) -> None:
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
    }
