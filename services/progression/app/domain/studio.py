"""Contracts mode, "the studio" (spec §10, Release 2): pure functions, no database or HTTP.

A Python copy of frontend/src/game/studio.ts, which is where these rules were designed.
Clicks and staff write LoC, cash comes only from delivered jobs (and retainers), and wages
keep draining. Hiring, upgrades and stages are the Release 1 rules in economy.py.

Everything is decided by the saved game and the time, so a reload or a day away gives the
same result: settle_studio() walks from one moment where something happens (a job ships,
a deadline passes, cash runs out, an offer expires, an event comes or goes) to the next,
and between those moments every rate is constant. Random rolls come from a seeded
generator that matches the TypeScript bit for bit, so both copies roll the same offers.

The studio part is a plain dict with the same keys as the TypeScript `Studio`, because it
is stored as JSON. Times inside it are milliseconds since the epoch, as in the browser.
tests/test_studio_parity.py replays games recorded from studio.ts and checks that this
copy ends in the same state; if the two disagree, change this file to match.
"""

import copy
import math
from dataclasses import dataclass, replace
from datetime import UTC, datetime, timedelta

from app.domain import economy as eco

BOARD_SIZE = 3
PAY_PREMIUM = 1
STAR_REP = [6, 20, 50, 120, 300]  # reputation needed for 1..5 stars
LATE_PAY = 0.5
EARLY_TIP = 0.1
LATE_REP = 2
DROP_REP = 1
PITCH_MAX = 1.8
AUTOPILOT_AFTER = 5

PIZZA_MULT = 3
PIZZA_MS = 60_000
RUSH_PAY = 3
EVENT_VISIBLE_MS = 12_000
COFFEE_MULT = 0.5
COFFEE_TAPS = 6
COFFEE_MS = 90_000
OUTAGE_BUGS = 5
OUTAGE_MS = 15_000
OUTAGE_REP = 2
FIRST_EVENT_MS = 75_000
EVENT_GAP_MS = (150_000, 330_000)
PRESENT_MS = 60_000  # a player who acted in the last minute is there for a bad event

SLOTS_BY_STAGE = [1, 1, 2, 2, 3]  # +1 with a Scrum Team on the roster

# Bugs per line, by who wrote it.
BUG_RATE = {
    "intern": 0.05,
    "junior-dev": 0.035,
    "dev-farm": 0.045,
    "senior-10x": 0.004,
    "scrum-team": 0.012,
    "ai-copilot": 0.03,
    "agent-swarm": 0.02,
    "quantum-farm": 0.008,
    "alien": 0.003,
    "singularity": 0.001,
    "mike": 0,
}
DEFAULT_BUG_RATE = 0.03
CLICK_BUGS = 0.01
TOLERANCE = 0.025
BUGGY_QUALITY = 0.75
REVIEW_FIX = 0.35
REVIEW_MISS = 0.004

RETAINER_CHANCE = 0.3
RETAINER_MS = 600_000
RETAINER_SHARE = 0.6
MAX_RETAINERS = 3

WORK = {"quick": (15, 30), "normal": (40, 90), "big": (120, 200)}

# [client, job] per stage; later stages also draw from the one before.
JOBS = [
    [
        ("Your nephew", "Make my Minecraft server faster"),
        ("Local bakery", "Menu as a PDF, but online"),
        ("Mum", "Make the printer work"),
        ("Plumber Dave", "One-page site, must have a fax number"),
        ("Book club", "A forum, like it's 2004"),
        ("Corner shop", "Loyalty card app"),
    ],
    [
        ("Dr. Molar's", "Dentist booking site"),
        ("CryptoBro420", "Landing page for a coin"),
        ("Gym chain", "Class schedule app"),
        ("Wedding planner", "RSVP form with seating chart"),
        ("Pet groomer", "Instagram but for dogs"),
    ],
    [
        ("Regional bank", "COBOL migration (part 1 of 40)"),
        ("Seed-stage startup", "MVP by Friday"),
        ("Logistics firm", "Track every pallet"),
        ("Ad agency", "Put AI in it"),
        ("City council", "Parking permit portal"),
    ],
    [
        ("Government", "Tax portal that survives April"),
        ("Unicorn", "Uber for dogs, but B2B"),
        ("Airline", "Rebooking that rebooks"),
        ("Streaming giant", "Recommendations nobody asked for"),
    ],
    [
        ("Mars colony", "Life support OS (no Fridays)"),
        ("The Alien", "Translate their legacy code"),
        ("Moon casino", "Low-gravity slot machines"),
    ],
]
RUSH_JOBS = [
    ("Panicked CEO", "Site is down, demo in an hour"),
    ("Investor", "Pitch deck app, NOW"),
    ("Hackathon team", "Their backend died"),
    ("Influencer", "Merch store before the stream"),
]


@dataclass(frozen=True)
class StudioGame:
    """A Release 1 game plus its studio (the JSON the browser calls `Studio`)."""

    game: eco.Game
    studio: dict


# ---- time and numbers, the way JavaScript does them ----------------------------------------

_EPOCH = datetime(1970, 1, 1, tzinfo=UTC)
_U32 = 0xFFFFFFFF


def to_ms(t: datetime) -> float:
    """Milliseconds since the epoch, exact for whole microseconds."""
    return ((eco._utc(t) - _EPOCH) // timedelta(microseconds=1)) / 1000


def from_ms(ms: float) -> datetime:
    return _EPOCH + timedelta(microseconds=round(ms * 1000))


def _js_round(x: float) -> float:
    """Math.round: halves go up (Python's round() goes to even)."""
    r = math.floor(x)
    return float(r + 1 if x - r >= 0.5 else r)


def rng(seed: str):
    """The TypeScript rng(): mulberry32 over a string hash, in unsigned 32-bit maths."""
    units = seed.encode("utf-16-le")
    h = (1779033703 ^ (len(units) // 2)) & _U32
    for i in range(0, len(units), 2):
        h = ((h ^ (units[i] | units[i + 1] << 8)) * 3432918353) & _U32
        h = ((h << 13) & _U32) | (h >> 19)
    state = [h]

    def next_roll() -> float:
        a = state[0] = (state[0] + 0x6D2B79F5) & _U32
        t = ((a ^ (a >> 15)) * (1 | a)) & _U32
        t = ((t + (((t ^ (t >> 7)) * (61 | t)) & _U32)) & _U32) ^ t
        return ((t ^ (t >> 14)) & _U32) / 4294967296

    return next_roll


def nice(n: float) -> float:
    """1234 → 1200, 87 → 87, 0.4 → 1: two significant digits, at least 1."""
    if n < 100:
        return max(1.0, _js_round(n))
    p = 10.0 ** (math.floor(math.log10(n)) - 1)
    return _js_round(n / p) * p


def stars_of(rep: float) -> int:
    return sum(1 for r in STAR_REP if rep >= r)


def slots_of(game: eco.Game) -> int:
    base = SLOTS_BY_STAGE[min(game.stage, len(SLOTS_BY_STAGE)) - 1]
    return base + (1 if eco.owned_quantity(game, "scrum-team") > 0 else 0)


# ---- the working copy ------------------------------------------------------------------------
# Public functions copy the studio dict once, then the helpers below change that copy in
# place (and swap in new Game values), which keeps the port close to the TypeScript.


class _W:
    __slots__ = ("g", "st")

    def __init__(self, sg: StudioGame):
        self.g = sg.game
        self.st = copy.deepcopy(sg.studio)

    def done(self) -> StudioGame:
        return StudioGame(self.g, self.st)


def _next_id(w: _W):
    w.st["seq"] = int(w.st["seq"]) + 1
    seq = w.st["seq"]
    return f"j{seq}", rng(f"{w.g.id}:{seq}")


def _pace(game: eco.Game, team_only: bool) -> float:
    """What the team writes per second right now, plus a few clicks, for sizing jobs."""
    r = eco.rates(game)
    quiet = game.cash <= 0 and r.wages > 0
    team = max(0.0, r.lps_quiet if quiet else r.lps_full)
    return team if team_only and team > 0 else team + 3 * r.loc_per_click


def _make_offer(w: _W, t: float, rush: bool = False, scale: str = "normal") -> dict:
    """A new offer at time `t`, sized to what the studio can do right now."""
    offer_id, r = _next_id(w)
    g, st = w.g, w.st
    billing = eco.rates(g).billing_rate
    stars = stars_of(st["rep"])

    fresh = g.stage == 1 and all(x.quantity == 0 for x in g.tiers.values())
    if fresh and st["delivered"] == 0 and st["seq"] <= 1 and not rush:
        # A brand-new company's very first job is a gentle one: a minute of clicking.
        return {
            "id": offer_id,
            "client": "Your nephew",
            "title": "Fix my WordPress",
            "size": 40,
            "deadline": 60,
            "payout": 25,
            "rep": 1,
            "min_stars": 0,
            "expires_at": t + 600_000,
            "rush": False,
            "patience": 1.3,
            "scale": "quick",
            "tolerance": 0.04,
        }

    lo, hi = WORK[scale]
    work = 30 + r() * 15 if rush else lo + r() * (hi - lo)
    size = nice(max(15, _pace(g, scale == "quick") * work * (0.8 + 0.4 * r())))
    slack = 1.5 if rush else 1.6 + r() * 1.2
    premium = not rush and stars < 5 and r() < 0.3  # short-circuits like the TypeScript
    min_stars = stars + 1 if premium else max(0, stars - math.floor(r() * 2))
    pay = (
        size
        * billing
        * PAY_PREMIUM
        * (1 + (2.8 - slack) * 0.2)
        * (1 + 0.06 * min_stars)
        * (1.15 if premium else 1)
        * (RUSH_PAY if rush else 1)
    )
    pool = RUSH_JOBS if rush else [j for s in JOBS[max(0, g.stage - 2) : g.stage] for j in s]
    client, title = pool[math.floor(r() * len(pool))]
    return {
        "id": offer_id,
        "client": client,
        "title": title,
        "size": size,
        "deadline": math.ceil(work * slack),
        "payout": nice(pay),
        "rep": 2 if rush else 1 + min_stars + (1 if scale == "big" else 0),
        "min_stars": min_stars,
        "expires_at": t + (30_000 if rush else 120_000 + r() * 120_000),
        "rush": rush,
        "patience": 1.1 + r() * 0.3,
        "scale": scale,
        "tolerance": TOLERANCE * 0.6 if premium else TOLERANCE * 1.6 if rush else TOLERANCE,
    }


def _fill_board(w: _W, t: float) -> None:
    """Drop expired offers and top the board back up to BOARD_SIZE regular offers."""
    w.st["board"] = [o for o in w.st["board"] if o["expires_at"] > t]
    while sum(1 for o in w.st["board"] if not o["rush"]) < BOARD_SIZE:
        have = {o.get("scale") for o in w.st["board"]}
        scale = next((x for x in ("quick", "normal", "big") if x not in have), "normal")
        offer = _make_offer(w, t, False, scale)
        w.st["board"].append(offer)


def _log(st: dict, delivery: dict) -> None:
    st["deliveries"] = [*st["deliveries"], delivery][-5:]


def new_studio(now_ms: float) -> dict:
    return {
        "rep": 0,
        "seq": 0,
        "board": [],
        "jobs": [],
        "focus": None,
        "retainers": [],
        "event": None,
        "next_event_at": now_ms + FIRST_EVENT_MS,
        "pizza_until": 0,
        "deliveries": [],
        "delivered": 0,
    }


def new_studio_game(game_id: str, now: datetime) -> StudioGame:
    return with_new_studio(eco.new_game(game_id, now))


def with_new_studio(game: eco.Game) -> StudioGame:
    """A studio for a game that has none yet, starting at the game's last settle."""
    t = to_ms(game.last_settled_at)
    w = _W(StudioGame(game, new_studio(t)))
    _fill_board(w, t)
    return w.done()


# ---- rates ----------------------------------------------------------------------------------


@dataclass(frozen=True)
class Speeds:
    rates: eco.Rates
    mult: float
    quiet: bool
    lps: float  # team LoC/s, all jobs together
    wages: float
    income: float
    bugs: float  # bugs per team line


def speeds(sg: StudioGame, t: float) -> Speeds:
    return _speeds(sg.game, sg.studio, t)


def _speeds(g: eco.Game, st: dict, t: float) -> Speeds:
    r = eco.rates(g)
    ev = st["event"]
    coffee = COFFEE_MULT if ev and ev["kind"] == "coffee" else 1
    mult = (PIZZA_MULT if t < st["pizza_until"] else 1) * coffee
    income = 0.0
    for x in st["retainers"]:
        if x["until"] > t:
            income += x["per_s"]
    quiet = g.cash <= 0 and r.wages > income
    out = 0.0
    bug_out = 0.0
    for tr in r.tiers:
        o = tr.out * (eco.QUIET_QUITTING_FACTOR if quiet and tr.paid else 1)
        out += o
        bug_out += o * BUG_RATE.get(tr.tier_id, DEFAULT_BUG_RATE)
    return Speeds(
        rates=r,
        mult=mult,
        quiet=quiet,
        lps=(r.lps_quiet if quiet else r.lps_full) * mult,
        wages=r.wages,
        income=income,
        bugs=bug_out / out if out > 0 else 0,
    )


def net_cash(s: Speeds) -> float:
    """Net cash per second right now (0 while broke: income goes straight to wages)."""
    return 0 if s.quiet else s.income - s.wages


def next_moment(sg: StudioGame, t: float, s: Speeds | None = None) -> float:
    """The next moment after `t` where something happens by itself, or infinity."""
    g, st = sg.game, sg.studio
    s = s or _speeds(g, st, t)
    moments = [st["next_event_at"], st["pizza_until"]]
    if st["event"]:
        moments.append(st["event"]["expires_at"])
    moments += [o["expires_at"] for o in st["board"]]
    moments += [x["until"] for x in st["retainers"]]
    each = s.lps / len(st["jobs"]) if st["jobs"] else 0
    for job in st["jobs"]:
        moments.append(job["due_at"])
        if each > 0:
            moments.append(t + ((job["size"] - job["progress"]) / each) * 1000)
    net = net_cash(s)
    if net < 0 and g.cash > 0:
        moments.append(t + (g.cash / -net) * 1000)
    return min((x for x in moments if x > t), default=math.inf)


def quality_of(job: dict) -> float:
    """1 within tolerance, down to 0.4 at three times the tolerance."""
    allowed = job["tolerance"] * job["size"]
    if job["bugs"] <= allowed:
        return 1
    return max(0.4, 1 - (0.3 * (job["bugs"] - allowed)) / max(allowed, 1e-9))


# ---- what happens on its own -------------------------------------------------------------------


def _deliver(w: _W, t: float) -> None:
    """Ship every job that's done."""
    for job in list(w.st["jobs"]):
        if job["progress"] < job["size"] * (1 - 1e-9):
            continue
        st = w.st
        late = t > job["due_at"]
        early = not late and job["due_at"] - t >= (job["deadline"] * 1000) / 2
        quality = quality_of(job)
        paid = job["payout"] * quality * (LATE_PAY if late else 1 + EARLY_TIP if early else 1)
        if late:
            rep_change = -LATE_REP
        elif quality < BUGGY_QUALITY:
            rep_change = -1
        else:
            rep_change = job["rep"] + (1 if early else 0)
        happy = not late and quality >= 0.9 and not job["rush"]
        roll = rng(f"{w.g.id}:retainer:{job['id']}")()
        retainers = [x for x in st["retainers"] if x["until"] > t]
        signed = happy and roll < RETAINER_CHANCE
        if signed:
            per_s = (job["payout"] * RETAINER_SHARE) / (RETAINER_MS / 1000)
            new = {
                "id": job["id"],
                "client": job["client"],
                "per_s": per_s,
                "until": t + RETAINER_MS,
            }
            retainers = sorted([*retainers, new], key=lambda x: -x["per_s"])[:MAX_RETAINERS]
        st["jobs"] = [j for j in st["jobs"] if j["id"] != job["id"]]
        if st.get("focus") == job["id"]:
            st["focus"] = None
        st["retainers"] = retainers
        st["rep"] = max(0, st["rep"] + rep_change)
        st["delivered"] += 1
        outcome = "late" if late else "early" if early else "on_time"
        _log(
            st,
            {
                "id": job["id"],
                "client": job["client"],
                "title": job["title"],
                "paid": paid,
                "rep": rep_change,
                "outcome": outcome,
                "at": t,
                "quality": quality,
                "retainer": signed,
            },
        )
        w.g = replace(w.g, cash=w.g.cash + paid, total_cash_earned=w.g.total_cash_earned + paid)


def _pick_event(w: _W, roll: float, t: float) -> str:
    """The first event is always pizza; bad ones need a player who's there."""
    st = w.st
    if st["seq"] <= BOARD_SIZE + 2:
        return "pizza"
    has_rush = any(o["rush"] for o in st["board"])
    last_seen = st.get("last_seen")
    here = t - (last_seen if last_seen is not None else -math.inf) < PRESENT_MS
    working = here and eco.rates(w.g).lps_full > 0
    if roll < 0.4:
        return "pizza"
    if roll < 0.62:
        return "pizza" if has_rush else "rush"
    if roll < 0.8:
        return "coffee" if working else "pizza"
    return "outage" if here and st["jobs"] else "pizza"


def _expire(w: _W, ev: dict) -> None:
    """An event ran out: coffee gets fixed by someone else; an ignored outage hurts."""
    w.st["event"] = None
    left = len(ev.get("crawling") or [])
    if ev["kind"] == "outage" and left > 0:
        w.st["rep"] = max(0, w.st["rep"] - OUTAGE_REP)
        for j in w.st["jobs"]:
            j["bugs"] = j["bugs"] + j["size"] * 0.01 * left


def _happen(w: _W, t: float) -> None:
    """Everything that happens at `t`: deliveries, events coming and going, the board."""
    _deliver(w, t)
    ev = w.st["event"]
    if ev and t >= ev["expires_at"]:
        _expire(w, ev)
    w.st["retainers"] = [x for x in w.st["retainers"] if x["until"] > t]
    if t >= w.st["next_event_at"]:
        event_id, r = _next_id(w)
        kind = _pick_event(w, r(), t)
        gap = EVENT_GAP_MS[0] + r() * (EVENT_GAP_MS[1] - EVENT_GAP_MS[0])
        life = (
            COFFEE_MS if kind == "coffee" else OUTAGE_MS if kind == "outage" else EVENT_VISIBLE_MS
        )
        event = {"id": event_id, "kind": kind, "expires_at": t + life, "spot": r()}
        if kind == "coffee":
            event["taps"] = COFFEE_TAPS
        if kind == "outage":
            event["crawling"] = list(range(OUTAGE_BUGS))
        w.st["event"] = event
        w.st["next_event_at"] = t + gap
    _fill_board(w, t)
    _auto_take(w, t)


def plan_fit(sg: StudioGame, offer: dict, t: float) -> tuple[float, str | None]:
    """Taking `offer` now: seconds the team alone needs for it while splitting its time,
    and the title of a running job the split would make late (or None)."""
    return _plan_fit(sg.game, sg.studio, offer, t)


def _plan_fit(g: eco.Game, st: dict, offer: dict, t: float) -> tuple[float, str | None]:
    each = _speeds(g, st, t).lps / (len(st["jobs"]) + 1)
    need = offer["size"] / each if each > 0 else math.inf
    for j in st["jobs"]:
        if j["due_at"] > t and (
            each <= 0 or ((j["size"] - j["progress"]) / each) * 1000 > j["due_at"] - t
        ):
            return need, j["title"]
    return need, None


def _auto_take(w: _W, t: float) -> None:
    """Autopilot: fill free slots with the best-paying jobs the team can finish in time."""
    for _ in range(len(SLOTS_BY_STAGE) + 1):
        st = w.st
        if not st.get("autopilot") or st["delivered"] < AUTOPILOT_AFTER:
            return
        if len(st["jobs"]) >= slots_of(w.g):
            return
        stars = stars_of(st["rep"])
        best, best_rate = None, 0.0
        for o in st["board"]:
            if o["min_stars"] > stars:
                continue
            need, hurts = _plan_fit(w.g, st, o, t)
            if need > o["deadline"] * 0.8 or hurts:
                continue
            rate = o["payout"] / need
            if rate > best_rate:
                best, best_rate = o, rate
        if best is None:
            return
        _accept(w, best["id"], 1, t)


def _focused_job(st: dict) -> dict | None:
    for j in st["jobs"]:
        if j["id"] == st.get("focus"):
            return j
    return st["jobs"][0] if st["jobs"] else None


def _write(w: _W, team: float, clicks: float, team_bugs: float) -> None:
    """`team` lines split evenly over the running jobs, `clicks` lines into the focused job.
    Everything also goes into the bank (for upgrades)."""
    jobs = w.st["jobs"]
    n = len(jobs)
    focus = _focused_job(w.st)
    for job in jobs:
        p, bugs = job["progress"], job["bugs"]
        adds = []
        if n > 0:
            adds.append((team / n, team_bugs))
        if focus is not None and job["id"] == focus["id"]:
            adds.append((clicks, CLICK_BUGS))
        for loc, rate in adds:
            real = min(loc, job["size"] - p)
            if real <= 0:
                continue
            p += real
            bugs += real * rate
        if p != job["progress"]:
            job["progress"], job["bugs"] = p, bugs
    w.g = replace(
        w.g, loc=w.g.loc + team + clicks, total_loc_earned=w.g.total_loc_earned + team + clicks
    )


def settle_studio(sg: StudioGame, now: datetime) -> StudioGame:
    """Bring the studio up to `now`: exact, one constant-rate stretch at a time."""
    w = _W(sg)
    start = to_ms(w.g.last_settled_at)
    now_ms = to_ms(now)
    end = min(max(now_ms, start), start + eco.OFFLINE_CAP_SECONDS * 1000)
    _happen(w, start)
    t = start
    guard = 0
    while t < end and guard < 50_000:
        guard += 1
        s = _speeds(w.g, w.st, t)
        nxt = min(next_moment(StudioGame(w.g, w.st), t, s), end)
        dt = (nxt - t) / 1000
        _write(w, s.lps * dt, 0, s.bugs)
        cash = w.g.cash + net_cash(s) * dt
        if cash < 1e-9:
            cash = 0.0  # the moment payroll runs out lands exactly on zero
        earned = 0 if s.quiet else s.income * dt
        w.g = replace(w.g, cash=cash, total_cash_earned=w.g.total_cash_earned + earned)
        t = nxt
        _happen(w, t)
    # Away longer than the cap: the work stopped at `end`, but the board and the events
    # live in real time, so catch them up to now (expired offers go, the board refills, an
    # overdue event comes). Otherwise the player comes back to offers that are already gone.
    if now_ms > end:
        _happen(w, now_ms)
    # Never backwards, like economy.settle.
    if now_ms > start:
        w.g = replace(w.g, last_settled_at=eco._utc(now))
    return w.done()


# ---- actions (call settle_studio first; each returns a new StudioGame or raises) -------------


def seen(sg: StudioGame, now: datetime) -> StudioGame:
    """The player did something at `now` (bad events only hit a player who's there)."""
    return StudioGame(sg.game, {**sg.studio, "last_seen": to_ms(now)})


def write_code_studio(sg: StudioGame, clicks: int, now: datetime) -> StudioGame:
    """Clicks: LoC into the focused job (and the bank), at today's multiplier. No cash."""
    n = min(max(math.floor(clicks), 0), eco.MAX_CLICKS_PER_REQUEST)
    if n > 0:
        sg = seen(sg, now)
    w = _W(sg)
    t = to_ms(now)
    s = _speeds(w.g, w.st, t)
    _write(w, 0, n * s.rates.loc_per_click * s.mult, 0)
    _happen(w, t)
    return w.done()


def _accept(w: _W, offer_id: str, pitch: float, t: float) -> None:
    st = w.st
    if len(st["jobs"]) >= slots_of(w.g):
        raise eco.GameRuleError("slot_busy", "Every slot is busy. Finish or drop a job first.")
    offer = next((o for o in st["board"] if o["id"] == offer_id), None)
    if offer is None:
        raise eco.GameRuleError("offer_gone", "That offer is gone.", 404)
    if stars_of(st["rep"]) < offer["min_stars"]:
        raise eco.GameRuleError("not_enough_stars", "That client wants a better reputation.")
    m = min(max(pitch, 1), PITCH_MAX)
    if m > offer["patience"] + 1e-9:
        raise eco.GameRuleError("client_walked", "The client walked away.")
    tolerance = offer.get("tolerance")
    st["jobs"].append(
        {
            "id": offer["id"],
            "client": offer["client"],
            "title": offer["title"],
            "size": offer["size"],
            "progress": 0,
            "payout": _js_round(offer["payout"] * m),
            "rep": offer["rep"],
            "deadline": offer["deadline"],
            "due_at": t + offer["deadline"] * 1000,
            "rush": offer["rush"],
            "bugs": 0,
            "tolerance": TOLERANCE if tolerance is None else tolerance,
            "reviewed": False,
        }
    )
    st["board"] = [o for o in st["board"] if o["id"] != offer_id]
    _fill_board(w, t)


def accept_offer(sg: StudioGame, offer_id: str, pitch: float, now: datetime) -> StudioGame:
    """Take an offer at `pitch` × its payout (1 = list price; the Pitch minigame asks more)."""
    w = _W(sg)
    _accept(w, offer_id, pitch, to_ms(now))
    return w.done()


def walk_away(sg: StudioGame, offer_id: str, now: datetime) -> StudioGame:
    """The pitch went too high: the client leaves and the offer is gone."""
    w = _W(sg)
    t = to_ms(now)
    offer = next((o for o in w.st["board"] if o["id"] == offer_id), None)
    if offer is None:
        raise eco.GameRuleError("offer_gone", "That offer is gone.", 404)
    w.st["board"] = [o for o in w.st["board"] if o["id"] != offer_id]
    _log(w.st, _no_pay(offer, 0, "walked", t))
    _fill_board(w, t)
    return w.done()


def _no_pay(item: dict, rep: int, outcome: str, t: float) -> dict:
    return {
        "id": item["id"],
        "client": item["client"],
        "title": item["title"],
        "paid": 0,
        "rep": rep,
        "outcome": outcome,
        "at": t,
    }


def _find_job(st: dict, job_id: str | None) -> dict:
    if job_id:
        job = next((j for j in st["jobs"] if j["id"] == job_id), None)
    else:
        job = _focused_job(st)
    if job is None:
        raise eco.GameRuleError("no_job", "There's no such job.", 404)
    return job


def drop_job(sg: StudioGame, now: datetime, job_id: str | None = None) -> StudioGame:
    """Give up a job (the focused one when `job_id` is None): it costs reputation."""
    w = _W(sg)
    t = to_ms(now)
    job = _find_job(w.st, job_id)
    w.st["jobs"] = [j for j in w.st["jobs"] if j["id"] != job["id"]]
    if w.st.get("focus") == job["id"]:
        w.st["focus"] = None
    w.st["rep"] = max(0, w.st["rep"] - DROP_REP)
    _log(w.st, _no_pay(job, -DROP_REP, "dropped", t))
    _auto_take(w, t)
    return w.done()


def focus_job(sg: StudioGame, job_id: str) -> StudioGame:
    """Send your clicks to this job."""
    w = _W(sg)
    w.st["focus"] = _find_job(w.st, job_id)["id"]
    return w.done()


def review_job(sg: StudioGame, job_id: str, spotted: int, missed: int) -> StudioGame:
    """The code review minigame's result: each bug spotted removes REVIEW_FIX of the job's
    bugs, each wrong pick adds some. Once per job. The browser reports the result, so it
    is clamped to the minigame's three rounds."""
    w = _W(sg)
    job = _find_job(w.st, job_id)
    if job["reviewed"]:
        raise eco.GameRuleError("already_reviewed", "Already reviewed.")
    hit = min(max(math.floor(spotted), 0), 3)
    miss = min(max(math.floor(missed), 0), 3 - hit)
    job["bugs"] = job["bugs"] * math.pow(1 - REVIEW_FIX, hit) + miss * REVIEW_MISS * job["size"]
    job["reviewed"] = True
    return w.done()


def set_autopilot(sg: StudioGame, on: bool, now: datetime) -> StudioGame:
    w = _W(sg)
    if on and w.st["delivered"] < AUTOPILOT_AFTER:
        left = AUTOPILOT_AFTER - w.st["delivered"]
        raise eco.GameRuleError("autopilot_locked", f"Ship {left} more jobs first.")
    w.st["autopilot"] = on
    _auto_take(w, to_ms(now))
    return w.done()


def claim_event(sg: StudioGame, event_id: str, now: datetime, part: int | None = None):
    """Click an event in the room. Pizza and rush: once. Coffee: each tap fixes a bit, the
    last one fixes the machine. Outage: `part` is the bug squashed; the last one brings
    prod back, with a small reward."""
    w = _W(sg)
    t = to_ms(now)
    ev = w.st["event"]
    if not ev or ev["id"] != event_id or t >= ev["expires_at"]:
        raise eco.GameRuleError("event_gone", "Too slow, it's gone.", 404)
    w.st["event"] = None
    kind = ev["kind"]
    if kind == "pizza":
        start = max(t, w.st["pizza_until"])
        w.st["pizza_until"] = min(start + PIZZA_MS, t + 3 * PIZZA_MS)
    elif kind == "rush":
        offer = _make_offer(w, t, True)
        w.st["board"] = [offer, *w.st["board"]]
    elif kind == "coffee":
        taps = (COFFEE_TAPS if ev.get("taps") is None else ev["taps"]) - 1
        if taps > 0:
            w.st["event"] = {**ev, "taps": taps}
    elif kind == "outage":
        before = ev.get("crawling") or []
        crawling = [i for i in before if i != part]
        if len(crawling) == len(before):
            raise eco.GameRuleError("missed", "Missed it.")
        if crawling:
            w.st["event"] = {**ev, "crawling": crawling}
        else:
            w.st["rep"] += 1
    return w.done()


# ---- what the browser gets ---------------------------------------------------------------------


def studio_state(sg: StudioGame) -> dict:
    """The §6 GameState of a contracts game, from a settled game: the classic fields with
    the contracts rates, plus `studio` (the TypeScript `StudioView`)."""
    g, st = sg.game, sg.studio
    now = to_ms(g.last_settled_at)
    base = eco.game_state(g)
    s = _speeds(g, st, now)
    out_by_tier = {tr.tier_id: tr for tr in s.rates.tiers}
    staff = []
    for row in base["staff"]:
        tr = out_by_tier[row["tier_id"]]
        factor = (eco.QUIET_QUITTING_FACTOR if s.quiet and tr.paid else 1) * s.mult
        staff.append({**row, "loc_per_second": tr.out * factor})
    stars = stars_of(st["rep"])
    nxt = next_moment(sg, now, s)
    focus = _focused_job(st)
    jobs = [
        {
            **j,
            "due_in": (j["due_at"] - now) / 1000,
            "quality": quality_of(j),
            "focused": focus is not None and j["id"] == focus["id"],
        }
        for j in st["jobs"]
    ]
    board = []
    for o in st["board"]:
        need, hurts = _plan_fit(g, st, o, now)
        board.append(
            {
                **o,
                "expires_in": (o["expires_at"] - now) / 1000,
                "locked": stars < o["min_stars"],
                "team_need": need if math.isfinite(need) else None,
                "hurts": hurts,
            }
        )
    ev = st["event"]
    event = None
    if ev:
        event = {
            "id": ev["id"],
            "kind": ev["kind"],
            "expires_in": (ev["expires_at"] - now) / 1000,
            "spot": ev["spot"],
        }
        for key in ("taps", "crawling"):
            if key in ev:
                event[key] = ev[key]
    net = net_cash(s)
    return {
        **base,
        "staff": staff,
        "loc_per_click": s.rates.loc_per_click * s.mult,
        "loc_per_second": s.lps,
        "cash_per_second": net or 0.0,  # never -0
        "quiet_quitting": s.quiet,
        "payroll_runs_out_in": g.cash / -net if net < 0 and g.cash > 0 else None,
        "studio": {
            "rep": st["rep"],
            "stars": stars,
            "next_star_rep": STAR_REP[stars] if stars < len(STAR_REP) else None,
            "board": board,
            "jobs": jobs,
            "job": next((j for j in jobs if j["focused"]), None),
            "slots": slots_of(g),
            "retainers": [{**x, "ends_in": (x["until"] - now) / 1000} for x in st["retainers"]],
            "income": s.income,
            "event": event,
            "pizza_in": (st["pizza_until"] - now) / 1000 if st["pizza_until"] > now else None,
            "mult": s.mult,
            "bug_rate": s.bugs,
            "deliveries": st["deliveries"],
            "delivered": st["delivered"],
            "autopilot": bool(st.get("autopilot")),
            "autopilot_in": max(0, AUTOPILOT_AFTER - st["delivered"]),
            "next_change_in": (nxt - now) / 1000 if math.isfinite(nxt) else None,
        },
    }
