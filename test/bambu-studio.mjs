/**
 * The part list of Bambu Studio's guide, worked out from a file's two JSON the way its source does (v02.09.02.65,
 * AssemblyStepsJson.cpp and AssemblyStepsUtils.cpp): [{ name, steps }], empty steps being "Unassembled".
 *
 * Every object loaded gets a number of its own at runtime: it takes three, its instance one, each volume one. `first` is
 * the first object's; it depends on what ran before. A step's child is looked for by object_id among these numbers,
 * then at object_idx if the name is the same, then by name. The final assembly does not count as a step.
 */
export function partList(model, guide, first) {
  let id = first;
  const objects = model.nodes.map((n) => {
    const own = { name: n.name, id };
    id += 4 + n.nodes.length;
    return own;
  });
  const resolve = (c) => {
    const by = c.object_id ? objects.findIndex((o) => o.id === c.object_id) : -1;
    return by >= 0
      ? by
      : objects[c.object_idx]?.name === c.name
        ? c.object_idx
        : objects.findIndex((o) => o.name === c.name);
  };
  const steps = guide.items
    .filter((i) => !i.is_final_assembly)
    .map((i) => ({ step: i.step, has: new Set(i.children.map(resolve)) }));
  return objects.map((o, i) => ({ name: o.name, steps: steps.filter((s) => s.has.has(i)).map((s) => s.step) }));
}
