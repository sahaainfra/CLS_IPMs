export const rmcView = "rmc.register.view";
export const rmcFlag = "ff.rmc.p2002";
export const metrics = {
  concrete: {
    label: "Concrete today",
    page: "batches",
    icon: "erp.cx.batching-plant",
  },
  waiting: {
    label: "Requests waiting",
    page: "requisitions",
    icon: "FileText",
    tone: "muted",
  },
  mixers: {
    label: "Transit mixers out",
    page: "delivery-tickets",
    icon: "erp.cx.transit-mixer",
  },
  overLimit: {
    label: "Batches over limit",
    page: "consumption",
    icon: "TriangleAlert",
    tone: "error",
  },
};
export const steps = [
  "Requested",
  "Approved",
  "Batched",
  "Dispatched",
  "At site",
  "Received",
];
export const pathFor = (key) => "/rmc/" + metrics[key].page;
export const recordLink = (key, project, id) =>
  pathFor(key) + "?" + new URLSearchParams({ project, id, q: key });
