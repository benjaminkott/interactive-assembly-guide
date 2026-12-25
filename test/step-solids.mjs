/** Small STEP files for the tests, one for each kind of surface, and what their solids measure. */
const { PI, sqrt, atan } = Math;
const all = (list) => `(${list.join(",")})`;
const num = (x) => (Number.isInteger(x) ? `${x}.` : String(x).replace("e", "E"));

/** A file with one product and the solid that `make` writes; `unit` is that of angles. */
function file(make, { degrees = false, name = "Thing" } = {}) {
  const lines = [];
  const add = (text) => {
    lines.push(`#${lines.length + 1}=${text};`);
    return `#${lines.length}`;
  };
  const p = (at) => add(`CARTESIAN_POINT('',${all(at.map(num))})`);
  const d = (to) => add(`DIRECTION('',${all(to.map(num))})`);
  const frame = (o, z = [0, 0, 1], x = [1, 0, 0]) => add(`AXIS2_PLACEMENT_3D('',${p(o)},${d(z)},${d(x)})`);
  const corner = (at) => add(`VERTEX_POINT('',${p(at)})`);
  const circle = (o, r, z, x) => add(`CIRCLE('',${frame(o, z, x)},${num(r)})`);
  const line = (o, to) => add(`LINE('',${p(o)},${add(`VECTOR('',${d(to)},1.)`)})`);
  const edge = (a, b, curve, same = true) => add(`EDGE_CURVE('',${a},${b},${curve},${same ? ".T." : ".F."})`);
  /** A loop of edges; one that starts with "-" is run backwards. */
  const loop = (...edges) =>
    add(
      `FACE_BOUND('',${add(`EDGE_LOOP('',${all(edges.map((e) => add(`ORIENTED_EDGE('',*,*,${e.replace("-", "")},${e[0] === "-" ? ".F." : ".T."})`)))})`)},.T.)`,
    );
  const face = (surface, bounds, same = true) =>
    add(`ADVANCED_FACE('',${all(bounds)},${surface},${same ? ".T." : ".F."})`);
  const plane = (o, z, x) => add(`PLANE('',${frame(o, z, x)})`);
  const solid = (faces, id = "Solid") => add(`MANIFOLD_SOLID_BREP('${id}',${add(`CLOSED_SHELL('',${all(faces)})`)})`);
  /** A block out of polygons. */
  const block = ([x0, y0, z0], [x1, y1, z1]) => {
    const c = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => p([i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0]));
    return add(
      `CLOSED_SHELL('',${all(
        [
          [0, 2, 3, 1],
          [4, 5, 7, 6],
          [0, 1, 5, 4],
          [2, 6, 7, 3],
          [0, 4, 6, 2],
          [1, 3, 7, 5],
        ].map((f) =>
          add(`FACE('',(${add(`FACE_OUTER_BOUND('',${add(`POLY_LOOP('',${all(f.map((i) => c[i]))})`)},.T.)`)}))`),
        ),
      )})`,
    );
  };
  const items = [make({ add, p, d, frame, corner, circle, line, edge, loop, face, plane, solid, block })].flat();
  const mm = add("(LENGTH_UNIT()NAMED_UNIT(*)SI_UNIT(.MILLI.,.METRE.))");
  const radian = add("(NAMED_UNIT(*)PLANE_ANGLE_UNIT()SI_UNIT($,.RADIAN.))");
  const angle = degrees
    ? add(
        `(CONVERSION_BASED_UNIT('DEGREE',${add(`PLANE_ANGLE_MEASURE_WITH_UNIT(PLANE_ANGLE_MEASURE(${PI / 180}),${radian})`)})NAMED_UNIT(*)PLANE_ANGLE_UNIT())`,
      )
    : radian;
  const context = add(
    `(GEOMETRIC_REPRESENTATION_CONTEXT(3)GLOBAL_UNIT_ASSIGNED_CONTEXT((${mm},${angle}))REPRESENTATION_CONTEXT('',''))`,
  );
  const product = add(
    `PRODUCT_DEFINITION('','',${add(`PRODUCT_DEFINITION_FORMATION('','',${add(`PRODUCT('${name}','${name}','',())`)})`)},$)`,
  );
  add(
    `SHAPE_DEFINITION_REPRESENTATION(${add(`PRODUCT_DEFINITION_SHAPE('','',${product})`)},${add(`ADVANCED_BREP_SHAPE_REPRESENTATION('',${all(items)},${context})`)})`,
  );
  return Buffer.from(
    `ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION((''),'2;1');\nFILE_NAME('','',(''),(''),'','','');\nFILE_SCHEMA(('AUTOMOTIVE_DESIGN'));\nENDSEC;\nDATA;\n${lines.join("\n")}\nENDSEC;\nEND-ISO-10303-21;\n`,
  );
}

/** Two rings with a wall between them, and lids: what cylinders are made of. `wall` gives the wall's surface. */
const can =
  (wall, r = 10, h = 30) =>
  (s) => {
    const low = s.corner([r, 0, 0]);
    const high = s.corner([r, 0, h]);
    const a = s.edge(low, low, s.circle([0, 0, 0], r));
    const b = s.edge(high, high, s.circle([0, 0, h], r));
    const seam = s.edge(low, high, s.line([r, 0, 0], [0, 0, 1]));
    return s.solid([
      s.face(wall(s), [s.loop(a, seam, `-${b}`, `-${seam}`)]),
      s.face(s.plane([0, 0, 0], [0, 0, -1]), [s.loop(`-${a}`)]),
      s.face(s.plane([0, 0, h]), [s.loop(b)]),
    ]);
  };
/** A ball with a bore; `axis` is that of the ball's surface. */
const bored = (axis, x) => (s) => {
  const r = 4;
  const h = sqrt(84);
  const top = s.corner([r, 0, h]);
  const low = s.corner([r, 0, -h]);
  const a = s.edge(top, top, s.circle([0, 0, h], r));
  const b = s.edge(low, low, s.circle([0, 0, -h], r));
  return s.solid([
    s.face(s.add(`SPHERICAL_SURFACE('',${s.frame([0, 0, 0], axis, x)},10.)`), [s.loop(`-${a}`), s.loop(b)]),
    s.face(s.add(`CYLINDRICAL_SURFACE('',${s.frame([0, 0, 0])},4.)`), [s.loop(a), s.loop(`-${b}`)], false),
  ]);
};
/** A ring closed both ways, with a cut along each. */
const ring = (surface) => (s) => {
  const v = s.corner([25, 0, 0]);
  const long = s.edge(v, v, s.circle([0, 0, 0], 25));
  const round = s.edge(v, v, s.circle([20, 0, 0], 5, [0, -1, 0]));
  return s.solid([s.face(surface(s), [s.loop(long, round, `-${long}`, `-${round}`)])]);
};
const W = sqrt(0.5);
const ROUND = [
  [1, 0, 1],
  [1, 1, W],
  [0, 1, 1],
  [-1, 1, W],
  [-1, 0, 1],
  [-1, -1, W],
  [0, -1, 1],
  [1, -1, W],
  [1, 0, 1],
];
const KNOTS = "(3,2,2,2,3),(0.,0.25,0.5,0.75,1.)";
const tip = (degrees) => (s) => {
  const v = s.corner([10, 0, 0]);
  const a = s.edge(v, v, s.circle([0, 0, 0], 10));
  const angle = atan(0.5) * (degrees ? 180 / PI : 1);
  return s.solid([
    s.face(s.add(`CONICAL_SURFACE('',${s.frame([0, 0, 0], [0, 0, -1])},10.,${num(angle)})`), [
      s.loop(a),
      s.add(`FACE_BOUND('',${s.add(`VERTEX_LOOP('',${s.corner([0, 0, 20])})`)},.T.)`),
    ]),
    s.face(s.plane([0, 0, 0], [0, 0, -1]), [s.loop(`-${a}`)]),
  ]);
};

/** `volume` and `size` are the true ones. */
export const solids = {
  cylinder: {
    file: file(can((s) => s.add(`CYLINDRICAL_SURFACE('',${s.frame([0, 0, 0])},10.)`))),
    volume: PI * 3000,
    size: [20, 20, 30],
  },
  "tube without seams": {
    file: file((s) => {
      const rings = [
        [10, 0],
        [10, 30],
        [6, 0],
        [6, 30],
      ].map(([r, z]) => {
        const v = s.corner([r, 0, z]);
        return s.edge(v, v, s.circle([0, 0, z], r));
      });
      const [a, b, c, d] = rings;
      const wall = (r) => s.add(`CYLINDRICAL_SURFACE('',${s.frame([0, 0, 0])},${num(r)})`);
      return s.solid([
        s.face(wall(10), [s.loop(a), s.loop(`-${b}`)]),
        s.face(wall(6), [s.loop(`-${c}`), s.loop(d)], false),
        s.face(s.plane([0, 0, 0], [0, 0, -1]), [s.loop(`-${a}`), s.loop(c)]),
        s.face(s.plane([0, 0, 30]), [s.loop(b), s.loop(`-${d}`)]),
      ]);
    }),
    volume: PI * 64 * 30,
    size: [20, 20, 30],
  },
  "cone in radians": { file: file(tip(false)), volume: (PI * 2000) / 3, size: [20, 20, 20] },
  "cone in degrees": { file: file(tip(true), { degrees: true }), volume: (PI * 2000) / 3, size: [20, 20, 20] },
  ball: {
    file: file((s) =>
      s.solid([
        s.face(s.add(`SPHERICAL_SURFACE('',${s.frame([0, 0, 0])},10.)`), [
          s.add(`FACE_BOUND('',${s.add(`VERTEX_LOOP('',${s.corner([0, 0, 10])})`)},.T.)`),
        ]),
      ]),
    ),
    volume: (PI * 4000) / 3,
    size: [20, 20, 20],
  },
  "ball with a bore through its poles": {
    file: file(bored([0, 0, 1], [1, 0, 0])),
    volume: (4 / 3) * PI * 84 ** 1.5,
    size: [20, 20, 2 * sqrt(84)],
  },
  "ball with a bore beside its poles": {
    file: file(bored([0, 1, 0], [1, 0, 0])),
    volume: (4 / 3) * PI * 84 ** 1.5,
    size: [20, 20, 2 * sqrt(84)],
  },
  torus: {
    file: file(ring((s) => s.add(`TOROIDAL_SURFACE('',${s.frame([0, 0, 0])},20.,5.)`))),
    volume: 2 * PI * PI * 20 * 25,
    size: [50, 50, 10],
  },
  revolution: {
    file: file(
      ring((s) =>
        s.add(
          `SURFACE_OF_REVOLUTION('',${s.circle([20, 0, 0], 5, [0, -1, 0])},${s.add(`AXIS1_PLACEMENT('',${s.p([0, 0, 0])},${s.d([0, 0, 1])})`)})`,
        ),
      ),
    ),
    volume: 2 * PI * PI * 20 * 25,
    size: [50, 50, 10],
  },
  extrusion: {
    file: file(
      can((s) =>
        s.add(
          `SURFACE_OF_LINEAR_EXTRUSION('',${s.add(`(BOUNDED_CURVE()B_SPLINE_CURVE(2,${all(ROUND.map(([x, y]) => s.p([10 * x, 10 * y, 0])))},.CIRCULAR_ARC.,.T.,.F.)B_SPLINE_CURVE_WITH_KNOTS(${KNOTS},.UNSPECIFIED.)CURVE()GEOMETRIC_REPRESENTATION_ITEM()RATIONAL_B_SPLINE_CURVE(${all(ROUND.map((c) => c[2]))})REPRESENTATION_ITEM(''))`)},${s.add(`VECTOR('',${s.d([0, 0, 1])},1.)`)})`,
        ),
      ),
    ),
    volume: PI * 3000,
    size: [20, 20, 30],
  },
  "B-spline with weights": {
    file: file(
      can((s) =>
        s.add(
          `(BOUNDED_SURFACE()B_SPLINE_SURFACE(2,1,${all(ROUND.map(([x, y]) => all([0, 30].map((z) => s.p([10 * x, 10 * y, z])))))},.UNSPECIFIED.,.T.,.F.,.F.)B_SPLINE_SURFACE_WITH_KNOTS((3,2,2,2,3),(2,2),(0.,0.25,0.5,0.75,1.),(0.,1.),.UNSPECIFIED.)GEOMETRIC_REPRESENTATION_ITEM()RATIONAL_B_SPLINE_SURFACE(${all(ROUND.map((c) => all([c[2], c[2]])))})REPRESENTATION_ITEM('')SURFACE())`,
        ),
      ),
    ),
    volume: PI * 3000,
    size: [20, 20, 30],
  },
  "B-spline without weights": {
    // A block whose lid is a sail: a saddle over the corners 0, 0, 0 and 10.
    file: file((s) => {
      const c = [
        [0, 0, 0],
        [10, 0, 0],
        [10, 10, 0],
        [0, 10, 0],
        [0, 0, 5],
        [10, 0, 5],
        [10, 10, 15],
        [0, 10, 5],
      ];
      const v = c.map(s.corner);
      const e = (a, b) => {
        const to = c[b].map((x, i) => x - c[a][i]);
        const l = Math.hypot(...to);
        return s.edge(
          v[a],
          v[b],
          s.line(
            c[a],
            to.map((x) => x / l),
          ),
        );
      };
      const low = [e(0, 1), e(1, 2), e(2, 3), e(3, 0)];
      const up = [e(0, 4), e(1, 5), e(2, 6), e(3, 7)];
      const top = [e(4, 5), e(5, 6), e(6, 7), e(7, 4)];
      const side = [
        [0, -1, 0],
        [1, 0, 0],
        [0, 1, 0],
        [-1, 0, 0],
      ];
      return s.solid([
        s.face(s.plane([0, 0, 0], [0, 0, -1]), [s.loop(...[...low].reverse().map((x) => `-${x}`))]),
        ...side.map((n, i) =>
          s.face(s.plane(c[i], n, [0, 0, 1]), [s.loop(low[i], up[(i + 1) % 4], `-${top[i]}`, `-${up[i]}`)]),
        ),
        s.face(
          s.add(
            `B_SPLINE_SURFACE_WITH_KNOTS('',1,1,((${s.p(c[4])},${s.p(c[7])}),(${s.p(c[5])},${s.p(c[6])})),.UNSPECIFIED.,.F.,.F.,.F.,(2,2),(2,2),(0.,1.),(0.,1.),.UNSPECIFIED.)`,
          ),
          [s.loop(...top)],
        ),
      ]);
    }),
    volume: 750,
    size: [10, 10, 15],
  },
  "cylinder cut by an ellipse": {
    file: file((s) => {
      const low = s.corner([10, 0, 0]);
      const high = s.corner([10, 0, 30]);
      const a = s.edge(low, low, s.circle([0, 0, 0], 10));
      const b = s.edge(
        high,
        high,
        s.add(`ELLIPSE('',${s.frame([0, 0, 20], [-W, 0, W], [W, 0, W])},${num(10 / W)},10.)`),
      );
      const n = s.plane([0, 0, 20], [-W, 0, W], [W, 0, W]);
      return s.solid([
        s.face(s.add(`CYLINDRICAL_SURFACE('',${s.frame([0, 0, 0])},10.)`), [s.loop(a), s.loop(`-${b}`)]),
        s.face(s.plane([0, 0, 0], [0, 0, -1]), [s.loop(`-${a}`)]),
        s.face(n, [s.loop(b)]),
      ]);
    }),
    volume: PI * 2000,
    size: [20, 20, 30],
  },
  "eighth of a ball": {
    file: file((s) => {
      const r = 10;
      const v = [
        [r, 0, 0],
        [0, r, 0],
        [0, 0, r],
        [0, 0, 0],
      ].map(s.corner);
      const arc = (a, b, z, x) =>
        s.edge(
          v[a],
          v[b],
          s.add(
            `TRIMMED_CURVE('',${s.circle([0, 0, 0], r, z, x)},(PARAMETER_VALUE(0.)),(PARAMETER_VALUE(${PI / 2})),.T.,.PARAMETER.)`,
          ),
        );
      const xy = arc(0, 1, [0, 0, 1], [1, 0, 0]);
      const yz = arc(1, 2, [1, 0, 0], [0, 1, 0]);
      const zx = arc(2, 0, [0, 1, 0], [0, 0, 1]);
      const x = s.edge(v[3], v[0], s.add(`POLYLINE('',(${s.p([0, 0, 0])},${s.p([4, 0, 0])},${s.p([r, 0, 0])}))`));
      const y = s.edge(v[3], v[1], s.line([0, 0, 0], [0, 1, 0]));
      const z = s.edge(v[3], v[2], s.line([0, 0, 0], [0, 0, 1]));
      return s.solid([
        s.face(s.add(`SPHERICAL_SURFACE('',${s.frame([0, 0, 0])},10.)`), [s.loop(xy, yz, zx)]),
        s.face(s.plane([0, 0, 0], [0, 0, -1]), [s.loop(y, `-${xy}`, `-${x}`)]),
        s.face(s.plane([0, 0, 0], [-1, 0, 0], [0, 1, 0]), [s.loop(z, `-${yz}`, `-${y}`)]),
        s.face(s.plane([0, 0, 0], [0, -1, 0]), [s.loop(x, `-${zx}`, `-${z}`)]),
      ]);
    }),
    volume: (PI * 500) / 3,
    size: [10, 10, 10],
  },
  "polygons alone": {
    file: file((s) => s.add(`FACETED_BREP('Solid',${s.block([0, 0, 0], [10, 20, 30])})`)),
    volume: 6000,
    size: [10, 20, 30],
  },
  "a hollow block": {
    file: file((s) =>
      s.add(
        `BREP_WITH_VOIDS('Solid',${s.block([0, 0, 0], [10, 20, 30])},(${s.add(`ORIENTED_CLOSED_SHELL('',*,${s.block([2, 2, 2], [8, 18, 28])},.F.)`)}))`,
      ),
    ),
    volume: 6000 - 6 * 16 * 26,
    size: [10, 20, 30],
  },
  "triangles as they are": {
    file: file((s) => {
      const points = s.add(
        "COORDINATES_LIST('',8,((0.,0.,0.),(10.,0.,0.),(10.,20.,0.),(0.,20.,0.),(0.,0.,30.),(10.,0.,30.),(10.,20.,30.),(0.,20.,30.)))",
      );
      return s.add(
        `TESSELLATED_SOLID('Solid',(${s.add(`COMPLEX_TRIANGULATED_FACE('',${points},8,(),$,(),((1,2,5,6)),((1,4,3,2),(5,6,7,8)))`)},${s.add(`TRIANGULATED_FACE('',${points},8,(),$,(2,3,7,6,4,8),((1,2,3),(1,3,4),(2,5,6),(2,6,3)))`)},${s.add(`COMPLEX_TRIANGULATED_FACE('',${points},8,(),$,(),((4,1,8,5)),())`)}),$)`,
      );
    }),
    volume: 6000,
    size: [10, 20, 30],
  },
};
export const fileOf = file,
  cylinder = can((s) => s.add(`CYLINDRICAL_SURFACE('',${s.frame([0, 0, 0])},10.)`));
