# DEVOLUTION frontend

The game screen: a pixel-art office that grows as you play, with a HUD, windows for the roster and upgrades, and sound. Vite 7, React 19 and TypeScript, with no other runtime dependencies.

## Run it

```sh
cd frontend
npm install
npm run dev          # http://localhost:5173
```

- `npm run build`, `npm run lint`, `npm test` and `npm run format:check` are the checks to run before a PR. `npm run coverage` adds a coverage report.
- `http://localhost:5173/audio-lab.html` (dev only) has a button for every sound and music loop.
- Progress is saved in the browser (`localStorage` key `devolution.localGame.v1`). **Settings → Start over** resets it.

## How it fits together

| Folder                  | What's in it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/App.tsx`           | Puts the screen together. Only composition lives here; the logic is in `src/app/`.                                                                                                                                                                                                                                                                                                                                                                                                               |
| `src/app/`              | `camera.ts` (pure: where the scene sits and at what scale), `effects.ts` (what a click or a purchase sets off), `milestones.ts` (pure detection + hook), `hooks.ts` (viewport, moving day, soundtrack), `shell.tsx` (windows, tabs, taskbar), `overlays.tsx` (coins, confetti, moving day).                                                                                                                                                                                                      |
| `src/game/`             | The rules. `economy.ts` is a TypeScript copy of spec §4, with tests. `api.ts` has the `GameApi` interface and `LocalGameApi` (the rules in the browser until #9 and #10). `useGame.ts` holds the state and batches clicks; `useDisplay()` gives live counters to just the components that show them, so the rest of the app doesn't re-render on the 100 ms clock.                                                                                                                               |
| `src/components/`       | HUD (`Header`), `Roster`, `Upgrades`, permit and stage path (`Progress`), `Stats` and `Settings`, `Tooltip`, `Icon`.                                                                                                                                                                                                                                                                                                                                                                             |
| `src/scene/`            | The room. `layout.json` is where everything stands (the art scripts read it too); `layout.ts` types it. `model.ts` is the pure description of who sits where and the TV tiles, shared by `Scene.tsx` (on screen, memoised) and `postcard.ts` (PNG export). `props.ts` maps purchases to things in the room. `parts.tsx`, `Tv.tsx`, `RoamingCat.tsx`, `Bubble.tsx` and `Ambient.tsx` are the drawing pieces; `life.ts` handles the cat, idle breaks and speech; `lines.ts` holds what people say. |
| `src/audio/`            | Sound, synthesised with Web Audio (no audio files). See `src/audio/README.md`.                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `src/styles.css`        | Imports `src/styles/*.css` (one file per area) in cascade order.                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `src/theme/palette.css` | Generated from `art/palette.py` by `python3 art/palette_export.py`. Don't edit it by hand.                                                                                                                                                                                                                                                                                                                                                                                                       |
| `src/assets/`           | Generated art. Don't edit the PNGs by hand: change the generator in `art/` and rebuild.                                                                                                                                                                                                                                                                                                                                                                                                          |
| `src/test/`             | Test helpers: real game states built with the rules, and an in-memory `localStorage`.                                                                                                                                                                                                                                                                                                                                                                                                            |

## Rules that keep it crisp

- The scene is 480×270 and is only ever scaled by whole numbers. The UI uses `--px` (2 or 3 screen pixels).
- Every UI size is a multiple of `--px`.
- Text uses only the three Devo bitmap fonts at their own sizes (`art/fonts/README.md`).
- Frames are 9-slices from `art/ui/`.

## Every purchase changes the room

`art/props/CONTRACT.md` is the full list.

- **Remote hires** appear as video tiles on the wall TV.
- **Hires at a desk** get a station.
- **Upgrades** add props to the room.
- **A new stage** brings a new room, after a moving-day scene.

New things drop in with a sparkle, and the cat goes to sit on them.

## Adding content

- **A role.** Add it to `ROLES` in `src/game/content.ts` (catalog's seed is generated from that file) and give it an `art` name. Draw `art/sprites/<tier>.py` (station 48×40 and an 8-frame sheet), add it to `MODULES` in `art/sprites/build.py`, and give it a slot in each stage in `src/scene/layout.json`. Add a 10×10 and a 21×21 face in `art/props/faces.py` and some lines in `src/scene/lines.ts`.
- **An upgrade.** Add it to `UPGRADES` in `src/game/content.ts`, with a `prop` name. Draw its prop in `art/props/`, and put an entry in `props.json` (built by `art/props/build.py`) with a `desk`, `room`, `tv` or `station:<tier>` anchor. For a room prop, also give it a spot per stage under `roomPropSpots` in `layout.json`, and rebuild the guides.
- **A stage.** Follow `art/stages/v2-garage/` (image source, then `snap.py` to the palette). Keep the layout guide in `art/stages/guides/` clear. Add ambient loops in `art/stages/ambient/`.

## Rebuilding the art

All of it is Python + Pillow, and every build is deterministic (rebuilding gives byte-identical files).

```sh
python3 art/sprites/build.py      # characters, stations, FX, portraits (also runs the UI kit)
python3 art/props/build.py        # upgrade props, TV, faces, props.json
python3 art/stages/ambient/build.py
python3 art/fonts/build_fonts.py  # needs fontTools: see art/fonts/README.md
python3 art/stages/guides/build.py  # layout guides for stage artists, from layout.json
python3 art/palette_export.py       # palette.gpl and palette.css from palette.py
```

## Known gaps

- **Sound:** the mix hasn't been checked by ear yet. Go through `audio-lab.html` and tune the levels in `src/audio/player.ts`.
- **Space key:** pressing Space right after clicking a button presses that button again (browser default), instead of writing code.
- **HTTP engine:** the client that talks to the services replaces `LocalGameApi` once #9 and #10 land. The rest of the UI only depends on the `GameApi` interface.
