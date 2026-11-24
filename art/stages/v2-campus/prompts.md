# Tech Campus · Night Shift

The built-in ImageGen tool generated `source.png` using the Basement and Garage composites as style references.

## Generation prompt

Create an original, full-bleed 16:9 static background for a 480×270 side-on game stage in DEVOLUTION. The two images are style references only for Night Shift (Basement and Garage); ignore desks, people and existing room layouts. Match their deep blue/mauve shadows, amber practical lamps, crisp solid-cluster 16-bit pixel art with chunky hand-stepped edges. 

A fully empty big tech campus atrium at midnight in rain. Expensive, forced fun, quietly lonely. Wide straight-on stage-set with a thin readable ceiling, an elevated glass meeting-room mezzanine across left/center, and strip windows across the upper back wall showing rain, little parked vehicles, car park pavement with warm pole lamps and warm horizontal puddle reflections. Distinct visual subject: beginning in the upper mezzanine near x=161 y=53, a broad low, colorful molded coral-and-marigold indoor slide curves DOWN AND LEFT in a long continuous S into a sunken ball pit at the far left at x=12–82 y=114–152. From x=92 to 166 the slide must stay ABOVE y=90. Landing, clusters of colored balls, and one slumped purple beanbag at x<90 only. Far right beyond x=430 has an amber lit badge access entrance and another slumped teal beanbag. By x=290–381 above y=92 on a faced wall near the rainy window, leave a mount for a faded small corporate 'BE BOLD' slogan. Each meeting-room door has a lit badge reader. A little brass or mauve finish contrasted with midnight-indigo glass and cyan window light. Readable silhouette hierarchy, narrow shadowed ceiling beam and quiet clean upscale wood/acoustic trim. 
Strict coordinates in the 480×270 target: horizontal rear wall/floor seam at y=138 so open floor occupies the ENTIRE lower half. x=92–275, y=94–132 is totally plain medium-dark muted mauve wall for the game to add props. From x=92 through x=430 below y=138, absolutely empty walkable floor from back to front, matte indigo-gray broad carpet tiles with just a few low-contrast seams and patches. Give the eye room to read future foreground sprites. Keep the slide visible on the left of the central x=92–392 crop. Keep plant silhouettes, if any, right against the edges. No game characters, desks, frame, overlay, pasted reference assets, cinematic gradients, AA, airbrush, micrograin, point noise, grunge, modern render effect. Crisp coordinated native pixel clusters, mostly dark, restrained lighting.

## Native pixel pass

Run `python3 art/stages/v2-campus/snap.py` with Pillow to rebuild the three stage layers and both 3× previews. The pass registers the wall/floor boundary at y=138, reserves the entire runtime prop wall, snaps to the Night Shift palette without dithering, and paints back the details lost during resampling.

The clean preview shows the ambient plate, screen-blended practical lights and edge foreground. The composite adds occupied junior-dev and intern slots, the founder desk and then the official guide overlay. All other station and wall-prop boxes remain empty for inspection.
