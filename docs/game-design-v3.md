# DEVOLUTION v3: Studio Tycoon design

> **Status:** adopted and implemented, 2026-11-26 (option A in §11, ADR-9; spec rev 3). The code is the source of truth for numbers: `frontend/src/game/content.ts` holds every definition and balance value. The first bot pass changed some numbers below; see "Balance after the first bot pass" at the end.

## 0. The game in one paragraph

It is **1 January 2000**. You are one developer in a basement with $2,000. You click **WRITE CODE** and take small client **contracts** for quick cash. Cash hires a team, and the team writes code for you while you fix **bugs** in a short code-quiz minigame. Once you can afford to wait for your money, you build your **own apps**: pick a size, a genre and a topic, platforms, features and a business model, and publish. A good app earns money for months or years, then fades, so you build the next one. The calendar never stops: the iPhone arrives in 2008 and opens mobile platforms, a parody Facebook launches in February 2004 and fights you for the same users, and the market panel tells you what is hot and what is crowded. The studio grows from a basement to an orbital HQ; the founder does not. The Night Shift tone stays.

**Pillars**

1. **Decisions over clicks.** Clicking still helps early and in bug fights, but the game is won by what you build, when, and for which market.
2. **Two currencies, two jobs.** Lines of code (LOC) are effort; money ($) is progress. You never buy upgrades with LOC, and you never pay for a project with money.
3. **The calendar is a character.** Real tech history decides what you can build, what sells, and who you compete with.
4. **Every number is explained.** Before you publish, the game says how much each choice (synergy, bugs, platforms, trend) adds or costs.

## 1. Time

| Rule | Value |
|---|---|
| Start date | Mon 1 Jan 2000 |
| Speed | 1 in-game day = **1.5 real seconds** → 1 month = 45 s, 1 year = 9 min (#151; was 2 s, 12 min) |
| Real history ends | about 2025 (≈ 3.75 h of play). After that the timeline turns speculative (quantum, aliens, the Singularity) and the end game runs to 2050. |
| Pause | The player can pause (space bar). Modals (app wizard, bug quiz) do **not** pause time; that is part of the pressure. |
| Closed tab | **Time stops.** The calendar is the core of the game; an 8-hour absence would skip 40 years and kill every app. On return, a short "while you were away" note is shown only if a month boundary was mid-way. The old 8 h offline settle is removed. |
| Ticks | The rules are pure functions of `(save, elapsed days)`. A game year is 9 real minutes. Salaries run on the 1st of each month, market data refreshes monthly, contract offers refresh every 10 days. |

## 2. The two currencies

### 2.1 Lines of code (LOC): production

- **Made by:** clicking WRITE CODE (`loc_per_click`) and the team's passive output (`loc_per_second`).
- **Spent on:** active projects (contracts and apps). Nothing else.
- **Flow rule:** while at least one project is active, all LOC flows straight into projects: clicks and team output are split between active projects by each project's **priority** slider (Pause 0, Low 1, Normal 2, High 3 = its weight; a project that fills up passes its share on). If every active project is paused, LOC goes to the bank. When no project is active, LOC piles up in the **LOC bank**, and the player can pour the bank into a project with one click. The bank never decays. This makes LOC a currency you can save up (for example, bank LOC while you wait for an R&D unlock, then dump it into a big app) without letting the team idle.

### 2.2 Money ($): progression

- **Earned from:** delivered contracts (one lump sum) and published apps (continuous income, shown per month).
- **Spent on:** hiring, monthly salaries, R&D unlocks, QA, DevOps, office and hardware upgrades, office moves.
- **Salaries** are charged on the 1st of every month (sum of role salary × headcount). If cash cannot cover payroll, the team goes **on strike**: team output drops to 25% until cash is back above zero (the old "quiet quitting" badge art fits). Money can go negative only through salaries. This is the pressure that keeps contracts useful all game.
- **Firing** is allowed and refunds nothing.

## 3. Team

### 3.1 Roles

Roles are counted, not individuals (you hire "12 Junior Devs"), so the milestone upgrades in §7.2 work. Every existing tier sprite and portrait maps to a role. *(Playtest, #111: QA Tester and AI Debugger were dropped as roles: they wrote no code and never appeared in the room. QA Speed I–III and the AI Debugger R&D upgrade, §7.1, do their job.)*

| Role | Unlocks | Hire $ | Salary $/mo | LOC/s | Bug rate ×| Auto-fix s/bug | Notes |
|---|---|---:|---:|---:|---:|---:|---|
| You (founder) | start | – | – | click 4 | 1.0 | 30 | Clicks only. Max 1. |
| Intern | start | 500 | 300 | 2 | 1.8 | 60 | Cheap and sloppy. |
| Junior Dev | start | 2,000 | 1,500 | 6 | 1.2 | 45 | The backbone of year 1. |
| Senior Dev | Level 3 | 12,000 | 6,000 | 25 | 0.5 | 25 | Clean code. |
| Offshore Dev Farm | 2004 | 40,000 | 18,000 | 80 | 1.5 | 40 | Fast, buggy. |
| Scrum Team | 2008 | 120,000 | 45,000 | 200 | 0.7 | 30 | The first one adds a project slot. |
| AI Copilot | Jun 2021 | 300,000 | 20,000 | 600 | 1.3 | 20 | |
| Agent Swarm | 2025 | 2M | 80,000 | 2,500 | 1.0 | 10 | |
| Quantum Farm | 2032 | 10M | 300,000 | 12,000 | 0.3 | 8 | Speculative era starts. |
| Alien Contractor | 2040 | 60M | 1.5M | 60,000 | 0.2 | 6 | |
| Singularity | 2048 | 400M | 0 | 400,000 | 0.05 | 2 | Max 1. |
| Mike | Achievement "The Last Commit" | – | – | – | 0 | – | Max 1. Leans on a pillar. Does nothing. Ending flavour. |

- **Hire price** grows ×1.12 per owned unit of the same role *(tune)*; salaries do not grow.
- **Bug rate ×** scales the bug count of projects by the team's LOC-weighted average (§4.1). A team of interns ships buggier apps than a team of seniors.
- **Auto-fix s/bug** only matters once QA Automation is bought (§4.3).

### 3.2 Offices (desks, remote seats and project slots)

The five existing stage backgrounds become offices. Moving is an office upgrade (§7.4).

*(Changed after the playtest, #111.)* Each office has **desks** and **remote seats**. Anyone you hire sits at a free desk and writes at full speed, whatever their role; once the desks are full, new hires work from home at **50%** (`remote_output`) and show on the wall TV. When both are full, you have to move. Desks go to the people who write the most LOC/s per person (ties by role order), so working from home costs as little as possible. The founder takes neither.

| Office | Cost | Gate | Desks | Remote | Project slots |
|---|---:|---|---:|---:|---:|
| Basement | – | start | 0 | 3 | 1 |
| Garage | 8,000 | – | 4 | 8 | 1 |
| Coworking Space | 80,000 | mid-2001 | 10 | 30 | 2 |
| Tech Campus | 2M | 2006 | 24 | 120 | 3 |
| Orbital HQ | 300M | 2035 | 60 | ∞ | 4 |

The basement has no desks on purpose: your first hires dial in, and the garage is the first place people move in. The room draws the desks it has spots for (garage 4, coworking 6, campus 11, orbital 13) and tags the rest "+N".

## 4. Projects, bugs and QA

A **project** is a contract or an app in development. It has `loc_required`, `loc_done`, `bugs_total`, the bugs spawned so far, and the bugs fixed.

### 4.1 Bug count

`bugs_total = round(base × platform_add × feature_add × team_bug_rate × devops_mult)`, minimum 1.

- `base`: contract small 1–2, medium 3–6, large 8–15 (rolled when the offer is made, shown on the card); app small 2–4, medium 5–10, large 12–24.
- `platform_add`, `feature_add`: per extra platform and per feature (§5.3).
- `team_bug_rate`: LOC-weighted average of the active team's bug rate × (fixed when the project starts, so hiring interns mid-project does not change it).
- `devops_mult`: product of DevOps upgrades (§7.3), floor 0.35.

### 4.2 When bugs appear

Bug *i* of *n* spawns when progress crosses `i / (n + 1)`, with ±5% seeded jitter. So every bug has appeared before LOC reaches 100%, and a project at 100% with open bugs is clearly "waiting on QA". Bugs show as little crawling sprites on the project card and on the developer desks in the scene. Click one to fight it.

### 4.3 Fixing bugs

**Manual (the minigame).** Clicking a bug opens a quiz card with a 20-second timer. Three question types:

| Type | The card shows | The player picks |
|---|---|---|
| Fix the error | An error (`TypeError: Cannot read properties of undefined (reading 'name')`) and the failing line | Which of 3 lines fixes it |
| Safe execution | 3 lines of code | The one that runs without throwing |
| Predict the output | A short snippet and an expected output | Which of 3 variants prints it |

- Correct: the bug dies. A streak of 3 correct answers fixes one extra bug for free.
- Wrong or timeout: the bug stays and can't be retried for 10 s, and a new question is drawn next time.
- The language follows the era: PHP and Java in the early 2000s, JavaScript and Python later, TypeScript and Rust after 2015, "prompting" jokes after 2023. The questions are content in catalog (§10), so the editor page can add more.
- An active player clears a bug in about 5 s. That is the reward for playing actively.

**Automatic.** Buying **QA Automation** (R&D, §7.1) lets the team fix bugs in the background:

`auto_fix_interval = fastest auto-fix time among owned roles (the founder: 30 s) × QA speed upgrades × AI Debugger`, floor 3 s.

With only Junior Devs that is one bug every 45 s (the founder's 30 s is faster); QA Speed I–III make it shorter, and the AI Debugger upgrade (2023, ×0.4) cuts it by 60%. Auto-fix works on the open-bug project with the highest priority first. It is always slower than an active player, as the brief asks, but it means a player who designs apps instead of quizzing still ships.

**Bug duty (Team window).** Off / 25% / 50% / 75% / All: while bugs are open, that share of every role fixes bugs instead of writing code; when none are open, everyone codes again. Each person on duty fixes one bug every `fix_seconds` of their role (remote staff at `remote_output`), so it grows with the team: `bugs/s = share × Σ people / fix_seconds × speed`, where speed is ×0.5 before QA Automation and `1 / (QA speed upgrades × AI Debugger)` after it, ×`strike_factor` on strike. When bugs are open but no project can take code (all written, or the rest paused), the whole team is on duty, instead of the LOC piling up in the bank. Bug duty and the auto-fixer add up and work in the same order (highest priority first); a finished project with bugs shows when the team will have fixed them.

### 4.4 Shipping with open bugs

The player may deliver a contract or publish an app with open bugs. The confirm dialog says what it costs, in plain words, before the click:

- **Contract:** −15% payout per open bug (floor 25% of the offer) and half the XP. "The client will pay $3,400 instead of $4,000 because of 1 open bug."
- **App:** every open bug multiplies sales by 0.88 (floor 0.3), takes 0.4 off the review score, and shortens the lifespan by 5%. "Shipping with 3 open bugs: about −32% sales, review −1.2, and players will stop using it sooner."

## 5. Contracts (lump-sum income)

### 5.1 The board

- 3 offers at a time (4 from Coworking Space). One offer is replaced every 10 in-game days; an offer stays at most 30 days.
- Each card shows the client, the job, the tier, LOC required, bugs, payout, and the deadline.
- Tiers unlock with studio level: Small from the start, Medium at level 3, Large at level 7.
- Accepting a contract takes a project slot. Cancelling it costs nothing but the work.
- **Deadline:** 2 × the target time. Delivering late pays 70%. There is no client reputation system; keep it simple.
- The **first** contract is scripted (the bakery landing page) and kept out of the random pool, so the tutorial can point at it.

### 5.2 Client pool (content, catalog)

| Tier | Examples |
|---|---|
| Small | Fix a broken CSS layout on a local blog · Write an email validation script · Landing page for a neighbourhood bakery · Contact form for a dentist · Guestbook for a band site · Excel macro for a garage's invoices |
| Medium | E-commerce store for a regional clothing brand · Migrate a company's customer database to SQL · Internal employee scheduling portal · Booking system for a hotel chain · School grade portal |
| Large | Mobile banking backend for a national bank · Real-time logistics tracker for a shipping giant · Government tax-filing portal · Hospital records system · Airline check-in platform |

Templates carry an earliest year (no "mobile banking backend" in 2001, no "Y2K audit" after 2000) so the board feels like the era.

### 5.3 Payout scaling

When an offer is generated:

```
capacity      = team LOC/s (with multipliers) + 1.5 × loc_per_click     # "employee + click output"
loc_required  = max(floor_loc[tier], capacity × target_seconds[tier] × rand(0.8, 1.2))
payout        = loc_required × rate(year) × premium[tier]
rate(year)    = $1.00 per LOC × 1.07^(year − 2000)                     # 2015 pays ≈ 2.8× 2000
```

| Tier | target_seconds | floor_loc | premium | Base bugs |
|---|---:|---:|---:|---|
| Small | 45 (≈ 3 weeks) | 150 | 1.0 | 1–2 |
| Medium | 150 (≈ 2.5 months) | 2,000 | 1.2 | 3–6 |
| Large | 420 (≈ 7 months) | 25,000 | 1.5 | 8–15 |

Because LOC scales with capacity, a contract always takes about the same real time at any stage, and the payout grows with the studio. Contracts give XP too (small 10, medium 30, large 80).

## 6. Custom apps (passive income)

### 6.1 The app wizard

Five steps, one screen each, with a live summary on the side (LOC, bugs, development time at current speed, lifespan, expected review range):

1. **Size**
2. **Genre + Topic**
3. **Platforms**
4. **Features** (up to the size's slot cap)
5. **Monetization**, then name it and start.

### 6.2 Size

| Size | Base LOC (2000) | At least (studio output) | Feature slots | Base bugs | Lifespan | ROI (now) | XP |
|---|---:|---:|---:|---|---|---:|---:|
| Small | 2,500 | 60 s | 2 | 2–4 | 3–6 months | 1.3 | 1 |
| Medium | 15,000 | 240 s | 5 | 5–10 | 12–24 months | 1.6 | 12 |
| Large | 80,000 | 600 s | 10 | 12–24 | 36–60 months | 1.9 | 40 |

- `base LOC × 1.08^(year − 2000)`: software gets bigger over time.
- **Apps grow with the studio** (#150): the base is `max(base LOC for the year, studioCapacity × target_seconds)`, where `studioCapacity` is what contracts size themselves to (the team's LOC/s plus 1.5 clicks a second). Early on the fixed size wins; once the team writes more than that in a minute (small), 4 minutes (medium) or 10 minutes (large), the app grows with it, and so does its revenue. Bugs don't grow. The base is fixed on the project when it starts (`base_loc`) and kept on the published app.
- Medium unlocks at level 2, Large at level 6.
- **ROI target:** an average app (review 5) earns `ROI × LOC cost × rate(year)` over its whole life. A contract pays `1.0–1.5 × LOC × rate`, immediately. So apps beat contracts in the long run but make you wait; contracts stay the answer when payroll is due. This is the one balance lever that keeps the two paths honest.
- Lifespan is rolled within the range and stretched up to +25% by a high review score.

### 6.3 Genres and topics

**Genres (10):** Project Manager, Word Processor, Spreadsheet, Team Chat, Accounting Software, Video Game, Social Media, Dating App, Delivery App, Fitness Tracker.
**Topics (9):** Healthcare, Finance, Education, E-Sports, Travel, Real Estate, Music, Food, Cars.

**Synergy matrix** (++ ×1.4, + ×1.15, o ×1.0, − ×0.75, −− ×0.5):

| Genre \ Topic | Health | Finance | Edu | E-Sports | Travel | Real Est. | Music | Food | Cars |
|---|---|---|---|---|---|---|---|---|---|
| Project Manager | o | + | + | − | o | + | − | − | o |
| Word Processor | o | o | ++ | −− | − | + | − | − | − |
| Spreadsheet | + | ++ | + | − | − | + | −− | − | o |
| Team Chat | o | − | + | ++ | + | o | + | o | − |
| Accounting | + | ++ | o | −− | − | ++ | − | o | −− |
| Video Game | − | − | + | ++ | o | − | ++ | o | ++ |
| Social Media | − | −− | ++ | + | ++ | − | ++ | + | o |
| Dating App | − | −− | − | o | + | − | + | ++ | o |
| Delivery App | + | −− | −− | − | o | − | − | ++ | + |
| Fitness Tracker | ++ | − | o | + | + | −− | + | + | − |

**Discovery:** a pair's synergy shows as "?" until you publish it once or buy **Market Research** for that genre (cheap R&D). This is the Game Dev Tycoon "learn the market" hook and gives app experience a purpose.

**Genre popularity by era** multiplies sales (data table in catalog, one value per genre per year, interpolated). The shape:

| Genre | 2000 | 2005 | 2010 | 2015 | 2020 | 2025 |
|---|---|---|---|---|---|---|
| Word Processor | 1.3 | 1.1 | 0.9 | 0.7 | 0.6 | 0.6 |
| Spreadsheet | 1.2 | 1.1 | 1.0 | 0.9 | 0.9 | 0.9 |
| Accounting | 1.1 | 1.1 | 1.0 | 1.0 | 1.0 | 1.0 |
| Video Game | 1.0 | 1.1 | 1.2 | 1.3 | 1.4 | 1.4 |
| Project Manager | 0.7 | 0.9 | 1.1 | 1.2 | 1.2 | 1.1 |
| Social Media | 0.4 | 1.2 | 1.5 | 1.3 | 1.1 | 1.0 |
| Team Chat | 0.8 | 0.9 | 0.9 | 1.3 | 1.5 | 1.2 |
| Dating App | 0.6 | 0.8 | 1.0 | 1.4 | 1.2 | 1.0 |
| Delivery App | – | – | 0.8 | 1.4 | 1.6 | 1.1 |
| Fitness Tracker | – | – | 1.0 | 1.3 | 1.3 | 1.1 |

### 6.4 Platforms

| Platform | Available | Notes | Reach in 2000 / 2008 / 2015 / 2022 |
|---|---|---|---|
| Windows | start | | 1.00 / 0.90 / 0.70 / 0.60 |
| Web | start | | 0.40 / 0.80 / 0.90 / 1.00 |
| Mac | 2000, R&D | | 0.15 / 0.25 / 0.30 / 0.30 |
| Linux | 2000, R&D | Tiny, cheap: +15% LOC instead of +35%. | 0.05 / 0.05 / 0.06 / 0.06 |
| Game Console | 2000, R&D | Video Game only. | 0.60 / 0.70 / 0.70 / 0.70 |
| iOS | Jul 2008 | | – / 0.20 / 1.00 / 1.10 |
| Android | Oct 2008 | | – / 0.05 / 1.10 / 1.20 |
| Windows Phone | Oct 2010 – Dec 2017 | Retires: apps on it lose that reach. | – / – / 0.10 / – |
| Smart TV | 2012 | Video Game, Music topic. | – / – / 0.20 / 0.30 |
| Smartwatch | Apr 2015 | Fitness ×2 here. | – / – / 0.15 / 0.30 |
| VR Headset | Mar 2016 | Video Game, Fitness. | – / – / 0.05 / 0.15 |

- `reach = Σ chosen platforms' reach(year)` (interpolated per month).
- Every platform except the priciest one: **+35% LOC** (so the order you pick them in doesn't matter) and **+2 / +4 / +6 bugs** (small / medium / large).
- **Requirements:** after 2010, Delivery, Dating and Fitness apps with no mobile platform (iOS, Android, Windows Phone, Smartwatch) sell ×0.4. The wizard warns.
- The lesson the table teaches by itself: Mac in 2003 (reach 0.2 for +35% LOC) is a weak buy; iOS in 2012 is a great one.

### 6.5 Features

Each feature adds LOC, bugs, and appeal that depends on the genre. Fit: Great +12%, Good +6%, Neutral 0, Bad −8% (`FIT` in `apps.ts`). Feature score = `1 + Σ fit`. Once the genre's fits are known, the wizard shows each feature as "Great +12%", "Good +6%", "Neutral fit" or "Bad −8%" next to the code it adds and the revenue that code earns back. A feature's code earns `FEATURE_PAYBACK` = 1.25× what a line of the base app earns (`codeValue` in `apps.ts`, mirrored in `saves.py`), so every Neutral, Good or Great feature raises the app's money, and fit comes on top. A Bad-fit feature's code earns nothing.

| Feature | Unlocks | LOC + | Bugs + | Great for | Bad for |
|---|---|---:|---:|---|---|
| User Accounts | start | 6% | 1 | Social, Dating, Chat | |
| Search | start | 5% | 0 | Word Proc., Spreadsheet, PM | |
| Export to PDF | start | 4% | 0 | Word Proc., Spreadsheet, Accounting | Video Game, Dating |
| Offline Mode | start | 8% | 1 | Word Proc., Video Game, Fitness | Social, Chat |
| Multiplayer | 2001 | 15% | 2 | Video Game, Chat | Accounting |
| Localization | 2005 | 8% | 1 | (Good for all) | |
| Real-time Collaboration | 2006 | 15% | 2 | PM, Word Proc., Spreadsheet | Dating |
| Cloud Sync | 2007 | 10% | 1 | Word Proc., Spreadsheet, PM, Fitness | |
| Social Login | 2008 | 5% | 1 | Social, Dating, Video Game | Accounting |
| In-app Payments | 2009 | 10% | 2 | Delivery, Dating, Video Game | Word Proc. |
| Push Notifications | 2009 | 6% | 1 | Chat, Social, Delivery, Dating | Word Proc., Spreadsheet |
| GPS & Maps | 2009 | 10% | 1 | Delivery, Fitness, Dating | Spreadsheet |
| Leaderboards | 2010 | 5% | 1 | Video Game, Fitness | Accounting, Dating |
| Accessibility | 2010 | 6% | 0 | (Good for all; Great with Healthcare, Education) | |
| Two-Factor Security | 2011 | 6% | 1 | Accounting, PM, Chat | Video Game |
| Analytics Dashboard | 2012 | 8% | 1 | PM, Accounting, Spreadsheet, Fitness | Dating |
| Voice Assistant | 2014 | 12% | 2 | Delivery, Fitness | Video Game |
| AR Mode | 2017 | 18% | 3 | Video Game, Fitness | Accounting, Spreadsheet |
| Dark Mode | 2019 | 3% | 0 | (Good for all) | |
| AI Assistant | Dec 2022 | 15% | 3 | (Good for all; trending 2023–2026) | |

**Expected features:** from a set year, apps without a feature that "everyone has" lose **15% each** (the `missing_expected` multiplier is 0.85). The first ten expectations begin in the early 2000s: User Accounts (2002), Multiplayer (2003, games and chat), Search (2003, office apps), Export to PDF and Offline Mode (2004), Localization (2007), Real-time Collaboration (2008), Cloud Sync (2014), Two-Factor for Accounting, Project Manager and Spreadsheet (2016), and Dark Mode (2021). The market panel lists a must-have only once the feature is out (it can be bought in R&D) and at most 2 years before it is expected, and only when it applies to every app or to a genre you own (`mustHaves()` in `market.ts`). The wizard names each missing must-have and tags it in the feature list; the news ticker announces the month each expectation starts.

All features beyond the starting four are R&D unlocks gated by studio level and price; their release year only decides when the market starts to expect them.

### 6.6 Monetization

| Model | Shape of income | Genre fit (P / S / A per genre below) | Era and topic rules |
|---|---|---|---|
| Paid upfront | 35% of lifetime revenue as a **launch-week lump**, the rest decays fast (`e^(−t/0.07)`: 76% of it by a tenth of the lifespan, 99% by a third). Lifetime is **×0.7** (`paid_lifetime`) against the same app sold another way: the fastest money, the least in total | | |
| Subscription | Ramps up to 25% of the lifespan, plateaus, tapers over the last 30% | | ×0.7 before 2008 ("nobody rents software yet"), ×1.15 from 2012 |
| Ad-supported | Same shape as subscription; reach counts as for the other models (the `reach^1.3` idea is not in this build) | | ×0.6 with Healthcare or Finance topic; ×0.8 before 2004 |

Fit by genre (++ ×1.3, + ×1.1, o ×1.0, − ×0.75, −− ×0.5):

| Genre | Paid | Subscription | Ads |
|---|---|---|---|
| Project Manager | − | ++ | −− |
| Word Processor | ++ | + | − |
| Spreadsheet | ++ | + | −− |
| Team Chat | − | ++ | o |
| Accounting | ++ | + | −− |
| Video Game | ++ | o | + |
| Social Media | −− | − | ++ |
| Dating App | − | ++ | + |
| Delivery App | −− | ++ | o |
| Fitness Tracker | o | ++ | o |

### 6.7 Review score and revenue

At publish, the game computes one number, **appeal**, and turns it into a review score and a revenue curve. All factors are shown in a breakdown on the publish screen and on the app's page afterwards.

```
appeal = synergy × feature_score × monetization_fit × genre_popularity(year)
       × trend × bug_penalty × platform_requirements × expected_features

review = clamp(1, 10, 5 + 4 × log2(appeal) − 0.4 × open_bugs)      # appeal 1.0 → 5/10, 2.0 → 9/10

lifetime_revenue = base_LOC(size, year) × code_value × rate(year) × ROI[size]
                 × appeal × reach

code_value = 1 + 1.25 × Σ feature_LOC% (features that aren't a Bad fit) # +6% code → +7.5% revenue
```

`competition_share` (§8.2) is applied as the money comes in, month by month, and to the paid launch week; the publish screen shows today's value next to the lifetime estimate. A platform that retires (Windows Phone) takes its share of the launch reach with it, and an app built only for retired platforms can't launch.

Platform LOC extras are *not* in `base_LOC`, so extra platforms only pay when their reach beats their cost. Feature LOC pays through `code_value` (each feature line earns 1.25× a base line, a Bad fit's nothing), and fit adds or takes appeal on top.

**Revenue over time.** Income per in-game day = `lifetime_revenue × shape(model, t / lifespan) × fluctuation(month)`:

1. **Launch surge:** paid apps take their launch-week lump; subscription and ad apps start at about 30% of peak and climb.
2. **Market fluctuation:** `fluctuation = 1 + seasonal(genre, topic, month) + 0.12 × noise(seed, app, month) + trend/rival effects`. Seasonal: Video Game December +40%, Fitness January +50%, Travel July–August +30%, Education September +30%, Accounting and Finance March–April +40% (tax season).
3. **Decay and sunset:** income tapers over the last 30% of the lifespan and stops at its end. The app moves to "Sunset" in the portfolio.

**Version 2.0 (sequels):** a published app can get a sequel with the same genre and topic. +20% appeal if the original scored 7 or more, −20% if it ships less than 12 months after the original, and its revenue curve starts at 60% of its peak (returning users) instead of 30%.

### 6.8 App experience and studio level

Publishing gives XP: `50 × size (1/12/35) × review / 5` (was 1/3/8 until apps grew with the studio, #150). Contracts give 10/30/80. Levels 1–20; level L needs `xp_base × (L − 1)^xp_power` XP (`50 × (L − 1)^2.02`: L2 about 50, L3 about 203, L4 about 464, L5 about 825, L7 about 1,866, L10 about 4,200, L20 about 19,100; was 40 × (L − 1)^2.2 before #151). With the faster calendar (1.5 s a day, #151) and the early-2000s must-have penalty, the balance bot reaches its first medium app at 15.0 min (active) and about 39.5 min (casual), and the casual bot reaches level 20 in the 150–200 minute target window. **Trade-off:** #151 asks for at most 20 minutes without an unlock, but the bot earns XP in lumps (a large app at once), so levels often arrive several at a time; the current curve keeps the longest simulated wait to about 32 minutes while level 20 stays in the target window. Removing the remaining long waits needs a change to how XP is earned (smaller, steadier amounts), not just another curve; that is left for the next balance pass.

**The studio level is the main gate** (playtest 2026-11-27: "locked by level more than locked by date"). Every role, office, upgrade and R&D unlock has a `level`, and the level plus the price is the only gate: nothing waits for a date (playtest 2026-11-27: "some things are blocked by time"). The `year` on a definition is history for the market: popularity, must-haves, a platform's reach (bought before release, it reaches what it did at release) and discontinued platforms (Windows Phone from 2018). AI-era and sci-fi roles, the Orbital HQ and AR Glasses open at levels 11-19, so levels past 10 still open something. Whole parts of the game open at `balance.system_levels`, so a new player meets them one at a time:

| Level | Title | Opens |
|---|---|---|
| 1 | Freelancer | Contracts (Small), office upgrades (keyboard, mouse), Team (Intern, Junior Dev) after 3 contracts delivered by hand |
| 2 | Side Project | **Apps** (Small), the Garage, Dual Monitors, Espresso Machine |
| 3 | Studio | **R&D** (first genres, topics, platforms, Multiplayer), Medium contracts, Senior Dev |
| 4 | Indie | Medium apps, QA Automation, **Market** and Market Research, Fiber Internet, Ergonomic Chairs |
| 5 | Agency | **DevOps** (Version Control, Design Patterns, Unit Tests), Version 2.0 sequels, Coworking Space, mobile platforms and most 2007–2010 features (still on their dates) |
| 6 | Scale-up | Large apps, **Training**, Reverse Proxy, CI/CD, Offshore Dev Farm |
| 7 | Enterprise | Large contracts, Load Balancer, Tech Campus, Scrum Team |
| 8–10 | Legacy Vendor, Too Big to Fail, Antitrust Case | Containerization, Automated Code Review, Kubernetes, Observability, the AI and speculative roles, Orbital HQ |
| 8+ | | One extra discount on R&D per level (−3%) |

**The opening is played by hand** (playtest 2026-11-28: "i don't love how the game starts and immediately tells you to hire an intern… it needs to be way more guided"). Prof. Borja coaches it one step at a time: take the bakery job, write it with Space, fix its bug, deliver it, buy the Mechanical Keyboard, then two more contracts alone. Only then does Team open, with the Intern alone in it; after the first hire the rest of the screen (greyed level tabs, Move office) appears and Borja walks in with his impossible assignment. Hiring before the third delivery is a rule (`HIRE_AFTER_CONTRACTS`), checked by progression too. The level 2 XP (40) is one contract past the opening, so New App opens right after the first hire's next job.

The numbers are data: `system_levels`, `level_titles`, `xp_base`/`xp_power` and each definition's `level` (`content.ts`, catalog).

## 7. Upgrades (all bought with money)

Every upgrade is a catalog row with an effect type, so the editor page can rebalance them. Costs are *(tune)*.

### 7.1 R&D and capability unlocks

| Upgrade | Cost | Gate | Effect |
|---|---:|---|---|
| Genre: Project Manager | 4,000 | – | unlock genre |
| Genre: Team Chat | 15,000 | 2003 | unlock genre |
| Genre: Social Media | 40,000 | 2003 | unlock genre |
| Genre: Dating App | 30,000 | 2003 | unlock genre |
| Genre: Fitness Tracker | 120,000 | 2009 | unlock genre |
| Genre: Delivery App | 200,000 | 2010 | unlock genre |
| Topics (Healthcare, E-Sports, Travel, Real Estate, Cars) | 3,000–60,000 | E-Sports 2002 | unlock topic |
| Platforms (Mac, Linux, Console, iOS, Android, …) | 5,000–1M | release date | unlock platform |
| Features (each beyond the starting four) | 2,000–400,000 | release year | unlock feature |
| Market Research: <genre> | 2,500 | Level 4 (Market) | reveal that genre's synergy row |
| **QA Automation** | 20,000 | Level 4 | team auto-fixes bugs (§4.3) |
| QA speed I / II / III | 50k / 400k / 4M | QA Automation | auto-fix interval ×0.8 each |
| AI Debugger *(was a role, #111)* | 500k | 2023, QA Automation | auto-fix interval ×0.4 |

Starting unlocks: genres Word Processor, Spreadsheet, Accounting Software, Video Game; topics Finance, Education, Music, Food; platforms Windows, Web; features User Accounts, Search, Export to PDF, Offline Mode.

### 7.2 Employee milestone training

For every LOC-writing role, owning **4 / 12 / 30 / 60** of it unlocks a one-time training upgrade: **×1.25 / ×1.5 / ×1.5 / ×2** LOC/s for that role. Cost = 10× / 40× / 150× / 600× the role's base hire price. (The ids keep the first thresholds, `train-<role>-10/25/50/100`, so saves keep what they own.) Names per role keep the tone ("Intern: Learns Git", "Junior Dev: Reads the Docs", "Senior Dev: Stops Arguing About Tabs", …).

### 7.3 DevOps and architecture (global)

| Upgrade | Cost | Gate | Effect |
|---|---:|---|---|
| Version Control | 3,000 | – | bugs ×0.9 |
| Design Patterns | 12,000 | – | team LOC/s ×1.10 |
| Unit Tests | 25,000 | 2002 | bugs ×0.85 |
| CI/CD Pipeline | 90,000 | 2006 | bugs ×0.85, auto-fix ×0.9 |
| Reverse Proxy | 150,000 | 2004 | app revenue ×1.05 (fewer outages) |
| Load Balancer | 400,000 | 2006 | app revenue ×1.08 |
| Containerization | 1.2M | 2013 | team LOC/s ×1.15, extra platform LOC +35% → +25% |
| Automated Code Review | 5M | 2016 | bugs ×0.8 |
| Kubernetes | 15M | 2015 | team LOC/s ×1.2 |
| Observability Stack | 40M | 2018 | app lifespan ×1.1 |

### 7.4 Office and hardware

| Upgrade | Cost | Effect |
|---|---:|---|
| Mechanical Keyboard | 300 | +2 LOC/click |
| Ergonomic Mouse | 900 | LOC/click ×1.5 |
| Dual Monitors | 4,000 | team LOC/s ×1.05, LOC/click ×1.5 |
| Espresso Machine | 10,000 | team LOC/s ×1.08 |
| Fiber Internet | 25,000 (2005) | team LOC/s ×1.10 |
| Ergonomic Chairs | 60,000 | team LOC/s ×1.10 |
| Ultrawide Setup | 150,000 (2012) | LOC/click ×2, team ×1.05 |
| Office moves | §3.2 | desks, remote seats, project slots |

The existing prop sprites (mech keyboard, second monitor, standing desk, rack, neon, …) are reused for these; every purchase still changes the room.

### 7.5 Milestones and achievements

Achievements give a one-time unlock or cash, and a line in the log.

| Achievement | Condition | Reward |
|---|---|---|
| Hello, World | Deliver the first contract | – |
| Shipped It | Publish the first app | Market Research for that genre |
| Killer App | An app reviews 9+ | +5% appeal on the next app |
| Recurring Revenue | Earn $50,000 from subscription apps | +$10,000 |
| Ad Empire | Earn $1M from ad apps | – |
| Zero Bugs | Ship 5 apps with 0 open bugs | bugs ×0.95 |
| Bug Hunter | Fix 100 bugs by hand | – |
| Giant Slayer | An app still on sale beats a rival's market share (§8.2) | – |
| Survived the Crash | Solvent on the morning of 1 Jan 2003, after payroll | – |
| The Last Commit | Own a Singularity | Mike |

## 8. Time and real-world competition

### 8.1 Historical rivals

Rivals are **parody names** of real products (the Game Dev Tycoon approach): obvious to the player, no trademarks in the game. Each launches on its historical date with a genre, topic, quality (1–10) and strength (how much of its segment it takes). This table is catalog content.

| Date | Rival (parody of) | Genre + Topic | Quality |
|---|---|---|---|
| 2000-01 | Orifice 2000 (MS Office) | Word Processor + Education; Spreadsheet + Finance | 7 |
| 2000-01 | QuickerBooks (QuickBooks) | Accounting + Finance | 7 |
| 2003-08 | OurSpace (MySpace) | Social Media + Music | 6 |
| 2003-08 | Skipe (Skype) | Team Chat + Travel | 7 |
| 2004-02 | Facelog (Facebook) | Social Media + Education | 9 |
| 2004-02 | Basecramp (Basecamp) | Project Manager + Real Estate | 6 |
| 2004-11 | Realm of Warcrime (World of Warcraft) | Video Game + E-Sports | 9 |
| 2006-03 | Chirpr (Twitter) | Social Media + Music | 7 |
| 2006-06 | Goggle Sheets (Google Docs) | Spreadsheet + Education | 8 |
| 2009-05 | FitBlip (Fitbit) | Fitness Tracker + Healthcare | 7 |
| 2009-10 | League of Ledgers (League of Legends) | Video Game + E-Sports | 8 |
| 2010-06 | Ubr (Uber) | Delivery App + Cars | 8 |
| 2010-10 | InstaGlam (Instagram) | Social Media + Travel | 8 |
| 2011-06 | Glitch (Twitch) | Social Media + E-Sports | 8 |
| 2011-09 | Trellis (Trello) | Project Manager + Education | 7 |
| 2012-09 | Kindlr (Tinder) | Dating App + Food | 8 |
| 2013-06 | DoorDish (DoorDash) | Delivery App + Food | 8 |
| 2014-02 | Slackr (Slack) | Team Chat + Finance | 8 |
| 2014-12 | Ubr Eats (Uber Eats) | Delivery App + Food | 7 |
| 2015-05 | Disgord (Discord) | Team Chat + E-Sports | 9 |
| 2016-08 | Notional (Notion) | Word Processor + Education | 8 |
| 2017-07 | Fortnight (Fortnite) | Video Game + E-Sports | 9 |
| 2018-08 | TikTak (TikTok) | Social Media + Music | 9 |
| 2019-12 | Zoomr (Zoom) | Team Chat + Education | 8 |
| 2022-11 | ChatGPP (ChatGPT) | Word Processor + Education | 9 |
| 2026+ | Fictional rivals (one or two a year) | rotating | 7–9 |

### 8.2 Direct competition

- A rival competes with an app of yours when they share a **genre** and launch within 12 months of each other. Same genre **and** topic = direct (full effect); same genre only = partial (half effect).
- `competition_share = Q_you^3 / (Q_you^3 + Q_rival^3)` for direct; partial uses the square root of that. With several rivals, apply each. Quality here is the review score.
- So a 9/10 Social Media + Education app published in early 2004 holds roughly half the market against Facelog; a 6/10 holds about 23%.
- When you beat a rival (your share > 50%), the headline says so ("Your *CampusConnect* is outgrowing Facelog") and the rival's later revenue in the panel drops. When you lose, you get the opposite headline.
- Your own apps in the same genre, launched within 12 months of each other and still on sale, compete the same way, but only downwards: a stronger app takes users from your weaker one, never the reverse (moving your own users isn't growth).

### 8.3 Macro events (on the timeline)

| When | Event | Effect |
|---|---|---|
| Mar 2000 – Dec 2002 | Dot-com bust | contract payouts ×0.8, app revenue ×0.85, Social Media popularity ×0.7 |
| Jul 2008 | App Store opens | iOS unlocks; "mobile" trend for 24 months |
| Sep 2008 – 2009 | Financial crisis | Finance topic ×0.7, contracts ×0.9 |
| Mar 2020 – 2021 | Pandemic | Team Chat, Delivery, Fitness ×1.5; Travel ×0.4 |
| Dec 2022 – 2026 | AI boom | AI Assistant feature trending; AI roles unlock |
| 2030+ | Speculative eras | Quantum, aliens, the Singularity; tone gets weirder and bleaker |

Each event fires a headline toast and a log entry. Demand effects (genre and topic) count when an app launches, through its appeal; the revenue and contract multipliers apply to everything while the event runs.

### 8.4 Market intelligence panel

A window with four tabs, refreshed on the 1st of each month:

- **Trending:** the 2 genres and 2 topics with the highest current multiplier (popularity × events × seasonal). Releasing into a trend gives `trend = 1.2` (×1.35 for genre and topic both trending).
- **Saturated / declining:** a segment (genre, or genre + topic) with 3 or more launches (yours and rivals') in the last 12 months is **Saturated**: `trend = 0.8`. A genre whose popularity has fallen for 2 years in a row is **Declining**.
- **Rivals:** recent rival launches with quality, launch date, and an estimated market share bar; yours appear next to them.
- **Expected features:** the features that cost you 15% if missing, from 2 years before they are expected, with whether you own them (§6.5).

## 9. Screen layout

The 480×270 pixel room stays in the centre and keeps changing with every purchase. Around it:

- **Top bar:** date (with a pause button), cash, income per month, salaries per month, LOC bank, LOC/s.
- **Left: Projects.** One card per active project: name, LOC bar, bug sprites (click to fight), Deliver/Publish button. Focus a card to send clicks to it.
- **Bottom: WRITE CODE** button and a news ticker (headlines, rival launches, events).
- **Right, tabbed windows** (the existing 9-slice OS window kit): Contracts, New App, Portfolio (published apps with a small revenue sparkline and status), Team, Upgrades (R&D / Training / DevOps / Office tabs), Market.

## 10. How it maps onto the two services

The hard rules stay: exactly two services, each with its own database, rules as pure functions with ≥70% coverage.

**catalog: definitions** (editable in the editor page):

`roles`, `offices`, `upgrades` (effect types: `click_add`, `click_mult`, `click_team` (each click also writes this many seconds of the team's LOC/s), `role_mult`, `team_mult`, `bug_mult`, `revenue_mult`, `lifespan_mult`, `autofix_unlock`, `autofix_mult`, `slot_add`, `unlock_genre`, `unlock_topic`, `unlock_platform`, `unlock_feature`, `reveal_synergy`), `genres` (with popularity by year and monetization fit), `topics`, `synergy` (genre × topic), `platforms` (with reach by year, window, restrictions), `features` (with fit per genre), `contract_templates`, `rivals`, `market_events`, `bug_challenges`.

**progression: games**:

`games` (seed, game day, cash, LOC bank, XP, office, paused), `game_staff`, `game_upgrades`, `game_unlocks` (genres, topics, platforms, features, revealed synergies), `contract_offers`, `projects` (kind, spec, LOC, bug counters), `apps` (published: the computed appeal, lifetime revenue, model, lifespan, launch day, revenue so far), `achievements`.

**Randomness** is always `hash(game seed, what, id, day)`, so the same save gives the same board, bugs and market on the server and in the browser, and tests are deterministic.

**What is removed:** LOC billed into cash, wages per second, remote 50% and supervision, the 8 h offline settle, quiet quitting at $0 (replaced by the strike), and the whole contracts prototype (job board of the old kind, Pitch and Code-review minigames, Pizza Friday, Rush job, retainers, reputation stars, autopilot). The art, the room, the sound, the UI kit and the service plumbing stay.

## 11. Refactor plan (for the next step)

1. **Content and rules (TypeScript, pure, tested):** calendar, production and LOC flow, salaries and strike, projects and bugs, contracts and payouts. Playable in the local engine.
2. **Apps:** wizard, appeal and review, revenue curves, portfolio, sunset, sequels.
3. **Market:** popularity, events, rivals and competition, trends and saturation, the panel.
4. **Upgrades and unlocks:** R&D, training milestones, DevOps, office, XP and levels, achievements.
5. **Bug minigame** with a starting bank of about 60 questions (20 per type, spread over the eras).
6. **Services:** new catalog tables, endpoints and editor sections; progression storage and endpoints (decision below).
7. **Balance:** rewrite the bot sim for the new loop (targets: first app by minute 5, first Medium app by minute 20, Coworking by 2004, a Large app by 2008, positive cash for a casual player through 2001–2002); delete the old code; update `docs/spec.md`, `docs/data-model.md`, the compliance matrix and the README.

**Decided (ADR-9): option A.** Where the rules run: Today every rule exists twice (TypeScript in the browser, Python in progression) with parity tests. This design is 3–4× bigger than the current rules.

- **A. Recommended:** the TypeScript engine runs the simulation; progression stores the save and checks every action with pure Python rules (prices, unlock gates, calendar not ahead of real time, cash and LOC never conjured). That keeps the grading story (server-side domain logic, 70% coverage) at about half the cost.
- **B.** Port the whole simulation to Python with parity tests, as now. The most correct and the most work.
- **C.** Local engine only for the new game; progression keeps saving a snapshot. Fastest, weakest for the grade.

## Balance after the first bot pass (2026-11-26)

A greedy bot (`SIM=1 npx vitest run src/game/balance.sim.test.ts`) showed the first numbers paid apps far too well (review 10 on every app, $600k by 2001). Changes, all in `content.ts`:

- **Money:** $2.50 per LOC in 2000 (not $1.00), growing 7% a year. Salaries are about 40% of the contract value a role writes per month (intern $120, junior $400, senior $1,500, ...), so every hire pays for itself when the studio has work.
- **Apps:** ROI 0.8 / 1.0 / 1.3 for small / medium / large (not 2.0 / 3.0 / 4.5): an average app now earns about what a contract would for the same code, a well-designed one 2-3×, but slowly.
- **Appeal:** synergy ×1.3 / 1.1 / 1 / 0.8 / 0.6, model fit ×1.2 / 1.08 / 1 / 0.85 / 0.65, feature fit +0.08 great / +0.04 good / 0 / −0.08 bad, trends ×1.12 (×1.25 for both). Review = 5 + 2.5 × log2(appeal) − 0.4 per open bug.
- **Offices:** Garage holds 12, Coworking Space 40 (from mid-2001), Tech Campus 150 (from 2006).
- **Competition:** a rival's effect is ×0.3 to ×1.3 (2 × your share, an equal rival changes nothing), half for same-genre-other-topic. The incumbents (Orifice XP, QuickerBooks) launch in 2001-2002, not on day one.
- **Pacing (bot, active player):** first app at 2 min, Coworking at 18 min, a Large app in 2003, Tech Campus at 72 min. The late game (2025-2050) still needs a human playtest.

## Apps against contracts after the first playtest (2026-11-27)

Playtesters found contracts "way better" than apps. `src/game/appsVsContracts.test.ts` measures, for the same code, an app's lifetime revenue against a same-tier contract's pay, over every genre × topic × model a studio owns (years 2000, 2003, 2008, 2015, 2022). Before: a medium app without features earned a median **0.6-0.7×** the contract (70-90% of combinations less than the contract), because an average app has appeal ≈ 0.85-1.0 and reach ≈ 0.9 while medium and large contracts pay a 1.2× / 1.5× premium. Only a bot that knows every synergy reached 2-3.5×. The wizard also mislabelled features: a Great one (+8%) showed "Good", and Good (+4%) and neutral (0) both showed "OK".

Changes: app ROI **1.3 / 1.6 / 1.9** (was 0.8 / 1.0 / 1.3; catalog migration `0005_app_roi.sql`); feature fit +12% / +6% / 0 / −8% (was +8 / +4 / 0 / −8) with the honest labels above; must-haves only listed when they can be bought and are close. After: a plain app earns a median 0.9-1.2× the contract, one with the features whose sales beat their code 1.0-1.5×, the best designed one 3.2-5.7×. The plain floor is lowest in 2001-2003 (dot-com bust, the incumbents' rivals). The bot (60 min) stays on the same early pacing (Garage at 2 min, Coworking at 18 min) but its cash by 2005 rises from $3.4M to $8.5M (active) and $0.4M to $3.8M (casual), since the office cap leaves little to spend on until 2006: money sinks are a job for the economy pass.

## Balance pass after the first playtest (2026-11-27)

Playtesters got stuck in the Coworking Space, felt the team was weak (interns never got a training upgrade) and found clicking useless after the first minutes. The bot (`SIM=1 SIM_MINUTES=150`) showed why: with 40 desks full, team output stayed flat at about 300 LOC/s from mid-2002 until the Tech Campus opened in 2006 (51 real minutes for the active bot), and a click stayed at 14 LOC all game. Changes, in `content.ts` and catalog migration `0006_balance_pass.sql`:

- **Tech Campus:** $1M from 2003 (was $2M from 2006).
- **Output:** Intern 3, Junior Dev 8, Senior Dev 32, Offshore Dev Farm 100 LOC/s (were 2 / 6 / 25 / 80). Salaries are unchanged.
- **Training:** 4 / 12 / 30 / 60 hires (was 10 / 25 / 50 / 100), costs 10× / 40× / 150× / 600× the base hire (was 30× / 120× / 600× / 3000×), ×1.25 / ×1.5 / ×1.5 / ×2.
- **Click power:** a new effect, `click_team`, and six office upgrades: Keyboard Shortcuts (2%, $5K), Code Snippets (3%, $40K, 2002), IDE Autocomplete (5%, $300K, 2004), Macro Keyboard (5%, $3M, 2009), AI Autocomplete (10%, $200M, mid-2021), Neural Keyboard (15%, $50B, 2036). (Rebalanced and moved to level gates in the click power buff below.)

| Bot | Tech Campus at | Full Coworking for | Clicks' share of output at 120 min |
|---|---|---|---|
| active, before → after | 72 → 36 min | 51 → 17 min | 0% → 43% |
| casual, before → after | 72 → 40 min | 41 → 13 min | 0% → 18% |
| designer, before → after | never (strikes, stuck in the Basement) → 102 min | – | 55% (team on strike at 2 LOC/s) → 3% |

These bot runs were made before the app ROI and feature fit change above was merged.

Still open: the Tech Campus (150 people) is full from about 2008 until Orbital HQ in 2035.

## Click power buff (2026-11-27)

Playtest feedback: manual clicking should stay a real way to play, not just the first minutes. The bot showed the gap in the middle game: once the team grows (Coworking to Tech Campus, 30-60 min), only Keyboard Shortcuts (2%) and Code Snippets (3%) were in reach, and AI Autocomplete and Neural Keyboard were locked behind 2021 and 2036, which a 3-hour session never sees. Changes, in `content.ts` and catalog migration `0009_click_power.sql`:

- The six `click_team` upgrades are gated by **studio level** instead of year: Keyboard Shortcuts 4% (level 1, $5K), Code Snippets 5% (level 3, $40K), IDE Autocomplete 8% (level 5, $300K), Macro Keyboard 10% (level 8, $3M), AI Autocomplete 11% (level 12, $200M), Neural Keyboard 12% (level 16, $5B, was $50B). All six add up to half a second of the team's output per click (was 0.4, and only 0.15 before 2009).
- The level list now runs to level 16, the Neural Keyboard's gate.

Clicks' share of all code written (bot, `SIM=1 SIM_MINUTES=180`, before → after):

| Bot | 30 min | 45 min | 60 min | 120 min |
|---|---|---|---|---|
| active (5 clicks/s) | 26% → 49% | 21% → 46% | 34% → 58% | 43% → 66% |
| casual (1.5 clicks/s) | 43% → 44% | 12% → 24% | 14% → 21% | 19% → 29% |
| designer (0.3 clicks/s) | unchanged (stays in the Garage, 12%) | | | |

Office moves are unchanged; the active bot ships its first large app about 4 minutes sooner (29.7 → 25.9 min). Contracts are sized for `assumed_clicks` (1.5 clicks/s), so a player who clicks faster than that finishes them sooner and takes more of them; one who never clicks takes longer on contracts as click power grows.

## Features pay for their code (2026-11-27)

Playtest: "In the features section when building an app you are paying more lines of code for no benefit." A feature's code raised the app's LOC but not its lifetime revenue, so a neutral-fit feature (+3-18% code, +0-2 bugs) only made the app slower to build, and even a Great one (+12% sales) barely beat a +15% code feature. Now each feature's code earns 1.25× what a line of the base app earns (`FEATURE_PAYBACK` in `apps.ts` and `saves.py`, `code_value` above), so every feature but a Bad one raises the app's money, and fit comes on top. A Bad-fit feature's code earns nothing (review, 2026-11-27: otherwise an 18% Bad feature still netted +12.7%), so the fit stays a real choice. The wizard shows "+N% code · +M% revenue" on each feature and a Features row in the summary. No catalog data changed, so there is no migration.

`appsVsContracts.test.ts`, median app revenue per LOC against a same-tier contract (plain apps don't change):

| Year, size | labelled before → after | best before → after |
|---|---|---|
| 2003 large | 0.97 → 1.19× | 3.20 → 3.91× |
| 2008 medium | 1.33 → 1.87× | 3.70 → 4.93× |
| 2015 large | 1.43 → 2.51× | 5.33 → 9.71× |
| 2022 large | 1.32 → 2.32× | 5.58 → 10.47× |

Most of the "best" jump comes from full large apps no longer being diluted by their own features (at a payback of 1.0 the 2022 large best is already 9.3×), so the test's ceiling for the best app goes from 8× to 12×. The bot (`SIM=1`, 120 min) keeps its pacing: active reaches Coworking at 18.6 min (was 18.0) and Tech Campus at 36.0 min (same), casual reaches Tech Campus at 56.4 min (was 56.7). Its cash by 2010 rises from $283M to $443M (active) and $113M to $218M (casual); the designer bot doesn't change ($53K → $53K).

## Paid Upfront nerf after the playtest (2026-11-28)

Playtest: "Paid Upfront is too OP, nerf it by lowering revenue much faster (initial purchases really high)". A paid app earned the same lifetime as the same app on subscription or ads, but 62% of it by a tenth of its life and 86% by a quarter, and subscription and ads carry era penalties before 2008 and 2004. The active bot sold 238 of its 303 apps as Paid (78%), the casual bot 69 of 127.

Changes (`content.ts`, `apps.ts`, `saves.py`, catalog migration `0011_paid_upfront.sql`): `paid_lifetime` **0.7** (new; a paid app's lifetime against the same app sold another way), `paid_launch_share` **0.25 → 0.35**, `PAID_TAU` **0.15 → 0.07**. The review, and the XP it gives, don't change: only the money does. Content without `paid_lifetime` (a browser's cached copy from before 0011) reads it as 1.

What a paid app earns by a share of its lifespan, as a share of its old lifetime:

| Lifespan | Paid before | Paid now | Subscription |
|---:|---:|---:|---:|
| 5% | 0.46 | 0.48 | 0.02 |
| 10% | 0.62 | 0.59 | 0.06 |
| 25% | 0.86 | 0.69 | 0.21 |
| 50% | 0.97 | 0.70 | 0.54 |
| 100% | 1.00 | 0.70 | 1.00 |

Launch week stays as big (0.35 × 0.7 = 0.245 of the old lifetime, was 0.25); after it, sales stop much sooner and the total is 30% lower. Paid stays the fastest money, and subscription passes it at about 60% of the lifespan.

Bot (`SIM=1 SIM_MINUTES=150`), before → after: the active bot sells 7 of 276 apps as Paid (was 238 of 303) and 251 on ads; the casual bot 4 of 118 (was 69 of 127). The bot ranks models by lifetime alone, so it now never needs Paid's early cash; a player who needs money this month still does. Offices, active: Tech Campus 31.4 → 35.5 min, Orbital HQ 59.3 → 70.3 min; casual: Orbital HQ 101.9 → 112.1 min. `paid_lifetime` is a balance value in the catalog editor, so it can be tuned on the live game without a deploy.

## Bug duty after the playtest (2026-11-28)

Playtest: "Have the option to set employees to only fix bugs, often I was waiting to release apps but had 40+ bugs to fix." The auto-fixer fixed one bug at a time for the whole studio (every 20 s at level 4, 3 s at best), however big the team: 150 people cleared a 50-bug app no faster than 3. In the balance bot a finished project was waiting on its bugs 57% of the time (active) and 33% (casual).

Changes (`rules.ts` `dutyFixRate`, `tycoon.ts` `dutyNow`, `fixRate`, `setBugDuty`, the Team window, `saves.py`): Bug duty as in §4.3, a new save field `bug_duty` (0 in older saves; progression accepts only the five levels). Contracts and the app wizard still size work to the whole team. No catalog migration: half speed before QA Automation is `DUTY_BEFORE_QA` in `rules.ts`.

What 25% duty fixes, from bot saves: about 0.2 bugs/s in 2003 (Coworking Space, 29 staff; the auto-fixer alone does 0.05), 2.6 bugs/s in 2005 (Tech Campus, 79 staff).

Bot (`SIM=1 SIM_MINUTES=150`, half the team on duty while a finished project has bugs), before → after: waiting on bugs 57% → 28% of play (active), 33% → 10% (casual); offices about the same (Orbital HQ 70.3 → 72.2 min active, 112.1 → 111.9 min casual). With bugs no longer holding them back, the active bot ships 2,336 apps instead of 276 and its app income in 2012 is 8× higher: apps are still the same size whatever the team (#150), so late in the game one is written in seconds. Making apps grow with the studio (#150) is the fix for that.

## Apps grow with the studio (2026-11-28 playtest, #150)

Playtest: "I got stuck before moving to the Orbital HQ, bug fixing took a long time. I developed apps way too fast but they didn't earn a lot." A contract's code is the studio's output × 45 / 150 / 420 s, but an app's was a fixed size for its year (a large app 80,000 × 1.08^years). Revenue follows the code, so the bigger the team, the less an app was worth next to a contract: in 2005 a large contract was 20.4M LOC and a large app 0.3M. `appsVsContracts.test.ts` compared pay per LOC, which hid it; per launch, at the bot's 2005, 2010 and 2020 teams, a plain app earned under 20% of a same-size contract.

Changes (`apps.ts` `appBase`, `rules.ts` `studioCapacity`, `tycoon.ts`, `saves.py`, catalog migration `0012_apps_grow_with_studio.sql`): `target_seconds` 60 / 240 / 600 per app size, the base fixed on the project and the app (`base_loc`; older projects and apps keep the fixed size), the validator bounding a base by the studio's best output between two saves. A plain app is now worth 0.82–1.21× a same-size contract per launch at those teams (new test), and features that pay back their code add more.

Apps now take real time, so a studio ships far fewer of them (the active bot 13 by 2012, was 276), and XP per app had been tuned for apps that took seconds: the bot only reached level 10 by 2012 and never the Orbital HQ (level 16). App XP is now **1 / 12 / 40** (was 1 / 3 / 8); small apps and contracts are unchanged, so the opening plays the same.

Bot (`SIM=1 SIM_MINUTES=150`), on top of bug duty (#149), before → after:

| | Active | Casual |
|---|---|---|
| Apps' share of income from 2004 | 16% → 50% | 51% → 62% |
| Tech Campus | 38.5 → 40.1 min | 68.8 → 66.8 min |
| Orbital HQ | 72.2 → 75.6 min | 111.9 → 116.4 min |
| Level 20 | 2006 → not by mid-2012 (19) | 2009 → not by mid-2012 (18) |
| Waiting on bugs | 28% → 0% | 10% → 0% |

The Orbital HQ price ($300M) stays: both bots reach it about when they did. With apps no longer finished in seconds, the active bot's 150-minute run takes 5 s again instead of almost 10 minutes (it had 2,000+ live apps). Levels come more slowly than before, which is the direction of #151 (pacing).

## Balance pass on the live build (2026-11-30, #66)

**Live check.** The live catalog served exactly the content on `main` after migrations 0011 and 0012 (same values for every definition; only the order of the upgrades differs, which is the database's). A new game on the live URL played through Borja's opening by hand: first contract taken, coded, its bug fixed in the quiz and delivered for $500 and 10 XP, and the save accepted by the live progression service (it answered in 0.1 s). The catalog took 16.5 s to answer the first request of the day (it scales to zero; the game waits on its cached copy meanwhile).

**Time to each stage.** The balance bot (`SIM=1 SIM_MINUTES=180 npx vitest run balance.sim`) timed every stage on 2026-11-30, and again on 2026-12-01 after the pacing pass (#151, 1.5 s a day and the new XP curve) and the early must-haves (#152). Targets from §11: first app by minute 5, first medium app by minute 20, Coworking Space by 2004, a large app by 2008, positive cash for a casual player through 2001–2002.

| Stage | Active, 30 Nov | Active, now | Casual, 30 Nov | Casual, now |
|---|---|---|---|---|
| First small app / The Garage | 1.6 min | 1.9 min | 5.5 min | 7.1 min |
| First medium app (target ≤ 20 min) | 13.7 min | 15.0 min | 29.3 min | 39.5 min |
| Coworking Space (target ≤ 2004) | 13.7 min (Feb 2001) | 15.0 min (Aug 2001) | 29.3 min (Jun 2002) | 45.7 min (Jan 2005) |
| Tech Campus | 40.1 min (May 2003) | 35.7 min (Dec 2003) | **66.8 min** (Jul 2005) | 63.7 min (Jan 2007) |
| First large app (target ≤ 2008) | 62.4 min (2005) | 35.7 min (Dec 2003) | 78.0 min (2006) | 92.4 min (Apr 2010) |
| Orbital HQ | 75.6 min (Apr 2006) | 70.6 min (Nov 2007) | 116.4 min (Sep 2009) | 136.0 min (Feb 2015) |
| Apps' share of income from 2004 | 68% | 84% | 47% | 64% |

**The wall, on 30 Nov.** A casual player sat in a full Coworking Space (40 staff) from 2002 to 2005, about 35 minutes: level 7 already, but $100–550k against the Tech Campus's $1M, because most of their money came from contracts (apps 5% of income in 2004). Medium apps opened at level 4, after the first medium-app target.

**Now.** That wall is gone: the casual player spends 18 minutes in the Coworking Space before the Tech Campus, and apps bring 64% of their income from 2004. The active player meets every §11 target, and the casual player keeps positive cash through 2001–2002. The flat stretches left are the waits between levels from §6.8 (levels 3→4, 15→16 and 19→20, up to 32 min), which need steadier XP rather than a cheaper office or an earlier unlock.

**Tried and not kept.**
- Medium apps at level 3 (was 4). On 30 Nov it got the casual player to the Tech Campus in 37 minutes instead of 67. On the current build it breaks the pacing targets: the casual player goes on strike in November 2001, reaches level 20 at 140 minutes (target 150–200), and waits 36 minutes between levels 18 and 19.
- The Tech Campus at $300–600k: the wait moved to the level-16 gate of the Orbital HQ, and the active player reached it 20–30 minutes later.
- The Orbital HQ at level 14: no gain.

So this pass changes no numbers: `main` already meets the targets it checked.

**Strikes (#174).** The no-quiz bot (`designer`) goes on strike in January 2002: three interns at a quarter speed, bugs never fixed, contracts paid late. Before #174 it never recovered. Now, once a strike has lasted a payday, Borja suggests letting one person go; the bot follows that advice in April 2002 and is off strike before the month ends.
