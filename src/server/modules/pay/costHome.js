import { buildHome } from "../../platform/widgets/home.js";
export function payHome(actor, projectId, projects, clock, read) {
  return buildHome(actor, {
    module: "pay",
    projectId,
    sections: {
      permission: "pay.report.cost",
      clock,
      projects,
      load() {
        const { tiles, trend, ...extra } = read();
        return {
          tiles: Object.entries(tiles).map(([key, value]) => ({ key, value })),
          chart: trend,
          extra: { ...extra, trend, summary: tiles },
        };
      },
    },
  });
}
