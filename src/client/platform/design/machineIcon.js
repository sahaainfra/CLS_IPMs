/** @type {Record<string,[string,RegExp]>} */
const icons = {
  EXC: ["excavator", /excavator|poclain/i],
  BHL: ["backhoe", /backhoe|jcb|loader/i],
  CRN: ["crane", /crane|hoist|tower/i],
  TIP: ["tipper", /tipper|dumper|hywa/i],
  TMX: ["transit-mixer", /transit mixer|mixer truck/i],
  ROL: ["roller", /roller|compactor/i],
  GRD: ["grader", /grader/i],
  BPL: ["batching-plant", /batching plant/i],
  DGS: ["dg-set", /dg set|generator|genset/i],
  WTK: ["water-tanker", /water tanker|bowser/i],
  CPM: ["concrete-pump", /concrete pump|boom pump/i],
  MCH: ["machine", /$^/],
};
// Only untyped, legacy class previews use words. A stored type always wins.
export function machineIcon(input = {}) {
  const type = input.machineType ?? input.machine_type;
  const prefix = [input.category?.prefix, input.category, input.classCode]
    .map((v) => String(v).split("-")[0].toUpperCase())
    .find((k) => Object.hasOwn(icons, k));
  const match =
    type != null
      ? icons[type]
      : (icons[prefix] ??
        Object.values(icons).find(([, re]) => re.test(input.className || "")));
  return "erp.cx." + (match?.[0] || "machine");
}
