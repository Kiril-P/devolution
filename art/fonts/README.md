# Devo bitmap fonts

Three pixel fonts drawn for DEVOLUTION and compiled into real font files. Every lit pixel is a square in the outline, sitting on a 100-unit grid. So **`font-size` = (em in font pixels) × `--px`** puts each font pixel on exactly one UI pixel (2 or 3 screen px), and the text is as crisp as the art.

| Family | Files (`frontend/src/assets/fonts/`) | Use | em | Ascent / descent | font-size | line-height |
|---|---|---|---|---|---|---|
| `Devo Body` | `devo-body.woff2`, `.ttf` | Sentences, names, descriptions. Proportional. Cap height 7, x-height 5, descenders 2, 1 px stroke. | 10 px | 8 / 2 | `calc(var(--px) * 10)` | `calc(var(--px) * 12)` (2 px gap) |
| `Devo Label` | `devo-label.woff2`, `.ttf` | Tags, badges, tab labels, window titles, buttons. Capitals only (lowercase shows capitals), 5 px tall. | 8 px | 6 / 2 | `calc(var(--px) * 8)` | `calc(var(--px) * 10)` |
| `Devo Digits` | `devo-digits.woff2`, `.ttf` | HUD counters (LoC, cash). Numerals 9 px tall, 2 px strokes, digits are tabular (all 8 px advance). | 12 px | 10 / 2 | `calc(var(--px) * 12)` | `calc(var(--px) * 14)` |

`--px` is a length (`2px` or `3px`), as in `frontend/src/styles.css`. unitsPerEm is em × 100 (1000, 800, 1200). Every font also sets a 2 px line gap in hhea and OS/2 (with USE_TYPO_METRICS), so `line-height: normal` matches the values above. Still, set line-height explicitly.

## CSS

```css
@font-face { font-family: "Devo Body";   src: url(./assets/fonts/devo-body.woff2) format("woff2");   font-display: block; }
@font-face { font-family: "Devo Label";  src: url(./assets/fonts/devo-label.woff2) format("woff2");  font-display: block; }
@font-face { font-family: "Devo Digits"; src: url(./assets/fonts/devo-digits.woff2) format("woff2"); font-display: block; }

.pixel-text {
  -webkit-font-smoothing: none;   /* macOS: no grey fringe at all (see below) */
  font-kerning: none;
  font-variant-ligatures: none;
  font-synthesis: none;           /* never fake bold or italic */
  letter-spacing: 0;              /* or a whole multiple of --px */
}
.body   { font: calc(var(--px) * 10) / calc(var(--px) * 12) "Devo Body"; }
.label  { font: calc(var(--px) * 8)  / calc(var(--px) * 10) "Devo Label"; }
.digits { font: calc(var(--px) * 12) / calc(var(--px) * 14) "Devo Digits"; }
```

Rules that keep text crisp:

- Use only those sizes, or whole multiples of them (for example `calc(var(--px) * 20)` for double-size body).
- Keep `line-height − (ascent + descent)` an even number of font pixels: 12, 14, 16 for body; 8, 10 for label; 12, 14 for digits. Otherwise half the leading lands on a half pixel and the baseline moves off the grid.
- Keep the text box on whole screen pixels: no `transform: translate(-50%)` or centring that leaves .5 px.
- `letter-spacing` must be 0 or a whole multiple of `--px`. The label font looks good with `var(--px)` tracking for titles.
- Bold, italic and `text-shadow` blur break the look. A hard shadow such as `text-shadow: var(--px) var(--px) 0 var(--night-0)` is fine.

## Where the ink sits (font pixels from the top of the em box)

- **Body:** row 0 is empty above the caps (brackets, `$` and `|` use it). Rows 1–7 are capitals and ascenders, and rows 3–7 are the x-height. The baseline is under row 7. Rows 8–9 are descenders. With line-height 12, the ink of a capital starts 2 px below the line box top.
- **Label:** row 0 is empty. Rows 1–5 are capitals, and the baseline is under row 5. Rows 6–7 hold only comma tails, `_` and brackets. With line-height 10, the capitals take rows 2–6 of the line box: 2 px above, 3 px below. To centre 5 px capitals in a box, give 1 px more padding on top than on the bottom.
- **Digits:** row 0 is empty (`$` pokes into it). Rows 1–9 are the numerals, and the lowercase `a i s` take rows 4–9. The baseline is under row 9. Rows 10–11 hold `$` and `Q` tails and the comma. With line-height 14, the numerals take rows 2–10 of the line box.

Every glyph advance includes a 1 px gap on the right. The word space is 3 px in body and label and 4 px in digits.

## Character set

- Body and Label: printable ASCII 32–126, plus `× · … – — − ₂ ♪ ↑ ↓ → ← € ‘ ’ “ ”`.
- Digits: `0–9 , . : K M B T Q a i $ + - − /` and `s`, plus space. Anything else falls back to the next font in the stack, so list a fallback (`"Devo Digits", "Devo Body", monospace`).

## Checking crispness

`art/fonts/test.html` loads the woff2 files and shows sample text at `--px` 2 and 3. It also shows a block with the default font smoothing. Open it from disk.

Tested with headless Chrome (Playwright, Chrome for Testing 1248, macOS) at deviceScaleFactor 1. With `-webkit-font-smoothing: none`, every text line at `--px` 2 and 3 matched the bitmaps pixel for pixel: 0 mismatched pixels and no off-palette colours. With macOS's default smoothing, Chrome adds a faint 1 px fringe on the right and bottom edges of the strokes (glyph dilation), so set `none`. Other platforms were not tested. Windows and Linux ignore the property, but edges that sit on the grid there should also come out solid.

## Editing and rebuilding

Glyphs are plain text in `art/fonts/devo-{body,label,digits}.txt`. Each glyph starts with a `== X` line (or `== U+XXXX`, plus optional `adv=N`), followed by exactly one row per em pixel, using `#` for ink and `.` for empty. Edit a glyph, then:

```sh
python3 -m venv /tmp/fontvenv && /tmp/fontvenv/bin/pip install fonttools brotli pillow   # once, outside the repo
/tmp/fontvenv/bin/python art/fonts/build_fonts.py                                     # from the repo root
```

This validates the bitmaps (row count, required characters), writes the TTF and WOFF2 files and the 6× glyph sheets in `art/fonts/previews/`. Builds are reproducible, because the head timestamps are fixed. Without fontTools, it still validates and draws the previews. `art/fonts/bitmapfont.py` reads the same text files with Pillow only. `art/ui/build.py` uses it to set the text in the kit mock-up.

## License

Original work drawn from scratch for DEVOLUTION by its authors, with no glyphs traced or copied from another font. It may be used, modified and redistributed with the game's source. The same note is in each font's name table (copyright and license fields).
