import { workerData, parentPort } from "node:worker_threads";
import { toWorkbook } from "../../../../client/platform/print/toXlsx.js";
const { rows, prepared } = workerData;
const columns = [
  "No.",
  "id",
  "English",
  "Meaning",
  "Telugu",
  "Telugu OK?",
  "Correct Telugu",
  "Hindi",
  "Hindi OK?",
  "Correct Hindi",
  "Checked by",
  "State",
].map((label) => ({ label }));
const parts = toWorkbook([
  {
    name: "Words",
    columns,
    rows: rows.map((r) => [
      r.num ?? "",
      r.id,
      r.en,
      r.meaning,
      r.te,
      "",
      "",
      r.hi,
      "",
      "",
      "",
      r.state,
    ]),
  },
  {
    name: "Sign-off",
    columns: ["Prepared by", "Checked by", "Approved by"].map((label) => ({
      label,
    })),
    rows: [[prepared, "", ""]],
  },
]);
parentPort.postMessage(Buffer.concat(parts));
