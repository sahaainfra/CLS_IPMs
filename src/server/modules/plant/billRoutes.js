import {
  addBillFile,
  changeBill,
  createBill,
  listBills,
  machineCostPage,
  payOutside,
  readBill,
  submitBill,
  waitingBills,
} from "./serviceBills.js";
const base = "/plant/service-bills";
export const billRoutes = [
  ["get", base, (d, a, r) => listBills(d, a, r.query)],
  ["get", base + "/waiting", (d, a, r) => waitingBills(d, a, r.query)],
  [
    "get",
    base + "/:id",
    (d, a, r) => readBill(d, a, r.params.id, r.query.projectId),
  ],
  [
    "get",
    "/plant/equipment/:id/service-cost",
    (d, a, r) => machineCostPage(d, a, r.params.id, r.query.projectId),
  ],
  ["post", base, (d, a, r) => createBill(d, a, r.body), 201],
  ["patch", base + "/:id", (d, a, r) => changeBill(d, a, r.params.id, r.body)],
  [
    "post",
    base + "/:id/files",
    (d, a, r, key) => addBillFile(d, a, r.params.id, r.body, key),
    201,
  ],
  [
    "post",
    base + "/:id/submit",
    (d, a, r, key) => submitBill(d, a, r.params.id, r.body, key),
  ],
  [
    "post",
    base + "/:id/paid-outside",
    (d, a, r) => payOutside(d, a, r.params.id, r.body),
  ],
];
