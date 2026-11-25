# Stage backgrounds

Each stage starts from one generated image, which is kept in the repo because image generation can't be repeated exactly:

| Stage | Source image | Build script |
| --- | --- | --- |
| 1 The Basement | `v2/1-raw.png` | `python3 art/stages/snap.py` |
| 2 The Garage | `v2-garage/source.png` | `python3 art/stages/v2-garage/snap.py` |
| 3 Coworking Space | `v2-coworking/source.png` | `python3 art/stages/v2-coworking/snap.py` |
| 4 Tech Campus | `v2-campus/source.png` | `python3 art/stages/v2-campus/snap.py` |
| 5 Orbital HQ | `v2-orbital/source.png` | `python3 art/stages/v2-orbital/snap.py` |

Everything after the source image is scripted: the scripts snap it to the palette, repaint details and write the layers to `frontend/src/assets/stages/`. Each folder's `prompts.md` has the prompt that made its source. The 3× previews, the layout guides (`guides/build.py`) and the ambient previews (`ambient/build.py`) are generated and not committed.

Known issue: `snap.py` (stage 1) gives slightly different colours on Pillow 11.3 than the committed `1.png`, probably because of a Pillow version difference (not checked). Keep the committed PNG unless you are redrawing stage 1.
