# DEVOLUTION frontend

The game screen: a pixel-art office that grows as you play, with a HUD, windows for the roster and upgrades, and sound. Vite 7, React 19 and TypeScript, with no other runtime dependencies.

## Run it

```sh
cd frontend
npm install
npm run dev          # http://localhost:5173
```

- `npm run build`, `npm run lint`, `npm test` and `npm run format:check` are the checks to run before a PR.
- `http://localhost:5173/audio-lab.html` (dev only) has a button for every sound and music loop.
- Progress is saved in the browser (`localStorage` key `devolution.localGame.v1`). **Settings → Start over** resets it.

## How it fits together

| Folder                  | What's in it                                                                                                                                                                                                                                                                                                                                            |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/game/`             | The rules. `economy.ts` is a TypeScript copy of spec §4 (rates, settling, prices), with tests. `api.ts` defines the `GameApi` interface and `LocalGameApi`, which runs the rules in the browser until the progression service has game endpoints (#9, #10). `useGame.ts` holds the state, batches clicks and interpolates the counters between updates. |
| `src/components/`       | The UI: HUD (`Header`), `Roster`, `Upgrades`, permit and stage path (`Progress`), `Stats` and `Settings`, `Tooltip`, `Icon`.                                                                                                                                                                                                                            |
| `src/scene/`            | The room. `layout.ts` says where everything stands per stage (480×270 native pixels). `Scene.tsx` draws it. `props.ts` maps purchases to things in the room. `life.ts` handles the cat, idle breaks and speech. `Ambient.tsx` plays each stage's background loops. `lines.ts` holds what people say. `postcard.ts` saves a PNG of the room.             |
| `src/audio/`            | Sound, synthesised with Web Audio (no audio files). See `src/audio/README.md`.                                                                                                                                                                                                                                                                          |
| `src/theme/palette.css` | The Night Shift palette as CSS variables. It mirrors `art/palette.py`.                                                                                                                                                                                                                                                                                  |
| `src/assets/`           | Generated art. Don't edit the PNGs by hand: change the generator in `art/` and rebuild.                                                                                                                                                                                                                                                                 |
| `src/App.tsx`           | Puts it together: camera, windows, taskbar, purchases, milestones, moving day.                                                                                                                                                                                                                                                                          |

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

- **A tier.** Add it to `src/game/defaults.ts` (and the catalog seed). Draw `art/sprites/<tier>.py` (station 48×40 and an 8-frame sheet), add it to `MODULES` in `art/sprites/build.py`, and give it a slot in each stage's `LAYOUT` (`src/scene/layout.ts`). Add a 10×10 and a 21×21 face in `art/props/faces.py` and some lines in `src/scene/lines.ts`.
- **An upgrade.** Add it to `defaults.ts`. Draw its prop in `art/props/`, and put an entry in `props.json` (built by `art/props/build.py`) with a `desk`, `room`, `tv` or `station:<tier>` anchor. For a room prop, also give it a spot per stage in `ROOM_PROP_SPOTS`.
- **A stage.** Follow `art/stages/v2-garage/` (image source, then `snap.py` to the palette). Keep the layout guide in `art/stages/guides/` clear. Add ambient loops in `art/stages/ambient/`.

## Rebuilding the art

All of it is Python + Pillow, and every build is deterministic (rebuilding gives byte-identical files).

```sh
python3 art/sprites/build.py      # characters, stations, FX, portraits (also runs the UI kit)
python3 art/props/build.py        # upgrade props, TV, faces, props.json
python3 art/stages/ambient/build.py
python3 art/fonts/build_fonts.py  # needs fontTools: see art/fonts/README.md
```

## Known gaps

- **Sound:** the mix hasn't been checked by ear yet. Go through `audio-lab.html` and tune the levels in `src/audio/player.ts`.
- **Space key:** pressing Space right after clicking a button presses that button again (browser default), instead of writing code.
- **HTTP engine:** the client that talks to the services replaces `LocalGameApi` once #9 and #10 land. The rest of the UI only depends on the `GameApi` interface.
