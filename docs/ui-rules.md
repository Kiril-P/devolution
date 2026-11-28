# UI rules

The room is the game; the windows serve it. These rules keep the screen calm as the studio
grows. Every new panel, card or button follows them, and a PR that breaks one says why.

## Rules

1. **The room shows by default.** Only Projects is open at start; every other window opens
   from the taskbar and closes again. *Why: "everything's always on" was the first playtest
   complaint.*
2. **A window is as tall as its content.** It grows up to the taskbar and scrolls after that,
   never a full-height panel with empty space. *Why: an empty panel hides the room for nothing.*
3. **Projects stay primary but compact.** One slim row per project (name, one action, progress
   bar, time left); details open on click, one at a time. *Why: it's the panel you watch all
   game, so it has to stay short at 1 project and at 6.*
4. **One primary action per row or card.** Anything else goes in the expanded view. *Why: two
   bright buttons side by side make you read both every time.*
5. **A blocked action explains itself on hover and focus, never in inline text.** It stays
   greyed (`aria-disabled`, so it can still be hovered) and the tooltip opens with the reason:
   `blockable()` in `components/Tooltip.tsx`. *Why: a paragraph under every locked Hire button
   was most of the Team panel.*
6. **Explanations live in tooltips.** Descriptions, formulas, "what is this" and flavour text go
   in a tooltip on the thing they explain. Inline text is for numbers and names. *Why: the game
   has too much text, and most of it is only read once.*
7. **Text budget: 2 lines per row, 1 line per fact.** Titles ellipsize with the full text in a
   tooltip; nothing wraps a single word ("go", "remote") onto its own line. *Why: wrapped
   fragments are what made panels look misaligned.*
8. **Show a control only when it can change something.** Priority hides with one unfinished
   project; Use bank hides with an empty bank; Let go hides with nobody hired. *Why: a control
   that does nothing looks broken (the priority % "not changing").*
9. **Numbers that never or rarely change aren't shown.** LOC per click, office descriptions,
   "0 launches this year" go into tooltips or go away. A countdown shows only when it's close
   ("expires soon"). *Why: static numbers are noise next to live ones.*
10. **When one control moves several numbers, show them all moving.** Priority moves one split
    bar above all projects, so raising one visibly shrinks the others. *Why: showing only "this
    project's %" hid the trade-off.*
11. **Nothing overflows its window at any supported width** (1000 px desktop and up; phones use
    the compact layout). Grid columns are `minmax(0, 1fr)`; text ellipsizes or the layout
    changes, it never runs under a button. *Why: clipped "Nor…", "$219,81" under "Take it".*
12. **One tooltip system.** No native `title=` tooltips: they look different, appear late and
    never show on focus. *Why: two tooltip styles read as two games.*
13. **A badge agrees with the panel it opens.** A count on a taskbar tab is the number of
    things the panel shows as needing you. *Why: "My Apps 1" opening on "No apps yet".*
14. **No title repeats its window.** TEAM.EXE doesn't open on a "Team" heading, R&D doesn't
    open on "R&D". *Why: wasted line, every time.*
15. **The room is a still, full backdrop.** It always covers the whole screen above the
    taskbar, at every width and on phones, and it doesn't move or zoom when a window opens,
    closes or switches (`app/camera.ts`). Windows float over it. *Why: sliding the room clear
    of a window left a black strip, and the jump on every tab switch read as a glitch.*
    The cost: on a narrow screen a side window can cover the founder's desk; the taskbar's
    Write code button and Space still work.

### Blocked actions and the reasons their tooltips give

| Action | Blocked when | Tooltip reason |
| --- | --- | --- |
| Hire | Level too low / needs an upgrade / office full / too little cash | "Needs studio level 3." / "Needs QA Automation." / "The Basement is full…" / "Costs $90,000. You have $41,250." |
| Take it (contract), Start app | Every project slot busy | "Every project slot is busy. Finish a project, or move office for more slots." |
| Buy upgrade, Unlock, Research | Level, requirement or cash | same pattern as Hire |
| Move office | Too little cash, or staff that won't fit | "Coworking Space costs $80,000." |
| Fix bug | Cooling down after a wrong answer | "Still recovering from a wrong answer." |
| Locked taskbar tab, app size | Studio level | "Opens at studio level 2." |
| Deliver / Publish with open bugs | Allowed, but confirmed | a dialog with the cost, not a block |

## Audit (2026-11-28)

Checked on `main` plus `fix/playtest-layout` and `feat/playtest-feel`, at 1000×548 and
1440×900. "Fixing" rows are fixed by the declutter PRs that follow this doc; "Planned" rows
come after them.

| Where | Problem | Rule | Status |
| --- | --- | --- | --- |
| Whole screen | Contracts window opens by default next to Projects | 1 | Fixing |
| Room | Opening a tab slides the room sideways in four steps and leaves a black strip at the far edge (under the HUD, beside the window) | 15 | Fixing |
| Room (phone/tablet) | 480–800 px wide: the room is drawn at 1× with black bars at both sides | 15 | Fixing |
| Projects, Team, side windows | Full height whatever the content | 2 | Fixing |
| Projects | Each card is 8–10 lines; three projects need scrolling and Deliver is cut off | 3 | Fixing |
| Projects | "Fix bug", "Use bank", "Deliver" and "Drop" all on one card | 4 | Fixing |
| Projects | "773 / 15,032 LOC · 14,259 to go" wraps "go"; genre line clipped | 7 | Fixing |
| Projects | Priority clipped to "Nor…"; share % shown per card, so it never seems to change | 10, 11 | Fixing |
| Projects | Empty state is a sentence plus "1 free slot" plus two buttons | 6 | Fixing |
| Projects | "Next step" is a boxed title plus two lines | 7 | Fixing, partly (one line, no title); owned by onboarding |
| Projects | Drop uses a native `title=` tooltip | 12 | Fixing |
| Team | Description, LOC/s, fix time, bug rate, salary, desk split per role: 4–6 lines | 6, 7 | Fixing |
| Team | "Team" heading inside TEAM.EXE; header note wraps to 2 lines | 7, 14 | Fixing (note shortened; heading left) |
| Team | Locked next role shows stats you can't use yet | 8 | Fixing (name + level only) |
| Contracts | Three-line intro paragraph on top of the board | 6 | Fixing |
| Contracts | Payout runs under "Take it" at 1000 px; titles wrap to 2 lines | 7, 11 | Fixing |
| Contracts | "Expires in N days" on every offer | 9 | Fixing (shows "expires soon" at ≤ 1 week) |
| HUD | "4/click" never changes | 9 | Fixing (moved to the LOC tooltip) |
| Upgrades | Every sub-tab shows NEW; "TRAINING NEW" wraps to 2 lines | 7, 13 | Planned |
| Upgrades | "R&D" heading under the R&D tab; descriptions wrap to 2 lines | 7, 14 | Planned |
| Upgrades → Office | Office description paragraph, "This is as far as it goes." | 6 | Planned |
| My Apps | Taskbar badge "1" while the panel says "No apps yet" | 13 | Planned |
| Market | "Trending this month" and its note wrap; genre names wrap, 🔥 on its own line | 7, 11 | Planned |
| Market | "0 launches this year" on every genre row | 9 | Planned |
| New App | Each size option is 2 lines of text; revenue shows "$ ?" | 6, 8 | Planned |
| Taskbar | Locked tabs and Move office use native `title=` tooltips | 12 | Planned |
| Taskbar | At 1000 px the right end (Hide UI, clock, sound) runs off the screen | 11 | Planned |
| Ticker | A news line sits over the room permanently | 1 | `feat/playtest-feel` (shorter, rarer popups) |
