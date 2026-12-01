# Sprint Review runbook (GA §8)

How the team runs the live review: the product on Azure, one change merged during the review going through the pipeline, the dashboard and the SLO, then the next sprint and the retro. Tracked in [#68](https://github.com/Kiril-P/devolution/issues/68).

## The demo change

A one-line text change in the **Settings** window (tray, bottom right; always open): the *Postcard* line, from "Save a picture of your office, as it is right now." to "Save a picture of your office, exactly as it looks right now." It is UI only (no content, migration or save change), no test checks it, and the same window shows both services' health. The PR stays open until the review: [#164](https://github.com/Kiril-P/devolution/pull/164) (`wsg/68-demo-change`). Declan approved it on 1 Dec. Nicolas put a "changes requested" review on it as a lock so nobody merges it early: it has to be approved or dismissed before the demo, or the merge button stays blocked.

## Who presents what

Proposed by workstream; the team confirms before the review.

| Part | Who | Shows |
| --- | --- | --- |
| 1. Product live | Kiril, Will | Play a minute on the live URL; open Settings: both services `online`, the old Postcard line |
| 2. Change through the pipeline | Nicolas | The PR diff and green CI; the reviewer approves; merge; open the CD run |
| 3. While CD runs: dashboard and SLO | Declan | Workbook **DEVOLUTION**: requests, error rate, p50/p95; the SLO query (`met`/`missed`) |
| 4. While CD runs: catalog | Georgy | The editor and catalog definitions |
| 5. Change is live | Nicolas | CD green; hard refresh the live URL; Settings shows the new line |
| 6. Next sprint and retro | Rodrigo | Playtest fixes, the proposed next sprint and the retro ([`docs/scrum/sprint-3.md`](scrum/sprint-3.md)) |

Reviewer for the demo PR: Declan (approved #164 on 1 Dec); Nicolas lifts his lock before the demo.

## Before the review (T-15 min)

1. **Wake Azure up.** Open the live UI and both `/health` URLs; the apps scale to zero and the serverless database pauses. Wait until Settings shows both services `online`.
2. **Demo PR ready.** On #164, click *Update branch* (it was branched from `main` on 30 Nov) and wait for CI (about 1.5 min). Nicolas's lock is lifted, and the PR shows an approval and no "changes requested".
3. **Tabs open:** the PR, GitHub Actions, the live UI, Azure portal → Monitor → Workbooks → **DEVOLUTION**, and the workspace *Logs* blade with the SLO query from [`monitoring/queries.kql`](../monitoring/queries.kql).
4. **Fallback ready:** the screen recording of the rehearsal (below) open in a player.
5. A stopwatch.

## During the review

| Step | Expected time |
| --- | --- |
| Approve and merge the PR | under 1 min |
| CD: CI again → images → deploy → health wait → smoke test | about 5 min (rehearsal: 4:49; recent runs on `main` 4.5–8.5 min) |
| Hard refresh (Ctrl+Shift+R) and open Settings | under 1 min |

Parts 3 and 4 fill the CD wait. Start the stopwatch at *Merge* and stop it when the new line shows.

**If CD fails or takes over 12 min:** show the failing step in the run log (the gate doing its job), then play the recording. Since #177 CD retries each Container App update three times, because one deploy on 1 Dec failed there on a temporary Azure error ([#172](https://github.com/Kiril-P/devolution/issues/172)); if it still fails, *Re-run failed jobs* on the same run.

## Rehearsal (30 Nov)

Done once with a real change through the whole loop: the *Sound* line in Settings ("Lo-fi beats for every room, plus keyboard clacks and coins."), [#163](https://github.com/Kiril-P/devolution/pull/163), approved and merged by Kiril, [CD run 46503588444](https://github.com/Kiril-P/devolution/actions/runs/46503588444). Times from GitHub and Kiril's check ([#68 comment](https://github.com/Kiril-P/devolution/issues/68)):

| Step | Time (UTC) | Took |
| --- | --- | --- |
| PR opened → CI green | 20:01:27 → 20:03:09 | 1:42 |
| Approved → merged | 20:12:23 → 20:12:27 | 0:04 |
| Merge → CD green (CI again, images, deploy, health, smoke test) | 20:12:27 → 20:17:16 | 4:49 |
| CD green → new line served on the live URL | 20:17:16 → 20:17:26 | 0:10 |
| **Merge → live (total)** | | **4:59** |

Checked by Kiril on the served bundle (`index-CA6E2szb.js` → `index-Blf1eXbY.js`), with the UI and both `/health` at 200 afterwards; the Settings window itself was not opened in a browser.

Recording for the fallback: TODO(team) · Dashboard and SLO walkthrough rehearsed by: TODO(team)
