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
| `countersunk-chipboard-screw-4x20.stl` | chipboard screw 4 x 20, countersunk, with a cross | 20 long, thread 4 and core 2.5, head 8 wide and 2.5 high | pitch of the thread, shape of the tip |
| `countersunk-chipboard-screw-4x35.stl` | chipboard screw 4 x 35, countersunk, with a cross | 35 long, thread 4 and core 2.5, head 8 wide and 2.5 high | pitch of the thread, shape of the tip |
| `countersunk-chipboard-screw-4x50.stl` | chipboard screw 4 x 50, countersunk, with a cross | 50 long, thread 4 and core 2.5, head 8 | plain shank, pitch of the thread, shape of the tip |
| `wall-plug-6x30-with-rim.stl` | wall plug 6 x 30 with a rim, for a hole of 6 | 30 long, body 6, bore 2.6, rim 9.7 wide and 0.6 thick, barbs up to 10 wide | shape of the ribs, the barbs and the slits |
| `fluted-wooden-dowel-8x30.stl` | wooden dowel 8 x 30 with grooves, both ends alike | 30 long, 8 wide | shape of the grooves and the ends |
| `furniture-connecting-screw-7x60.stl` | furniture screw 7 x 60 for a hex key of 4, for a hole of 7 and a pilot of 5 | 60 long, thread 7 and core 4.7, head 10 wide and 1.6 high with a cone of 120 degrees | pitch of the thread, plain shank, blunt pin at the end |
| `cam-15-for-18-mm-wood.stl` | cam 15 for wood of 18 mm. Its drive is at z = 0, its open side looks to +x | 15 wide, 13.2 high, middle of the bolt 9 from the drive | shape of the walls inside; it grips at 118 degrees clockwise, seen from the drive |
| `cam-bolt-for-a-5-mm-hole-24-mm-bolt.stl`, `...-sleeve.stl` | bolt for this cam and its sleeve, 24 mm from the wood to the middle of the cam | thread 11 long for a hole of 5, collar to head 20, head 6.4 wide and 2.7 high, neck 3.5 | shape of the collar, the ribs and the sleeve |
| `socket-head-cap-screw-m4x14.stl` | cap screw M4 x 14 for a hex key of 3. Drawn hole: 3.3 where it is tapped, 4.5 where the screw goes through | 14 long, pitch 0.7, head 7 wide and 4 high | shape of the end and the edges |
| `knurled-thumb-screw-m4x10.stl` | flat thumb screw M4 x 10, for the same holes | 10 long, pitch 0.7, head 16 wide and 3.5 high | shape of the knurl |
| `esp32-board-30-pins-*.stl` | ESP32 board with 2 x 15 pins and a USB-C socket | 51.6 x 28.5 x 1.6, rows 25.4 apart, first pin 10.6 from the USB edge, holes 3 | place of the first pin and the holes within 0.7, small parts |
| `bme280-sensor-board-4-pins-*.stl` | BME280 board: VIN, GND, SCL, SDA | 13 x 10.5 x 1.6, pins 1.4 from the edge, hole 3 | small parts |
| `header-pin-soldered.stl` | one pin of a strip, with its solder | 11.5 long, for a pitch of 2.54 | shape of the solder |
| `usb-c-plug-straight-with-cable-*.stl` | USB-C plug with the beginning of its cable | shell 6.65 past the grip, grip 10.5 x 7 x 19, cable 4.5 | ribs of the grip |

The boards have their underside at z = 0 and the edge at x = 0; pins and strips point down, as they are sold ready soldered. The plug
goes in towards -z. The curves of the boards, the pin and the plug are at most 0.04 mm off, which keeps the files small.

The screw is wider than the bore of the plug and the barbs are wider than the hole. That is right: the screw spreads the plug, and the
barbs bend in.
