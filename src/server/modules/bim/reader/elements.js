// What a model file says of each element: its number, name, mark, storey, material, size,
// BOQ code and quantities. A quantity that the file states comes before one that is worked
// out from the shape. Nothing is guessed: what the file does not say stays empty.
import { FileFault, numberOf, openModel, wordsOf } from "./step.js";
import { reasons, shapes } from "./shape.js";
// The parts of a building that the ERP knows. Another kind of part is named in the report.
const known = new Set(
  (
    "ACTUATOR AIRTERMINAL AIRTERMINALBOX AIRTOAIRHEATRECOVERY ALARM AUDIOVISUALAPPLIANCE BEAM BEAMSTANDARDCASE BOILER BUILDINGELEMENTPART BUILDINGELEMENTPROXY BURNER " +
    "CABLECARRIERFITTING CABLECARRIERSEGMENT CABLEFITTING CABLESEGMENT CHILLER CHIMNEY CIVILELEMENT COIL COLUMN COLUMNSTANDARDCASE COMMUNICATIONSAPPLIANCE COMPRESSOR CONDENSER " +
    "CONTROLLER COOLEDBEAM COOLINGTOWER COVERING CURTAINWALL DAMPER DISCRETEACCESSORY DISTRIBUTIONCHAMBERELEMENT DISTRIBUTIONCONTROLELEMENT DISTRIBUTIONELEMENT DISTRIBUTIONFLOWELEMENT " +
    "DOOR DOORSTANDARDCASE DUCTFITTING DUCTSEGMENT DUCTSILENCER ELECTRICAPPLIANCE ELECTRICDISTRIBUTIONBOARD ELECTRICDISTRIBUTIONPOINT ELECTRICFLOWSTORAGEDEVICE ELECTRICGENERATOR " +
    "ELECTRICMOTOR ELECTRICTIMECONTROL ELEMENTASSEMBLY ENERGYCONVERSIONDEVICE ENGINE EVAPORATIVECOOLER EVAPORATOR FAN FASTENER FILTER FIRESUPPRESSIONTERMINAL FLOWCONTROLLER FLOWFITTING " +
    "FLOWINSTRUMENT FLOWMETER FLOWMOVINGDEVICE FLOWSEGMENT FLOWSTORAGEDEVICE FLOWTERMINAL FLOWTREATMENTDEVICE FOOTING FURNISHINGELEMENT FURNITURE GEOGRAPHICELEMENT HEATEXCHANGER HUMIDIFIER " +
    "INTERCEPTOR JUNCTIONBOX LAMP LIGHTFIXTURE MECHANICALFASTENER MEDICALDEVICE MEMBER MEMBERSTANDARDCASE MOTORCONNECTION OUTLET PILE PIPEFITTING PIPESEGMENT PLATE PLATESTANDARDCASE " +
    "PROTECTIVEDEVICE PROTECTIVEDEVICETRIPPINGUNIT PUMP RAILING RAMP RAMPFLIGHT REINFORCINGBAR REINFORCINGMESH ROOF SANITARYTERMINAL SENSOR SHADINGDEVICE SLAB SLABELEMENTEDCASE SLABSTANDARDCASE " +
    "SOLARDEVICE SPACEHEATER STACKTERMINAL STAIR STAIRFLIGHT SWITCHINGDEVICE SYSTEMFURNITUREELEMENT TANK TENDON TENDONANCHOR TRANSFORMER TRANSPORTELEMENT TUBEBUNDLE UNITARYCONTROLELEMENT " +
    "UNITARYEQUIPMENT VALVE VIBRATIONISOLATOR WALL WALLELEMENTEDCASE WALLSTANDARDCASE WASTETERMINAL WINDOW WINDOWSTANDARDCASE"
  )
    .split(" ")
    .map((x) => "IFC" + x),
);
// Lines that look like a part and are none: places, openings, axes and connections.
const noPart = /^IFC(PROJECT|SITE|BUILDING|BUILDINGSTOREY|SPACE|SPATIALZONE|EXTERNALSPATIALELEMENT|OPENINGELEMENT|OPENINGSTANDARDCASE|VOIDINGFEATURE|ANNOTATION|GRID|PORT|DISTRIBUTIONPORT|VIRTUALELEMENT|STRUCTURAL\w*|PROJECTIONELEMENT|SURFACEFEATURE)$/;
// Concrete and walls: their raw faces are for the measuring rules of a later part.
const withFaces = /^IFC(FOOTING|PILE|COLUMN|BEAM|SLAB|WALL|STAIR|STAIRFLIGHT|RAMP|RAMPFLIGHT)(STANDARDCASE|ELEMENTEDCASE)?$/;
const bars = ["IFCREINFORCINGBAR", "IFCREINFORCINGMESH"];
const guidForm = /^[0-3][0-9A-Za-z_$]{21}$/;
const micro = (n) => {
  const value = Math.round(n * 1e6);
  return Number.isSafeInteger(value) && value > 0 ? value : null;
};
// Which of several stated quantities counts: the net one first.
const best = {
  volume: ["netvolume", "volume", "grossvolume"],
  area: ["netarea", "netsidearea", "area", "grossarea", "grosssidearea"],
  length: ["length"],
  weight: ["netweight", "weight", "grossweight"],
};
const kinds = { IFCQUANTITYVOLUME: "volume", IFCQUANTITYAREA: "area", IFCQUANTITYLENGTH: "length", IFCQUANTITYWEIGHT: "weight" };
const prefixes = { EXA: 1e18, PETA: 1e15, TERA: 1e12, GIGA: 1e9, MEGA: 1e6, KILO: 1e3, HECTO: 1e2, DECA: 10, DECI: 0.1, CENTI: 0.01, MILLI: 1e-3, MICRO: 1e-6, NANO: 1e-9 };
function unitsOf(m) {
  const plain = { length: 1, area: null, volume: null, weight: 1 },
    names = { LENGTHUNIT: "length", AREAUNIT: "area", VOLUMEUNIT: "volume", MASSUNIT: "weight" };
  /** The name of a unit and how many metres, square metres, cubic metres or kilograms it is. */
  function unit(ref, depth = 0) {
    const u = m.get(ref);
    if (!u || depth > 5) return null;
    if (u.type === "IFCSIUNIT") {
      const kind = names[u.args[1]],
        by = prefixes[u.args[2]] ?? 1;
      if (!kind) return null;
      return [kind, kind === "weight" ? by / 1000 : by ** { length: 1, area: 2, volume: 3 }[kind]];
    }
    if (u.type === "IFCCONVERSIONBASEDUNIT" || u.type === "IFCCONVERSIONBASEDUNITWITHOFFSET") {
      const measure = m.get(u.args[3]),
        base = unit(measure?.args[1], depth + 1),
        factor = numberOf(measure?.args[0]);
      return base && factor > 0 ? [names[u.args[1]] ?? base[0], base[1] * factor] : null;
    }
    return null;
  }
  for (const ref of m.get(m.of("IFCUNITASSIGNMENT")[0])?.args[0] ?? []) {
    const found = unit(ref);
    if (found) plain[found[0]] = found[1];
  }
  plain.area ??= plain.length ** 2;
  plain.volume ??= plain.length ** 3;
  return { ...plain, own: (ref) => unit(ref)?.[1] };
}
// Who belongs to whom, by the lines of one kind of relation.
function related(m, type, many, one) {
  const out = new Map();
  for (const id of m.of(type)) {
    const { args } = m.get(id),
      to = args[one];
    for (const x of Array.isArray(args[many]) ? args[many] : [args[many]])
      if (x?.ref && to?.ref)
        if (out.has(x.ref)) out.get(x.ref).push(to.ref);
        else out.set(x.ref, [to.ref]);
  }
  return out;
}
const sameName = (x) => x.toLowerCase().replace(/[^a-z0-9]/g, "");
export function readElements(path, { shapeVolume = true, keepSets = [] } = {}) {
  const m = openModel(path);
  if (!m.of("IFCPROJECT").length) throw new FileFault("This file has no project in it. Ask the designer to send the model again");
  const units = unitsOf(m),
    { bodyOf, rectangle } = shapes(m),
    sets = related(m, "IFCRELDEFINESBYPROPERTIES", 4, 5),
    typesOf = related(m, "IFCRELDEFINESBYTYPE", 4, 5),
    materials = related(m, "IFCRELASSOCIATESMATERIAL", 4, 5),
    codes = related(m, "IFCRELASSOCIATESCLASSIFICATION", 4, 5),
    places = related(m, "IFCRELCONTAINEDINSPATIALSTRUCTURE", 4, 5),
    parents = related(m, "IFCRELAGGREGATES", 5, 4),
    openings = new Set(m.of("IFCRELVOIDSELEMENT").map((id) => m.get(id).args[4]?.ref)),
    wanted = new Set(keepSets.map(sameName)),
    keeps = (name) => /^Pset_.*Common$/i.test(name) || /^Pset_ConcreteElementGeneral$/i.test(name) || wanted.has(sameName(name));
  // ---------- places ----------
  const nameOf = (id) => {
      const x = m.get(id);
      return wordsOf(x?.args[2]) ?? wordsOf(x?.args[7]);
    },
    found = new Map();
  function whereIs(id, depth = 0) {
    if (found.has(id)) return found.get(id);
    const at = { storey: null, building: null },
      type = m.typeOf(id);
    if (type === "IFCBUILDINGSTOREY") at.storey = nameOf(id);
    if (type === "IFCBUILDING") at.building = nameOf(id);
    const up = places.get(id)?.[0] ?? parents.get(id)?.[0];
    if (up && depth < 30) {
      const above = whereIs(up, depth + 1);
      at.storey ??= above.storey;
      at.building ??= above.building;
    }
    found.set(id, at);
    return at;
  }
  // ---------- materials, types, sets and codes ----------
  const layers = (ref) => {
      const s = m.get(ref);
      if (s?.type !== "IFCMATERIALLAYERSET") return null;
      const all = s.args[0].map((x) => m.get(x)?.args ?? []);
      return { names: all.map((a) => nameIn(a[0])), thick: all.reduce((n, a) => n + (numberOf(a[1]) ?? 0), 0) };
    },
    nameIn = (ref) => wordsOf(m.get(ref)?.args[0]),
    unique = (names) => [...new Set(names.filter(Boolean))].join(" + ").slice(0, 300) || null,
    made = new Map();
  function materialOf(ref) {
    if (made.has(ref)) return made.get(ref);
    const x = m.get(ref);
    let out = { words: null, thick: 0 };
    const set = x && (x.type === "IFCMATERIALLAYERSETUSAGE" ? layers(x.args[0]) : layers(ref));
    if (set) out = { words: unique(set.names), thick: set.thick };
    else if (x?.type === "IFCMATERIAL") out.words = wordsOf(x.args[0]);
    else if (x?.type === "IFCMATERIALLIST") out.words = unique(x.args[0].map(nameIn));
    else if (x?.type === "IFCMATERIALCONSTITUENTSET") out.words = unique((x.args[2] ?? []).map((c) => nameIn(m.get(c)?.args[2])));
    else if (x?.type === "IFCMATERIALPROFILESETUSAGE" || x?.type === "IFCMATERIALPROFILESET") {
      const s = x.type === "IFCMATERIALPROFILESET" ? x : m.get(x.args[0]);
      out.words = unique((s?.args[2] ?? []).map((c) => nameIn(m.get(c)?.args[2])));
    }
    made.set(ref, out);
    return out;
  }
  const seenSets = new Map();
  /** One set of properties as names and words, or the stated quantities. */
  function setOf(id) {
    if (seenSets.has(id)) return seenSets.get(id);
    const x = m.get(id),
      name = wordsOf(x?.args[2]) ?? "";
    let out = null;
    if (x?.type === "IFCPROPERTYSET")
      out = {
        name,
        values: Object.fromEntries(
          (x.args[4] ?? []).flatMap((p) => {
            const one = m.get(p);
            if (one?.type !== "IFCPROPERTYSINGLEVALUE") return [];
            const label = wordsOf(one.args[0]),
              value = wordsOf(one.args[2]);
            return label && value !== null ? [[label, value]] : [];
          }),
        ),
      };
    else if (x?.type === "IFCELEMENTQUANTITY") {
      const stated = {};
      for (const q of x.args[5] ?? []) {
        const one = m.get(q),
          kind = kinds[one?.type],
          label = wordsOf(one?.args[0]) ?? "",
          value = numberOf(one?.args[3]);
        if (!kind || !(value > 0)) continue;
        const factor = (one.args[2] && units.own(one.args[2])) || units[kind];
        (stated[kind] ??= []).push([label, value * factor]);
      }
      out = { name, stated };
    }
    seenSets.set(id, out);
    return out;
  }
  const typeInfo = new Map();
  function typeFacts(id) {
    if (!id) return { name: null, sets: [] };
    if (!typeInfo.has(id)) {
      const x = m.get(id);
      typeInfo.set(id, { name: wordsOf(x?.args[2]), sets: (x?.args[5] ?? []).map((s) => s.ref) });
    }
    return typeInfo.get(id);
  }
  const codeOf = (ids) => {
    for (const id of ids ?? []) {
      const x = m.get(id);
      if (x?.type === "IFCCLASSIFICATIONREFERENCE") {
        const code = wordsOf(x.args[1]) ?? wordsOf(x.args[2]);
        if (code) return code.slice(0, 80);
      }
    }
    return null;
  };
  const named = (groups, pattern) => {
    for (const g of groups)
      for (const [k, v] of Object.entries(g.values ?? {})) if (pattern.test(k) && v) return v.slice(0, 120);
    return null;
  };
  // ---------- the elements ----------
  const elements = [],
    guids = new Map(),
    leftOut = {},
    without = {},
    steel = { bars: 0, meshes: 0 };
  let openParts = 0;
  for (const type of m.types) {
    if (noPart.test(type)) {
      if (/^IFCOPENING/.test(type)) openParts += m.of(type).length;
      continue;
    }
    for (const id of known.has(type) ? m.of(type) : []) {
      const { args } = m.get(id),
        guid = args[0]?.text;
      if (type === bars[0]) steel.bars++;
      if (type === bars[1]) steel.meshes++;
      if (!guidForm.test(guid ?? "")) {
        leftOut[type] = (leftOut[type] ?? 0) + 1;
        continue;
      }
      guids.set(guid, (guids.get(guid) ?? 0) + 1);
      // The first one with a number keeps it. The others stand in the report.
      if (guids.get(guid) > 1) continue;
      const kindId = typesOf.get(id)?.[0],
        kind = typeFacts(kindId),
        groups = [...(sets.get(id) ?? []), ...kind.sets].map(setOf).filter(Boolean),
        props = groups.filter((g) => g.values),
        material = materialOf(materials.get(id)?.[0] ?? materials.get(kindId)?.[0]),
        stated = {};
      for (const g of groups)
        for (const [k, list] of Object.entries(g.stated ?? {})) (stated[k] ??= []).push(...list);
      const pick = (k) => {
          const all = stated[k] ?? [],
            one = best[k].map((n) => all.find(([label]) => sameName(label) === n)).find(Boolean) ?? all[0];
          return one ? micro(one[1]) : null;
        },
        qty = { volume: pick("volume"), area: pick("area"), length: pick("length"), weight: pick("weight") };
      let source = Object.values(qty).some((v) => v !== null) ? "MODEL" : "NONE";
      const faces = withFaces.test(type),
        body = faces || (source === "NONE" && shapeVolume) ? (openings.has(id) ? { why: "OPENINGS" } : bodyOf(args[5], args[6])) : null;
      if (source === "NONE" && shapeVolume) {
        qty.volume = body.why ? null : micro(body.volume * units.length ** 3);
        if (qty.volume !== null) source = "SHAPE";
        else {
          const why = body.why ?? "EMPTY";
          without[why] = (without[why] ?? 0) + 1;
        }
      }
      const face = (k) => (faces && body && !body.why ? Math.round(body[k] * units.length ** 2 * 1e6) : null),
        section = rectangle(args[5], args[6]),
        // A column, a pile and a footing stand on their rectangle, a beam lies along it.
        sized = section && (/^IFC(COLUMN|FOOTING|PILE)/.test(type) ? !section.lying : /^IFC(BEAM|MEMBER)/.test(type) && section.lying),
        mm = (n) => Math.round(n * units.length * 1000),
        width = (stated.length ?? []).find(([label]) => sameName(label) === "width")?.[1];
      const where = whereIs(id),
        kept = Object.fromEntries(props.filter((g) => keeps(g.name) && Object.keys(g.values).length).map((g) => [g.name, g.values]));
      elements.push({
        guid,
        localId: id,
        category: type,
        name: wordsOf(args[2]),
        tag: wordsOf(args[7]),
        storey: where.storey,
        building: where.building,
        material: material.words,
        typeName: kind.name ?? wordsOf(args[4]),
        grade: named(props, /^(concrete ?|strength ?|material ?)?(grade|strength ?class)$/i) ?? /\bM ?-?\d{2,3}\b/.exec(material.words ?? "")?.[0] ?? null,
        size:
          named(props, /^(size|dimensions?|section)$/i) ??
          (sized ? section.sides.map(mm).join(" × ") + " mm" : null),
        thickness:
          material.thick > 0 ? mm(material.thick) : width > 0 && /^IFC(WALL|SLAB|PLATE|COVERING)/.test(type) ? Math.round(width * 1000) : null,
        code: codeOf(codes.get(id)) ?? codeOf(codes.get(kindId)),
        props: Object.keys(kept).length ? kept : null,
        ...qty,
        source,
        side: face("side"),
        bottom: face("bottom"),
        top: face("top"),
      });
    }
    // A kind of part that the ERP does not know: it starts like a part, with its own number.
    if (!known.has(type) && /^IFC/.test(type) && !/^IFCREL|TYPE$|STYLE$/.test(type)) {
      const first = m.get(m.of(type)[0]);
      if (first.args.length >= 7 && guidForm.test(first.args[0]?.text ?? "") && m.typeOf(first.args[5]) === "IFCLOCALPLACEMENT")
        leftOut[type] = m.of(type).length;
    }
  }
  if (!elements.length) throw new FileFault("This model file has no building elements in it");
  const count = (test) => elements.filter(test).length;
  return {
    elements,
    report: {
      schema: m.schema,
      hash: m.hash,
      sizeBytes: m.size,
      elements: elements.length,
      stated: count((e) => e.source === "MODEL"),
      worked: count((e) => e.source === "SHAPE"),
      without: count((e) => e.source === "NONE"),
      reasons: Object.entries(without).map(([code, n]) => ({ code, words: reasons[code], count: n })),
      tagged: count((e) => e.tag),
      onStorey: count((e) => e.storey),
      coded: count((e) => e.code),
      described: count((e) => e.material && (e.size || e.thickness)),
      faces: count((e) => e.side !== null),
      storeys: m.of("IFCBUILDINGSTOREY").map(nameOf).filter(Boolean),
      buildings: m.of("IFCBUILDING").map(nameOf).filter(Boolean),
      repeated: [...guids].filter(([, n]) => n > 1).map(([guid, n]) => ({ guid, count: n })).slice(0, 200),
      repeatedCount: [...guids.values()].filter((n) => n > 1).length,
      leftOut: Object.entries(leftOut).map(([category, n]) => ({ category, count: n })),
      openings: openParts,
      steel,
    },
  };
}
