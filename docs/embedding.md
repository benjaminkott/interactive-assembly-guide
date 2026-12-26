# Put the player on your own page

`<assembly-guide>` is a web component. It plays a guide on a plain HTML page, or in React, Vue, Svelte or a different framework:

```html
<script type="module" src="assembly-guide.js"></script>
<assembly-guide src="guide/guide.json" style="height: 640px"></assembly-guide>
```

The player loads your `guide.json` and its model files from your server. It uses no other service.

| your page | what to load |
|---|---|
| without a build | `assembly-guide.js`, a copy of `dist/standalone.js`. It contains everything, about 2.7 MB before compression |
| with a bundler | `import "@bk2k/interactive-assembly-guide";`. npm installs `@bk2k/ui`, `lit` and `three` with the package |

## Plain HTML

Copy `node_modules/@bk2k/interactive-assembly-guide/dist/standalone.js` beside your page as `assembly-guide.js`. Copy the folder of the guide as
`guide/`.

```html
<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Assembly guide</title>
<style>body { margin: 0 } assembly-guide { height: 100svh }</style>
<script type="module" src="assembly-guide.js"></script>
<assembly-guide src="guide/guide.json" hash></assembly-guide>
```

Put the folder on any web server. A page that you open from disk cannot load files. For that, use
`npx assembly-guide build guide --single guide.html`.

## A bundler

```js
import "@bk2k/interactive-assembly-guide";
```

Then write the element as above. The folder of the guide is a static file, not an import: in Vite, put it in `public/`.

## React, Vue and Svelte

These examples were tried in Chrome with Vite 8, React 19, Vue 3.5 and Svelte 5.

### React

```jsx
import { useEffect, useRef, useState } from "react";
import "@bk2k/interactive-assembly-guide";

export function Guide({ src }) {
  const element = useRef(null);
  const [step, setStep] = useState(0);
  useEffect(() => {
    const guide = element.current;
    const changed = (e) => setStep(e.detail.step);
    guide.addEventListener("step", changed);
    return () => guide.removeEventListener("step", changed);
  }, []);
  return (
    <>
      <p>Page {step}</p>
      <div style={{ height: 600 }}>
        <assembly-guide ref={element} src={src}></assembly-guide>
      </div>
    </>
  );
}
```

For TypeScript, tell JSX about the element:

```ts
import type { DetailedHTMLProps, HTMLAttributes } from "react";
import type { AssemblyGuide } from "@bk2k/interactive-assembly-guide";

declare module "react" {
  namespace JSX {
    interface IntrinsicElements {
      "assembly-guide": DetailedHTMLProps<HTMLAttributes<AssemblyGuide> & { src?: string; hash?: boolean; exports?: boolean | string }, AssemblyGuide>;
    }
  }
}
```

### Vue

```vue
<script setup>
import { ref } from "vue";
import "@bk2k/interactive-assembly-guide";

defineProps({ src: String });
const step = ref(0);
</script>

<template>
  <p>Page {{ step }}</p>
  <div style="height: 600px">
    <assembly-guide :src="src" @step="step = $event.detail.step"></assembly-guide>
  </div>
</template>
```

Tell the compiler that the element is not a Vue component:

```js
// vite.config.js
import vue from "@vitejs/plugin-vue";

export default {
  base: "./",
  plugins: [vue({ template: { compilerOptions: { isCustomElement: (tag) => tag === "assembly-guide" } } })],
};
```

### Svelte

```svelte
<script>
  import "@bk2k/interactive-assembly-guide";

  let { src } = $props();
  let step = $state(0);
</script>

<p>Page {step}</p>
<div style="height: 600px">
  <assembly-guide {src} onstep={(e) => (step = e.detail.step)}></assembly-guide>
</div>
```

### Server rendering

You can import the package in Node, but the player draws only in the browser. In Next.js, Nuxt or SvelteKit, render the
element on the client. These frameworks were not tried.

## Size

The player fills the width and height of its parent, and is at least 320 px high. Give the player or its parent a height. It changes
its layout for the space it has, also on a phone.

On a page that scrolls, the wheel and a swipe up or down scroll the page, not the model. See [what the reader can do](player.md#what-the-reader-can-do).

## Colours and theme

The player uses the design tokens of [@bk2k/ui](https://github.com/benjaminkott/bk2k-ui). Set them on your page or on an element around the player:

```css
:root {
  --bk-accent: #15803d;                  /* buttons, arrows, outlines */
  --bk-radius-scale: 0;                  /* square corners */
}
assembly-guide {
  --assembly-guide-stage-bg: #f4f1ea;    /* behind the model */
}
```

```html
<html data-theme="dark">
```

`data-theme="dark"` selects the dark colours. The [player reference](player.md#colours) has all properties.

## One file in place of a folder

`pack` puts the guide and its model files in one file:

```sh
npx assembly-guide pack guide --out drawer.guide
```

```html
<assembly-guide src="drawer.guide"></assembly-guide>
```

## Answer a choice for the reader

If a guide has [choices](../FORMAT.md#choices), your page can answer them. The reader is not asked again. The event `choose` says
what the reader selected.

```html
<assembly-guide src="guide/guide.json" choices="strips"></assembly-guide>
```

```js
document.querySelector("assembly-guide").addEventListener("choose", (e) => console.log(e.detail.ways));
```

## A guide from your own data

Give the player a guide as an object, with the property `source`:

```js
import { parseGuide } from "./assembly-guide.js";

// Built from your app's own data. Boxes need no model files.
const guide = parseGuide({
  format: "assembly-guide",
  version: 1,
  title: "Shelf on two blocks",
  parts: {
    left: { name: "Block", box: [[0, 0, 0], [20, 40, 30]], color: "#3f6f8f" },
    right: { name: "Block", box: [[80, 0, 0], [100, 40, 30]], color: "#3f6f8f" },
    board: { name: "Board", box: [[0, 0, 30], [100, 40, 36]], color: "#d9c7a3" },
  },
  steps: [{ title: "Lay the board on", view: { turn: 30, tilt: 20 }, moves: [{ what: "board", from: [0, 0, 40] }] }],
});

// The player calls read() for each model file that the guide names. It returns the bytes.
const read = async (file) => new Uint8Array(await (await fetch(`/files/${file}`)).arrayBuffer());

document.querySelector("assembly-guide").source = { guide, read };
```

`parseGuide` checks the object and throws an error with everything that is wrong. `read` can get the bytes from any source: your API, a
database, or a file that the user selected.

## Check a guide in your own tool

`problemsOf` lists all mistakes, for all sizes and ways. An editor can show each one beside its field:

```js
import { problemsOf, resolveGuide } from "@bk2k/interactive-assembly-guide/resolve.js";

for (const { path, message, kind } of problemsOf(JSON.parse(text))) {
  // path: ["steps", 2, "moves", 0, "from"], message: '"hinge" is none of the guide\'s points', kind: "name"
}
```

`path` is the place in the file. If a mistake is only in some sizes, `variants` names them. `String(problem)` is the line that the command
prints.

`resolveGuide` returns the guide for one size and one way, and the place of its steps and movements in the file:

```js
const { guide, steps, place, problems } = resolveGuide(data, { variant: "5x5", ways: ["strips"] });
steps[0];                               // { path: ["steps", 2], moves: [["steps", 2, "moves", 1]] }
place(["steps", 0, "view", "turn"]);    // ["steps", 2, "view", "turn"]
```

Both accept `objects`, a function that returns the names of the objects in a model file. `objectNames` in `archive.js` reads them. The names
of the parts are then checked too. Neither function needs a browser.

## Draw a guide in your own program

`poses.js` says where each part is at a moment. With it you can draw a guide with [three.js](https://threejs.org), without the player.
This draws step 1 half way through, into a `scene` of yours:

```js
import { Mesh, MeshStandardMaterial } from "three";
import { openPoses } from "@bk2k/interactive-assembly-guide/poses.js";
import { resolveGuide } from "@bk2k/interactive-assembly-guide/resolve.js";

const load = async (file) => new Uint8Array(await (await fetch(`guide/${file}`)).arrayBuffer());
const data = await (await fetch("guide/guide.json")).json();

const { guide } = resolveGuide(data, { ways: [] });
const poses = await openPoses(guide, load);

for (const [name, { matrix, bend }] of poses.at(1, 0.5)) {
  const { geometry, color } = poses.parts.get(name);
  const own = geometry.clone();
  bend?.(own); // only parts that bend have it
  const mesh = new Mesh(own, new MeshStandardMaterial({ color, flatShading: true }));
  mesh.matrixAutoUpdate = false;
  mesh.matrix.copy(matrix);
  scene.add(mesh);
}
```

- **Lengths** are millimetres, and z is up. A part whose matrix changes nothing is in its place in the finished product.
- **Steps count from 1**, up to `guide.steps.length`. The start, the end and the first and last page of a chapter are no steps here.
- **The share** goes from 0, before the first movement, to 1, after the last. The movements follow each other without a pause.
- **A part that is not in the map is not to be seen**: it comes in a later step, this step does not show it, or it was cut off and is
  not needed any more. Do not draw it.
- **Choices** have to be made first. `ways: []` takes the first way of each choice, `ways: ["strips"]` the one you name. A guide with
  open choices is refused.

`poses.members("lid")` lists the parts of a group, and `poses.moved(1)` the parts that step 1 moves. `poses.at(1, 0.5, ["lid"])` gives only
the parts of `lid`, and then only the movements of these parts take time.

### Many moments, as for a film

Make each mesh once. Give `bend` the finished shape as well: then it can write into the same geometry again and again, and is much faster.

```js
const meshes = new Map();
for (const [name, { geometry, color }] of poses.parts) {
  const mesh = new Mesh(geometry, new MeshStandardMaterial({ color, flatShading: true }));
  mesh.matrixAutoUpdate = false;
  scene.add(mesh);
  meshes.set(name, { mesh, finished: geometry, bent: geometry.clone() });
}

function show(step, share) {
  const now = poses.at(step, share);
  for (const [name, { mesh, finished, bent }] of meshes) {
    const pose = now.get(name);
    mesh.visible = pose !== undefined;
    if (!pose) {
      continue;
    }
    pose.bend?.(bent, finished);
    mesh.geometry = pose.bend ? bent : finished;
    mesh.matrix.copy(pose.matrix);
    mesh.matrixWorldNeedsUpdate = true;
  }
}
```

Do not change the geometries in `poses.parts`: the places are worked out from them. Clone them first.

`poses.js` also runs in Node. There the parts of a 3MF are grey, unless the guide gives them a `color`. The camera, arrows, wires and glue
are not part of it.

## Content security policy

The player runs under this policy:

```
default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:
```

- **Link the tokens of @bk2k/ui** in the page. If not, the player adds them in a `<style>` element, which the policy
  blocks:

  ```html
  <link rel="stylesheet" href="tokens.css" data-bk-tokens>
  ```

  The file is `node_modules/@bk2k/ui/dist/standalone/tokens.css`.
- **One message stays in the console**: a library tries `new Function`, is refused, and continues without it. You do not need
  `'unsafe-eval'`.
- **Printing** (`exports`) needs `style-src 'unsafe-inline'`, because the sheet has its own styles. The video does not need it.

This was tried with `dist/standalone.js`, not with a bundler's build.
