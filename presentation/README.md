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

Still to do (TODO(team)): the presenters, the demo change for the live merge, and confirming the next-sprint items and the retro agreement (both marked as drafts).
