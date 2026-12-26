# Gingerbread Hearth

A cozy, interactive holiday fireplace web app set inside a winter gingerbread bakery — glowing brick hearth oven, curling steam ribbons, powdered-sugar snow drifting past the front window, and synthesized Web Audio fire crackle.

No frameworks, no database, no sign-in, no external audio files.

## Features

- **Custom storybook WebP art (~500 KB total)** with transparent cutouts for the firebox arch, all 6 frosted window panes, and separate birch/oak firewood log sprites.
- **Full-bleed HTML5 Canvas compositing** with layered painterly flames (rendered via a soft offscreen buffer), pulsing ember bed, three-depth drifting snow, twinkling fairy lights, flour dust motes, and dynamic warm amber bounce light.
- **Interactive twist**:
  - **Oven-intensity slider** (`Simmer` → `Toasty` → `Baking` → `Roaring`) controls curling oven steam ribbons, flame height, amber room glow, mood darkness, and crackle cadence.
  - **Click, tap, or drag** (or press `Space`) to stir the embers with a coal-bed ripple, micro log jolt, escaping spark shower, and audio swoosh + crackle flurry.
- **Procedural Web Audio synthesizer** (`audio.js`): brick-oven rumble, sweeping flame roar, steam whisper, faint winter window breeze, stereo-panned wood crackles, and hollow wood pops.
- **Auto-hiding controls**: opens straight into the fireplace with zero popups; controls fade away after 3.6 seconds of inactivity.

## Controls

| Action | Control |
| --- | --- |
| Stir embers | Click / tap / drag on canvas, or `Space` |
| Adjust oven intensity | Bottom slider |
| Toggle sound | Speaker icon, or `M` |
| Fullscreen | Fullscreen icon, or `F` |

## Run locally

Because `index.html` uses ES modules, serve the directory over HTTP:

```sh
python -m http.server 8000
```

Then open `http://127.0.0.1:8000`.
