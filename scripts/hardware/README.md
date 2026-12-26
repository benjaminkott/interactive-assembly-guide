# Bought parts for the examples

Screws, plugs and other bought parts of the example models, drawn to the sizes that are sold. An example puts one in like this:

```js
import { hardware } from "./hardware.mjs";

const screw = await hardware("countersunk-chipboard-screw-4x50");
parts.push({ name: "Screw 1", color: "#8d939c", points: screw, at: [0, 34.45, 40], axis: [0, -1, 0] });
```

Read a file once and use its points for all equal parts: then the model stores them once. The scripts need `npm run build` first.

The files are STL in millimetres. The axis is z, the tip is at z = 0 and the head is up. A part with several colours has one file for
each colour.

| File | What it is | Sizes | Assumed |
|---|---|---|---|
| `countersunk-chipboard-screw-4x50.stl` | chipboard screw 4 x 50, countersunk, with a cross | 50 long, thread 4 and core 2.5, head 8 | plain shank, pitch of the thread, shape of the tip |
| `wall-plug-6x30-with-rim.stl` | wall plug 6 x 30 with a rim, for a hole of 6 | 30 long, body 6, bore 2.6, rim 9.7 wide and 0.6 thick, barbs up to 10 wide | shape of the ribs, the barbs and the slits |

The screw is wider than the bore of the plug and the barbs are wider than the hole. That is right: the screw spreads the plug, and the
barbs bend in.
