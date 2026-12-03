# Sprint Review deck

The Sprint Review presentation (GA §8), built from the game's own art: each section is one room of the studio, and Prof. Borja comments on every slide.

## Open it

Clone or pull the repo, then open `presentation/index.html` in Chrome (double-click it, or drag it into a tab). Nothing to install, and it works offline: the font is embedded and the art comes from `frontend/src/assets/`.

## Keys

| Key | Does |
|---|---|
| → / Space / clicker | next slide |
| ← | previous slide |
| 1–5 | jump to a section (Intro, Product, Pipeline, Monitoring, Next sprint) |
| N | speaker notes |
| F | fullscreen |

The timer in the top bar starts when you leave the title slide.

## Edit it

All content is at the top of the `<script>` in `index.html`:

- `SECTIONS`: put each presenter's name in `who`, and it shows in the top bar.
- `SLIDES`: one entry per slide, with `body` (the window), `borja` (his line) and `notes` (speaker notes).

## Live demo helpers

- `cheat-demo.sh`: for "beyond CRUD" on the live slide. It starts a new game on the deployed progression API, then saves it with a billion dollars. The server refuses the save with 422 `rejected_save` and names the cash rule it broke. Run `bash presentation/cheat-demo.sh` from the repo root. Each run leaves one small save row behind, like the CD smoke test.
- The live merge is PR #190 (Borja's welcome line in a new game). CD takes 5–8 minutes, so merge it on the live-change slide and check the game in a private window before Q&A.
