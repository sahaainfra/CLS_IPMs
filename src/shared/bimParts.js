// The parts of a building in plain words. A kind that is not in this list is shown as
// "Other parts": the page never shows the code of the file format.
const words = {
  FOOTING: "Footings",
  PILE: "Piles",
  COLUMN: "Columns",
  BEAM: "Beams",
  SLAB: "Slabs",
  WALL: "Walls",
  STAIR: "Stairs",
  STAIRFLIGHT: "Stair flights",
  RAMP: "Ramps",
  ROOF: "Roofs",
  DOOR: "Doors",
  WINDOW: "Windows",
  CURTAINWALL: "Curtain walls",
  COVERING: "Floor, wall and ceiling finishes",
  RAILING: "Railings",
  MEMBER: "Steel members",
  PLATE: "Plates",
  REINFORCINGBAR: "Steel bars",
  REINFORCINGMESH: "Steel mesh",
  PIPESEGMENT: "Pipes",
  PIPEFITTING: "Pipe fittings",
  DUCTSEGMENT: "Ducts",
  DUCTFITTING: "Duct fittings",
  CABLECARRIERSEGMENT: "Cable trays",
  SANITARYTERMINAL: "Sanitary fittings",
  LIGHTFIXTURE: "Lights",
  FURNITURE: "Furniture",
  BUILDINGELEMENTPROXY: "Parts without a kind",
};
export const partWord = (category) => words[String(category).replace(/^IFC/, "").replace(/(STANDARD|ELEMENTED)CASE$/, "")] ?? "Other parts";
export const partWords = [...Object.values(words), "Other parts"];
export const sourceWords = {
  MODEL: "From the file",
  SHAPE: "Worked out from the shape, check",
  NONE: "No quantity",
};
/** Thousandths as they leave the module, from the millionths of the table. */
export const milli = (micro) => (micro === null || micro === undefined ? null : Math.round(micro / 1000));
export const figure = (thousandths) =>
  thousandths === null || thousandths === undefined
    ? "—"
    : (thousandths / 1000).toLocaleString("en-IN", { minimumFractionDigits: 3, maximumFractionDigits: 3 });
export const quantityUnits = { volume: "m³", area: "m²", length: "m", weight: "kg" };
/** The lists of the reading on paper. */
export const partColumns = [
  { key: "storey", label: "Storey", width: 20 },
  { key: "part", label: "Part", width: 24 },
  { key: "count", label: "Number", type: "number", width: 10 },
  { key: "volume", label: "Volume (m³)", type: "quantity", width: 14 },
  { key: "area", label: "Area (m²)", type: "quantity", width: 14 },
  { key: "length", label: "Length (m)", type: "quantity", width: 14 },
  { key: "weight", label: "Weight (kg)", type: "quantity", width: 14 },
  { key: "source", label: "Quantity", width: 26 },
];
export const elementColumns = [
  { key: "tag", label: "Mark", width: 20 },
  { key: "name", label: "Name", width: 26 },
  { key: "storey", label: "Storey", width: 16 },
  { key: "part", label: "Part", width: 18 },
  { key: "size", label: "Size", width: 18 },
  ...partColumns.slice(3),
];
