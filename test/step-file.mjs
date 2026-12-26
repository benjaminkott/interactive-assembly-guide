/** Writes small STEP files for the tests: assemblies of blocks, made here, so that no foreign file is needed. */

/**
 * `parts`: what there is, `{ name, blocks: [[from, to], …], color? }`, in the file's unit. `placed`: `[part, x, y, z, name?, axis?, reference?]`, a copy each, or
 * `{ name, placed: [...] }` for an assembly in the assembly. Use null for an omitted direction. Without `placed` the first part stands alone.
 */
export function stepFile({ parts, placed, name = "Product", inches = false }) {
  const lines = [];
  const add = (text) => {
    lines.push(`#${lines.length + 1}=${text};`);
    return `#${lines.length}`;
  };
  const list = (all) => `(${all.join(",")})`;
  const num = (x) => (Number.isInteger(x) ? `${x}.` : String(x));
  const point = (p) => add(`CARTESIAN_POINT('',${list(p.map(num))})`);
  const way = (p) => add(`DIRECTION('',${list(p.map(num))})`);
  const frame = (at, z = [0, 0, 1], x = [1, 0, 0]) =>
    add(`AXIS2_PLACEMENT_3D('',${point(at)},${z ? way(z) : "$"},${x ? way(x) : "$"})`);
  const app = add("APPLICATION_CONTEXT('automotive design')");
  add(`APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2000,${app})`);
  const pc = add(`PRODUCT_CONTEXT('',${app},'mechanical')`);
  const dc = add(`PRODUCT_DEFINITION_CONTEXT('part definition',${app},'design')`);
  const mm = add("(LENGTH_UNIT()NAMED_UNIT(*)SI_UNIT(.MILLI.,.METRE.))");
  const length = inches
    ? add(
        `(CONVERSION_BASED_UNIT('INCH',${add(`LENGTH_MEASURE_WITH_UNIT(LENGTH_MEASURE(25.4),${mm})`)})LENGTH_UNIT()NAMED_UNIT(${add("DIMENSIONAL_EXPONENTS(1.,0.,0.,0.,0.,0.,0.)")}))`,
      )
    : mm;
  const angle = add("(NAMED_UNIT(*)PLANE_ANGLE_UNIT()SI_UNIT($,.RADIAN.))");
  const solid = add("(NAMED_UNIT(*)SI_UNIT($,.STERADIAN.)SOLID_ANGLE_UNIT())");
  const fine = add(`UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(1.E-05),${length},'distance_accuracy_value','')`);
  const context = add(
    `(GEOMETRIC_REPRESENTATION_CONTEXT(3)GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((${fine}))GLOBAL_UNIT_ASSIGNED_CONTEXT((${length},${angle},${solid}))REPRESENTATION_CONTEXT('',''))`,
  );
  const styles = [];

  const block = ([a, b], color) => {
    const corner = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [i & 1 ? b[0] : a[0], i & 2 ? b[1] : a[1], i & 4 ? b[2] : a[2]]);
    const vertex = corner.map((p) => add(`VERTEX_POINT('',${point(p)})`));
    const edges = new Map();
    const edge = (i, j) => {
      const key = [i, j].sort().join();
      const known = edges.get(key);
      if (known) {
        return `${add(`ORIENTED_EDGE('',*,*,${known.id},${known.from === i ? ".T." : ".F."})`)}`;
      }
      const d = corner[j].map((x, k) => Math.sign(x - corner[i][k]));
      const id = add(
        `EDGE_CURVE('',${vertex[i]},${vertex[j]},${add(`LINE('',${point(corner[i])},${add(`VECTOR('',${way(d)},1.)`)})`)},.T.)`,
      );
      edges.set(key, { id, from: i });
      return add(`ORIENTED_EDGE('',*,*,${id},.T.)`);
    };
    const faces = [
      [
        [0, 2, 3, 1],
        [0, 0, -1],
      ],
      [
        [4, 5, 7, 6],
        [0, 0, 1],
      ],
      [
        [0, 1, 5, 4],
        [0, -1, 0],
      ],
      [
        [2, 6, 7, 3],
        [0, 1, 0],
      ],
      [
        [0, 4, 6, 2],
        [-1, 0, 0],
      ],
      [
        [1, 3, 7, 5],
        [1, 0, 0],
      ],
    ].map(([c, n]) => {
      const loop = add(`EDGE_LOOP('',${list(c.map((i, k) => edge(i, c[(k + 1) % 4])))})`);
      return add(
        `ADVANCED_FACE('',(${add(`FACE_BOUND('',${loop},.T.)`)}),${add(`PLANE('',${frame(corner[c[0]], n, n[0] ? [0, 1, 0] : [1, 0, 0])})`)},.T.)`,
      );
    });
    const brep = add(`MANIFOLD_SOLID_BREP('',${add(`CLOSED_SHELL('',${list(faces)})`)})`);
    if (color) {
      styles.push(
        add(
          `STYLED_ITEM('color',(${add(`PRESENTATION_STYLE_ASSIGNMENT((${add(`SURFACE_STYLE_USAGE(.BOTH.,${add(`SURFACE_SIDE_STYLE('',(${add(`SURFACE_STYLE_FILL_AREA(${add(`FILL_AREA_STYLE('',(${add(`FILL_AREA_STYLE_COLOUR('',${add(`COLOUR_RGB('',${color.map(num).join()})`)})`)}))`)})`)}))`)})`)}))`)}),${brep})`,
        ),
      );
    }
    return brep;
  };
  const product = (title, items, kind) => {
    const origin = frame([0, 0, 0]);
    const shape = add(`${kind}('',${list([origin, ...items])},${context})`);
    const definition = add(
      `PRODUCT_DEFINITION('design','',${add(`PRODUCT_DEFINITION_FORMATION('','',${add(`PRODUCT('${title}','${title}','',(${pc}))`)})`)},${dc})`,
    );
    add(`SHAPE_DEFINITION_REPRESENTATION(${add(`PRODUCT_DEFINITION_SHAPE('','',${definition})`)},${shape})`);
    return { origin, shape, definition };
  };
  const made = new Map(
    parts.map((p) => [
      p.name,
      product(
        p.title ?? p.name,
        (p.blocks ?? []).map((b) => block(b, p.color)),
        "ADVANCED_BREP_SHAPE_REPRESENTATION",
      ),
    ]),
  );
  let count = 0;
  const assembly = (title, all) => {
    const own = all.map((x) =>
      Array.isArray(x)
        ? { of: made.get(x[0]), at: x.slice(1, 4), name: x[4] ?? "", axis: x[5], reference: x[6] }
        : { of: assembly(x.name, x.placed), at: [0, 0, 0], name: x.name },
    );
    const frames = own.map(({ at, axis, reference }) => frame(at, axis, reference));
    const whole = product(title, frames, "SHAPE_REPRESENTATION");
    own.forEach(({ of, name: called }, i) => {
      const use = add(
        `NEXT_ASSEMBLY_USAGE_OCCURRENCE('${++count}','${called}','',${whole.definition},${of.definition},$)`,
      );
      const turn = add(`ITEM_DEFINED_TRANSFORMATION('','',${of.origin},${frames[i]})`);
      const related = add(
        `(REPRESENTATION_RELATIONSHIP('','',${of.shape},${whole.shape})REPRESENTATION_RELATIONSHIP_WITH_TRANSFORMATION(${turn})SHAPE_REPRESENTATION_RELATIONSHIP())`,
      );
      add(`CONTEXT_DEPENDENT_SHAPE_REPRESENTATION(${related},${add(`PRODUCT_DEFINITION_SHAPE('','',${use})`)})`);
    });
    return whole;
  };
  if (placed) {
    assembly(name, placed);
  }
  if (styles.length) {
    add(`MECHANICAL_DESIGN_GEOMETRIC_PRESENTATION_REPRESENTATION('',${list(styles)},${context})`);
  }
  return Buffer.from(
    `ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION((''),'2;1');\nFILE_NAME('test.step','2026-01-01T00:00:00',(''),(''),'','','');\nFILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }'));\nENDSEC;\nDATA;\n${lines.join("\n")}\nENDSEC;\nEND-ISO-10303-21;\n`,
  );
}
