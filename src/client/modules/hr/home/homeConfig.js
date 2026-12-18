import { hrRows, projects } from "../../../../../seeds/demo/two-projects.js";
import { metrics } from "../people.js";
import { hr } from "../index.js";
export function homeConfig(list) {
  const byProject = projects.map((p) =>
    list.filter((r) => r.project === p.code),
  );
  const values = [list, ...byProject].map(metrics);
  return {
    titleKey: hr[0].label,
    subtitleKey: "Staff details, workers, ID proofs, attendance and leave",
    steps: ["Request", "Manager", "HR", "Done"],
    mainAction: {
      labelKey: "Add staff",
      permission: hr[5].permission,
      to: hr[5].path,
    },
    tiles: [
      "Staff and workers",
      "Present today",
      "ID proofs missing",
      "Without designation",
    ].map((labelKey, i) => {
      const page = hr[[2, 23, 37, 3][i]];
      return {
        labelKey,
        permission: page.permission,
        to: page.path,
        values: values.map((count) => count[i]),
        tone: i > 1 ? "error" : i ? "good" : "",
        query: ["", "Present", "Missing ID", "Without designation"][i],
      };
    }),
    chart: {
      titleKey: "Staff and workers",
      data: ["Staff", "Own workers", "Subcontract"].map((kind) => [
        kind,
        ...byProject.map((rows) => rows.filter((r) => r.kind === kind).length),
      ]),
    },
    rows: hrRows,
  };
}
