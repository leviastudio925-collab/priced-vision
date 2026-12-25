# PRICED VISION

**Your world. Your price.**

Walk through Old Town and pick up a record at Nightshift Records. The street stays the same, but your subscription determines what you see along the way.

![Old Town at dusk in Plus mode](preview/Plus.png)

| Plan | Demo price | Street view |
| --- | --- | --- |
| Free | $0 | A low-resolution night walk with pop-ups, projections and flickering signs |
| Plus | $4.99/month | A sharper dusk scene with ads on walls and sidewalks |
| Pro | $9.99/month | Daylight, natural shadows and an ad-free street |

Each paid plan has a ten-second trial. The checkout is a simulation. It never collects payment information or charges anyone.

## Build and run offline

Use Python 3.9 or later. From the repository root, run the following command.

```sh
python source/build.py
```

On Windows, you can also run `py source/build.py`. The script only uses the Python standard library. It bundles the code, 3D models, images and libraries into **`Nightshift.html`** in the repository root. Open that file in a WebGL 2 browser such as Chrome or Edge. No local server or network connection is needed.

Each build overwrites the generated HTML. Make edits in `source/` and keep both `preview/Plus.png` and `preview/Pro.png` in place.

## Explore

Start at the bus stop. Find the record with two smiling faces, then press **E** near it to collect it. Return to the bus stop to start again.

| Action | Control |
| --- | --- |
| Walk and look around | WASD or arrow keys, drag to look |
| Sprint or jump | Shift or Space |
| Switch camera | F |
| Select Free, Plus or Pro | 1, 2 or 3 |
| Close an ad | X |
| Toggle the interface or music | H or M |

## Project layout

- [Scene and camera](source/main.js), [walking controls](source/walk.js) and [street interactions](source/street.js)
- [District rendering](source/district.js), [ad projections](source/plus-ads.js) and [plan transitions](source/tier-transition.js)
- [Loading screen](source/entry.js), [navigation](source/hud.js) and [plan access](source/access.js)
- [Models and textures](source/assets), [popup artwork](source/popups) and [bundled libraries](source/vendor)
- [Page template](source/index.template.html), [module list](source/modules.json) and [offline builder](source/build.py)

The internal asset directories `free`, `pro` and `ultra` correspond to Free, Plus and Pro, respectively.

[中文操作与构建说明](使用说明.txt)
