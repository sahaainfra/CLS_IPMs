// The shape of an element as flat faces with their direction. From them come the volume of
// a closed solid and its raw faces at the sides, below and on top. A shape that this reader
// does not know gives a reason and never a figure.
/** Why a shape gives no volume. The words stand in the report. */
export const reasons = {
  OPENINGS: "Openings are cut out of it",
  CUT: "Its shape is cut by another shape",
  OPEN: "Its surface is not closed",
  KIND: "This kind of shape is not read",
  EMPTY: "It has no shape",
};
class NoShape extends Error {}
const no = (why) => {
  throw new NoShape(why);
};
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  unit = (a) => {
    const l = Math.hypot(...a);
    return l > 0 ? a.map((x) => x / l) : no("KIND");
  };
// A frame: the three axes as columns, and the origin.
const world = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1], o: [0, 0, 0] },
  turn = (f, v) => [0, 1, 2].map((k) => f.x[k] * v[0] + f.y[k] * v[1] + f.z[k] * v[2]),
  put = (f, p) => turn(f, p).map((v, k) => v + f.o[k]),
  inside = (f, g) => ({ x: turn(f, g.x), y: turn(f, g.y), z: turn(f, g.z), o: put(f, g.o) });
const numbers = (x) => (Array.isArray(x) && x.every((n) => typeof n === "number" && Number.isFinite(n)) ? x : no("KIND"));
export function shapes(m) {
  const need = (ref) => m.get(ref) ?? no("KIND"),
    point = (ref) => {
      const p = numbers(need(ref).args[0]);
      return [p[0], p[1] ?? 0, p[2] ?? 0];
    },
    direction = (ref, other) => (ref ? unit(point(ref)) : other);
  function axis(ref) {
    if (!ref) return world;
    const { type, args } = need(ref),
      o = point(args[0]);
    if (type === "IFCAXIS2PLACEMENT2D") {
      const x = direction(args[1], [1, 0, 0]);
      return { x, y: [-x[1], x[0], 0], z: [0, 0, 1], o };
    }
    if (type !== "IFCAXIS2PLACEMENT3D") no("KIND");
    const z = direction(args[1], [0, 0, 1]),
      near = direction(args[2], Math.abs(z[0]) > 0.99 ? [0, 1, 0] : [1, 0, 0]),
      x = unit(sub(near, z.map((v) => v * dot(near, z))));
    return { x, y: cross(z, x), z, o };
  }
  const places = new Map();
  /** Where an element stands: through the places that it is set into. */
  function place(ref, depth = 0) {
    if (!ref) return world;
    const id = ref.ref;
    if (places.has(id)) return places.get(id);
    const { type, args } = need(ref);
    if (type !== "IFCLOCALPLACEMENT" || depth > 50) no("KIND");
    const own = axis(args[1]),
      f = args[0] ? inside(place(args[0], depth + 1), own) : own;
    places.set(id, f);
    return f;
  }
  // ---------- outlines ----------
  const round = (r) => {
    // As many corners that the area of the outline is the one of the circle.
    const n = 96,
      step = (2 * Math.PI) / n,
      own = r * Math.sqrt(step / Math.sin(step));
    return Array.from({ length: n }, (_, i) => [own * Math.cos(i * step), own * Math.sin(i * step)]);
  };
  function curve(ref) {
    const { type, args } = need(ref);
    if (type === "IFCPOLYLINE") return args[0].map((p) => point(p).slice(0, 2));
    if (type === "IFCINDEXEDPOLYCURVE") {
      const all = need(args[0]).args[0];
      if (!args[1]) return all.map((p) => numbers(p).slice(0, 2));
      // Straight pieces only: a bow is not guessed.
      if (args[1].some((s) => s?.type !== "IFCLINEINDEX")) no("KIND");
      return args[1].flatMap((s) => (s.value ?? []).map((i) => numbers(all[i - 1] ?? no("KIND")).slice(0, 2)));
    }
    if (type === "IFCCIRCLE") {
      const f = axis(args[0]);
      return round(args[1]).map((p) => put(f, [...p, 0]).slice(0, 2));
    }
    return no("KIND");
  }
  // One corner once, without the last one that closes the line.
  const tidy = (line) => {
    const out = line.filter((p, i) => !i || Math.hypot(p[0] - line[i - 1][0], p[1] - line[i - 1][1]) > 1e-9);
    if (out.length > 1 && Math.hypot(out[0][0] - out.at(-1)[0], out[0][1] - out.at(-1)[1]) <= 1e-9) out.pop();
    return out.length > 2 ? out : no("KIND");
  };
  const area2 = (line) => line.reduce((n, p, i) => n + p[0] * line[(i + 1) % line.length][1] - line[(i + 1) % line.length][0] * p[1], 0) / 2,
    way = (line, left) => (area2(line) > 0 === left ? line : line.toReversed());
  const plate = (x, y) => [[-x, -y], [x, -y], [x, y], [-x, y]];
  /** The outline of a section and its holes, in the plane of the section. */
  function section(ref) {
    const { type, args } = need(ref),
      size = (i) => (typeof args[i] === "number" && args[i] > 0 ? args[i] : no("KIND")),
      placed = (...lines) => {
        const f = axis(args[2]);
        return lines.map((l) => l.map((p) => put(f, [...p, 0]).slice(0, 2)));
      };
    let lines;
    if (type === "IFCRECTANGLEPROFILEDEF") lines = placed(plate(size(3) / 2, size(4) / 2));
    else if (type === "IFCCIRCLEPROFILEDEF") lines = placed(round(size(3)));
    else if (type === "IFCCIRCLEHOLLOWPROFILEDEF") lines = placed(round(size(3)), round(size(3) - size(4)));
    else if (type === "IFCRECTANGLEHOLLOWPROFILEDEF" && !args[6] && !args[7])
      lines = placed(plate(size(3) / 2, size(4) / 2), plate(size(3) / 2 - size(5), size(4) / 2 - size(5)));
    else if (type === "IFCARBITRARYCLOSEDPROFILEDEF") lines = [curve(args[2])];
    else if (type === "IFCARBITRARYPROFILEDEFWITHVOIDS") lines = [curve(args[2]), ...args[3].map(curve)];
    else no("KIND");
    return lines.map((l, i) => way(tidy(l), !i));
  }
  // ---------- solids: lists of faces, each a list of outlines in space ----------
  function pushed(args) {
    const lines = section(args[0]),
      f = axis(args[1]),
      far = direction(args[2], [0, 0, 1]).map((v) => v * (args[3] > 0 ? args[3] : no("KIND"))),
      low = lines.map((l) => l.map((p) => put(f, [...p, 0]))),
      high = lines.map((l) => l.map((p) => put(f, [p[0] + far[0], p[1] + far[1], far[2]]))),
      // Pushed against its own plane the solid turns inside out.
      faces = [low.map((l) => l.toReversed()), high, ...low.flatMap((l, k) => l.map((p, i) => [[p, l[(i + 1) % l.length], high[k][(i + 1) % l.length], high[k][i]]]))];
    return far[2] > 0 ? faces : faces.map((x) => x.map((l) => l.toReversed()));
  }
  const loop = (ref) => {
    const { type, args } = need(ref);
    return type === "IFCPOLYLOOP" ? args[0].map(point) : no("KIND");
  };
  const faced = (ref) =>
    need(ref).args[0].map((face) => {
      const { type, args } = need(face);
      if (type !== "IFCFACE") no("KIND");
      return args[0].map((b) => {
        const bound = need(b),
          l = loop(bound.args[0]);
        return bound.args[1] === "F" ? l.toReversed() : l;
      });
    });
  function solid(ref, depth = 0) {
    const { type, args } = need(ref);
    if (depth > 20) no("KIND");
    switch (type) {
      case "IFCEXTRUDEDAREASOLID":
        return [pushed(args)];
      case "IFCFACETEDBREP":
        return [faced(args[0])];
      case "IFCTRIANGULATEDFACESET":
      case "IFCPOLYGONALFACESET": {
        const all = need(args[0]).args[0],
          at = (i) => numbers(all[i - 1] ?? no("KIND")),
          // The closed mark and the faces stand in another order in the two.
          polygons = type === "IFCPOLYGONALFACESET",
          closed = polygons ? args[1] : args[2];
        if (closed === "F") no("OPEN");
        return [
          polygons
            ? args[2].map((x) => {
                const face = need(x);
                return face.type === "IFCINDEXEDPOLYGONALFACEWITHVOIDS"
                  ? [face.args[0].map(at), ...face.args[1].map((v) => v.map(at))]
                  : [face.args[0].map(at)];
              })
            : args[3].map((x) => [x.map(at)]),
        ];
      }
      case "IFCMAPPEDITEM": {
        const [origin, shape] = need(args[0]).args,
          target = need(args[1]);
        if (target.type !== "IFCCARTESIANTRANSFORMATIONOPERATOR3D") no("KIND");
        const [a1, a2, o, scale, a3] = target.args,
          size = scale ?? 1,
          x = direction(a1, [1, 0, 0]),
          y = direction(a2, [0, 1, 0]),
          z = direction(a3, cross(x, y)),
          f = { x, y, z, o: point(o) },
          back = axis(origin),
          // From the place where the part was drawn into the place where it is used.
          home = (p) => {
            const d = sub(p, back.o);
            return [dot(d, back.x), dot(d, back.y), dot(d, back.z)].map((v) => v * size);
          };
        return need(shape).args[3].flatMap((i) => solid(i, depth + 1).map((faces) => faces.map((face) => face.map((l) => l.map((p) => put(f, home(p)))))));
      }
      case "IFCBOOLEANCLIPPINGRESULT":
      case "IFCBOOLEANRESULT":
      case "IFCCSGSOLID":
        return no("CUT");
      case "IFCFACEBASEDSURFACEMODEL":
      case "IFCSHELLBASEDSURFACEMODEL":
        return no("OPEN");
      default:
        return no("KIND");
    }
  }
  // Half the cross products round an outline: its area with the direction that it looks to.
  const look = (l) =>
    l.reduce(
      (n, p, i) => {
        const c = cross(sub(p, l[0]), sub(l[(i + 1) % l.length], l[0]));
        return n.map((v, k) => v + c[k] / 2);
      },
      [0, 0, 0],
    );
  function measure(faces, f) {
    let volume = 0,
      whole = 0;
    const open = [0, 0, 0],
      found = { side: 0, bottom: 0, top: 0 },
      start = faces[0]?.[0]?.[0] ?? no("EMPTY"),
      looks = faces.map((lines) => {
        const n = lines.map(look).reduce((a, b) => a.map((v, k) => v + b[k]));
        volume += dot(sub(lines[0][0], start), n) / 3;
        whole += Math.hypot(...n);
        n.forEach((v, k) => (open[k] += v));
        return n;
      });
    if (Math.hypot(...open) > whole * 1e-4) no("OPEN");
    const sign = volume < 0 ? -1 : 1;
    for (const n of looks) {
      const size = Math.hypot(...n),
        up = size && (sign * dot([f.x[2], f.y[2], f.z[2]], n)) / size;
      // Up to 45 degrees a face counts as level.
      found[up > Math.SQRT1_2 ? "top" : up < -Math.SQRT1_2 ? "bottom" : "side"] += size;
    }
    return { volume: volume * sign, ...found };
  }
  /** The body of an element in the unit of the file, or why there is none. */
  function bodyOf(placement, representation) {
    try {
      const items = bodyItems(representation);
      if (!items.length) no("EMPTY");
      const f = place(placement),
        sum = { volume: 0, side: 0, bottom: 0, top: 0 };
      for (const item of items)
        for (const faces of solid(item)) {
          const one = measure(faces, f);
          for (const k of Object.keys(sum)) sum[k] += one[k];
        }
      return sum.volume > 0 ? sum : { why: "OPEN" };
    } catch (e) {
      if (e instanceof NoShape) return { why: e.message };
      // A line that is not what its name says.
      if (e instanceof TypeError || e instanceof RangeError) return { why: "KIND" };
      throw e;
    }
  }
  function bodyItems(representation) {
    const shape = m.get(representation);
    for (const r of shape?.args[2] ?? []) {
      const one = m.get(r);
      if (one?.args[1]?.text === "Body" || (one && !one.args[1])) return one.args[3] ?? [];
    }
    return [];
  }
  /** The two sides of a rectangular section, when the element is one pushed rectangle.
   *  lying: the rectangle was pushed along the ground, as the section of a beam is. Pushed
   *  upwards it is the plan of the beam, and says nothing of its section. */
  function rectangle(placement, representation) {
    const items = bodyItems(representation),
      one = items.length === 1 ? m.get(items[0]) : null,
      p = one?.type === "IFCEXTRUDEDAREASOLID" ? m.get(one.args[0]) : null;
    if (p?.type !== "IFCRECTANGLEPROFILEDEF" || !(p.args[3] > 0 && p.args[4] > 0)) return null;
    try {
      const f = inside(place(placement), axis(one.args[1])),
        up = Math.abs(turn(f, direction(one.args[2], [0, 0, 1]))[2]);
      return { sides: [p.args[3], p.args[4]], lying: up < 0.5 };
    } catch (e) {
      if (e instanceof NoShape || e instanceof TypeError) return null;
      throw e;
    }
  }
  return { bodyOf, rectangle };
}
