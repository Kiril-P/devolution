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
