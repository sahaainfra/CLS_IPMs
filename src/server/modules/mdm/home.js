import { scope } from "./access.js";
import { buildHome } from "../../platform/widgets/home.js";
import { can } from "../../platform/authz/index.js";
import {
  categories,
  filters,
  mdmView,
  pageFor,
} from "../../../shared/mdmPages.js";
import { store, today } from "../updates/store.js";
import { readPage, closed } from "./pages.js";

const steps = ["Requested", "Code given", "Checked", "Approved", "Live"];
function queue(deps, a, project) {
  const s = store(deps, a);
  return s
    .all(
      `SELECT t.id,t.title,t.detail AS meta,t.due,t.link,t.permission,u.name AS owner,m.kind,s.id AS requestId,w.status AS approval,
 (SELECT count(*) FROM wf_tasks x WHERE x.instance_id=w.id AND x.cycle=w.cycle AND x.action='approve') AS checks
 FROM ui_work_items t JOIN iam_users u ON u.id=t.user_id AND u.company_id=t.company_id
 LEFT JOIN mdm_item_specs s ON s.id=t.id AND s.company_id=t.company_id
 LEFT JOIN mdm_work m ON m.company_id=t.company_id AND m.id=t.id
 JOIN wf_instances w ON w.doc_id=t.id AND w.company_id=t.company_id AND w.doc_type IN ('MDM_WORK','MDM_CHANGE') AND w.deleted_at IS NULL
 WHERE t.company_id=? AND t.project_id=? AND t.module='mdm' AND t.deleted_at IS NULL AND (m.id IS NOT NULL OR t.completed_at IS NULL)
 ORDER BY CASE m.kind WHEN 'request' THEN 1 WHEN 'duplicate' THEN 2 WHEN 'rate' THEN 4 ELSE 3 END,t.due,t.id`,
      s.c,
      project,
    )
    .filter((r) => can(a, r.permission, { projectId: project }))
    .map((r) => {
      const status = closed(r.approval)
        ? "Done"
        : r.approval === "RETURNED"
          ? "Waiting"
          : r.kind !== "request" && r.due < today(deps)
            ? "Late"
            : "Progress";
      const at =
        r.approval === "APPROVED"
          ? r.kind === "rate"
            ? 4
            : 3
          : r.requestId
            ? 0
            : r.checks
              ? 2
              : 1;
      return {
        ...r,
        project,
        status,
        label: status === "Progress" ? "In progress" : status,
        stepBar: { steps, at },
      };
    });
}
export function mdmHome(deps, a, projectId = "all", launch = false) {
  const { available } = scope(deps, a, "items", projectId),
    s = store(deps, a);
  return buildHome(a, {
    module: "mdm",
    projectId,
    deps: launch ? undefined : deps,
    sections: {
      clock: deps.clock,
      permission: mdmView,
      projects: available,
      load: ({ projects }) => {
        const work = projects.flatMap((p) => queue(deps, a, p.code));
        const byProject = Object.fromEntries(
          projects.map(({ code }) => {
            const part = work.filter((r) => r.project === code);
            return [
              code,
              {
                open: part.filter((x) => x.status !== "Done").length,
                late: part.filter((x) => x.status === "Late").length,
              },
            ];
          }),
        );
        const extra = {
          available,
          byProject,
          canCreate: projects.some((p) =>
            can(a, mdmView, { projectId: p.code }),
          ),
        };
        if (launch) return { extra };
        const tiles = Object.entries(filters).flatMap(([key, [page]]) => {
          const { path, permission } = pageFor(page);
          if (!projects.every((p) => can(a, permission, { projectId: p.code })))
            return [];
          const values = projects.map(
            (p) =>
              readPage(
                deps,
                a,
                page,
                { projectId: p.code, filter: key },
                false,
                true,
              ).total,
          );
          const formula = {
            inUse: "Active items in the selected projects",
            requests: "New item requests awaiting approval",
            duplicates: "Open proposals to merge two item codes",
            missingTax: "Active items missing either HSN or GST, counted once",
          }[key];
          return [
            {
              key,
              permission,
              values,
              value: values.reduce((n, v) => n + v, 0),
              formula,
              link: path + "?q=" + key,
            },
          ];
        });
        const counts = projects.map((p) =>
          s.all(
            `SELECT x.category,count(*) AS n FROM mdm_items i JOIN mdm_item_profiles x ON i.id=x.id AND i.company_id=x.company_id WHERE i.company_id=? AND i.project_id=? AND i.in_use=1 AND i.deleted_at IS NULL AND x.deleted_at IS NULL GROUP BY x.category`,
            s.c,
            p.code,
          ),
        );
        const chart = {
          titleKey: "Items in use by category",
          data: categories.map((k) => [
            k,
            ...counts.map((rows) => rows.find((r) => r.category === k)?.n ?? 0),
          ]),
        };
        const chips = ["all", "late", "waiting", "done"].map((key) => ({
          key,
          count: work.filter(
            (r) => key === "all" || r.status.toLowerCase() === key,
          ).length,
        }));
        return { tiles, work, chart, chips, extra };
      },
    },
  });
}
