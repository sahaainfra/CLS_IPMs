import { pageFor, materials } from "../../../shared/rmcPages.js";
export const catalog = [];
function group(group, source, entries) {
  for (const [key, title, columns] of entries)
    catalog.push({
      key,
      title,
      group,
      source,
      permission: pageFor(source).permission,
      columns,
    });
}
group("Requests and production", "requisitions", [
  [
    "requests",
    "Concrete requests and approvals",
    "day:Date|ref:Request|description:Pour|grade:Grade|requested:Requested m³|state:Approval",
  ],
  [
    "production",
    "Production plan against requests",
    "day:Date|ref:Request|grade:Grade|requested:Requested m³|made:Made m³|balance:Balance m³|state:Plan",
  ],
]);
group("Requests and production", "batches", [
  [
    "batches",
    "Batch register with weights",
    "day:Date|ref:Batch|grade:Grade|made:Made m³|" +
      Object.entries(materials)
        .map(([k, v]) => k + ":" + v + " kg")
        .join("|"),
  ],
]);
group("Delivery", "receipt", [
  [
    "tickets",
    "Delivery tickets",
    "day:Date|ref:Ticket|truck:Mixer|grade:Grade|sent:Sent m³|state:Status",
  ],
  [
    "received",
    "Received at site, with photos",
    "day:Date|ref:Ticket|truck:Mixer|accepted:Received m³|ticket:Ticket photo|pour:Pour photo",
  ],
  [
    "rejected",
    "Rejected loads and reasons",
    "day:Date|ref:Ticket|truck:Mixer|rejected:Rejected m³|reason:Reason",
  ],
]);
group("Transit mixers and pumps", "receipt", [
  [
    "trips",
    "Transit mixer trips and turn time",
    "truck:Mixer|trips:Trips|turn:Mean turn (min)|sent:Sent m³",
  ],
]);
group("Transit mixers and pumps", "production", [
  ["pumps", "Pump hours by pour", "day:Date|truck:Pump|ref:Pour|hours:Hours"],
]);
group("Materials", "consumption", [
  [
    "weights",
    "Material used by batch and by day",
    "day:Date|ref:Batch|" +
      Object.entries(materials)
        .map(([k, v]) => k + ":" + v + " kg")
        .join("|"),
  ],
  [
    "reconciliation",
    "Reconciliation: mix, plant, store",
    "material:Material|mix:Mix kg|actual:Plant kg|issued:Store kg|variance:Difference kg|percent:Gap %|state:Status",
  ],
  [
    "scales",
    "Scale calibration",
    "ref:Scale|material:Material|day:Calibrated|due:Due|state:Status",
  ],
]);
group("Power and staff", "cost-report", [
  [
    "meters",
    "Meter readings and kWh for 1 m³",
    "day:Date|kind:Meter|value:Reading|kwh:Consumption kWh|intensity:Period kWh/m³|state:Change",
  ],
  [
    "grid",
    "Grid against DG set",
    "grid:Grid kWh|dg:DG kWh|state:DG basis|kwh:Total kWh|intensity:kWh/m³|cost:Power ₹",
  ],
  [
    "staff",
    "Plant staff and cost",
    "month:Month|name:Employee|role:Role|state:Source|cost:Month cost ₹",
  ],
]);
group("Cost", "cost-report", [
  [
    "cost",
    "Cost for 1 m³ by grade",
    "month:Month|grade:Grade|made:Made m³|material:Material ₹|power:Power ₹|staff:Staff ₹|machines:Machines ₹|other:Other ₹|rate:₹/m³|state:Status",
  ],
  [
    "close",
    "Plant cost period close",
    "month:Month|made:Made m³|cost:Cost ₹|day:Closed|state:Status",
  ],
]);
export const bplantPermissions = Object.fromEntries(
  catalog.map((r) => ["bplant-" + r.key, r.permission]),
);
