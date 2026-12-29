// The completion certificate that the subcontractor may show as experience.
// The server fills it from the closed order; the Project Manager adds remarks.
import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { printPaper } from "../core/documentFormats.js";
import { check } from "../eng/validators.js";
import { longDay } from "../proc/print.js";
import {
  certificatePath,
  closureFlag as flag,
  closureMake as make,
  closureView as view,
  paperStates,
} from "../../../shared/closure.js";
import { certificateType as type } from "../../../shared/subcontracts.js";
import {
  dead,
  finalItems,
  orderScope,
  paperOf,
  papers,
  switchedOn,
} from "./closureFacts.js";
import { accounts } from "./financeLedger.js";
import {
  freeReference,
  instanceOf,
  onlyOn,
  paperResolver,
  paperScope,
  sendPaper,
} from "./noDues.js";
import { chooseProject, ctrScope } from "./service.js";
const kind = "CERTIFICATE";
// Everything on the certificate comes from the records of the order.
function filled(g) {
  const { s, o, projectId, firm } = g,
    count = (sql, ...args) => s.one(sql, ...args).n;
  const ncrs = s.one(
    `SELECT count(*) raised,sum(CASE WHEN status IN ('CLOSED','CONCESSION_APPROVED') THEN 1 ELSE 0 END) closed FROM qa_ncrs n WHERE n.company_id=? AND n.project_id=? AND n.deleted_at IS NULL
      AND (n.ctr_wo_item_id IN (SELECT id FROM ctr_work_order_items WHERE work_order_id=?) OR (n.responsible_type='WORK_ORDER' AND n.responsible_id=?) OR (n.ctr_wo_item_id IS NULL AND n.responsible_type='SUBCONTRACTOR' AND n.responsible_id=?))`,
    s.c,
    projectId,
    o.id,
    o.id,
    firm.partner_id,
  );
  return {
    valuePaise: accounts(g).certified,
    from: o.starts_on ?? o.ordered_on,
    to: o.closed_on,
    items: finalItems(g)
      .filter((i) => i.finalMilli > 0)
      .map((i) => ({
        description: i.description,
        unit: i.unit,
        quantityMilli: i.finalMilli,
      })),
    ncrRaised: ncrs.raised,
    ncrClosed: ncrs.closed ?? 0,
    observations: count(
      "SELECT count(*) n FROM hse_observations WHERE company_id=? AND project_id=? AND responsible_id=? AND deleted_at IS NULL",
      s.c,
      projectId,
      firm.partner_id,
    ),
  };
}
export function detail(g) {
  const { paper: p, data, o, firm, s } = g;
  const { answers: _a, sentBack, ...own } = data;
  return {
    id: p.id,
    version: p.version,
    reference: p.reference,
    state: p.state,
    word: paperStates[p.state],
    projectId: g.projectId,
    project:
      s.one(
        "SELECT name FROM proj_projects WHERE company_id=? AND code=?",
        s.c,
        g.projectId,
      )?.name ?? "",
    order: o.reference,
    workOrderId: o.id,
    title: o.title ?? "",
    firm: firm.name,
    firmId: firm.id,
    maker: s.person(p.created_by)?.name ?? "",
    madeAt: p.created_at,
    approvedOn: p.approved_on,
    sentBack: p.state === "DRAFT" ? (sentBack ?? "") : "",
    ...own,
    remarks: data.remarks ?? "",
    canSubmit:
      p.state === "DRAFT" &&
      p.created_by === g.actor.userId &&
      can(g.actor, make, { projectId: g.projectId }),
    protocol: instanceOf(g, type, p.id)
      ? workflow(g.deps).protocol(g.actor, { docType: type, docId: p.id })
      : null,
  };
}
export const getCertificate = (d, r) =>
  detail(paperScope(d, r.actor, kind, r.params.id));
export function listCertificates(d, r) {
  const { project, projects } = chooseProject(
      d,
      r.actor,
      r.query.projectId,
      view,
    ),
    g = ctrScope(d, r.actor, project, view, flag),
    on = switchedOn(g);
  return {
    project,
    projects,
    enabled: on,
    orders:
      on && can(r.actor, make, { projectId: project })
        ? g.s
            .all(
              `SELECT o.*,c.name firm FROM ctr_work_orders o JOIN ctr_subcontractors f ON f.id=o.subcontractor_id JOIN mdm_catalog c ON c.id=f.partner_id
             WHERE o.company_id=? AND o.project_id=? AND o.state='CLOSED' AND o.deleted_at IS NULL
              AND NOT EXISTS(SELECT 1 FROM ctr_closures n WHERE n.work_order_id=o.id AND n.kind='${kind}' AND n.deleted_at IS NULL AND n.state NOT IN (${dead})) ORDER BY o.reference`,
              g.s.c,
              project,
            )
            // Closed before the ERP: its value is not recorded.
            .filter((o) => accounts({ ...g, o }).certified > 0)
            .map((o) => ({ id: o.id, reference: o.reference, firm: o.firm }))
        : [],
    rows: g.s
      .all(
        `SELECT n.*,o.reference "order",c.name firm FROM ctr_closures n JOIN ctr_work_orders o ON o.id=n.work_order_id JOIN ctr_subcontractors f ON f.id=o.subcontractor_id JOIN mdm_catalog c ON c.id=f.partner_id
         WHERE n.company_id=? AND n.project_id=? AND n.kind='${kind}' AND n.deleted_at IS NULL AND n.state NOT IN (${dead}) ORDER BY n.reference DESC LIMIT 100`,
        g.s.c,
        project,
      )
      .map((n) => ({
        id: n.id,
        reference: n.reference,
        order: n.order,
        firm: n.firm,
        madeAt: n.created_at,
        word: paperStates[n.state],
        valuePaise: JSON.parse(n.data).valuePaise,
      })),
  };
}
export function createCertificate(d, r, key) {
  const g = orderScope(d, r.actor, r.body?.workOrderId, make);
  onlyOn(g);
  check(g.o.state === "CLOSED", 409, "Close the work order first");
  check(!paperOf(g, kind), 409, "This work order already has its certificate");
  const data = filled(g);
  check(data.valuePaise > 0, 409, "The value of the work is not recorded");
  const id = g.s.save(papers, {
    project_id: g.projectId,
    work_order_id: g.o.id,
    reference: freeReference(g, "SCC", key),
    kind,
    data: JSON.stringify(data),
  });
  return detail(paperScope(d, r.actor, kind, id));
}
export function submitCertificate(d, r, key) {
  const g = paperScope(d, r.actor, kind, r.params.id, make);
  onlyOn(g);
  sendPaper(
    g,
    type,
    g.data.valuePaise,
    { ...g.data, ...filled(g), remarks: "", sentBack: "" },
    key,
  );
  return detail(paperScope(d, r.actor, kind, g.paper.id));
}
export const certificateResolver = (d) =>
  paperResolver(d, kind, type, certificatePath, {
    act(g, x, task, b) {
      const words = typeof b.comment === "string" ? b.comment.trim() : "";
      if (task.role === "PM")
        g.s.save(
          papers,
          { data: JSON.stringify({ ...g.data, remarks: words }) },
          g.paper,
        );
    },
    done() {},
  });
const amount = (paise) =>
  "₹" +
  (paise / 100).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
const units = (milli) =>
  (milli / 1000).toLocaleString("en-IN", {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  });
export const qualityWords = (c) =>
  c.ncrRaised
    ? `${c.ncrRaised} quality reports were raised and ${c.ncrClosed} are closed.`
    : "No quality report was raised on this work.";
export const safetyWords = (c) =>
  c.observations
    ? `${c.observations} safety observations were recorded at the site.`
    : "No safety observation was recorded against the firm.";
export function printCertificate(d, r) {
  const g = paperScope(d, r.actor, kind, r.params.id),
    c = detail(g),
    steps = c.protocol?.steps ?? [];
  return printPaper(d, r.actor, {
    formatNo: "CLS/SUB/F-04",
    docType: type,
    docId: c.id,
    projectId: c.projectId,
    issued: c.state === "APPROVED",
    q: r.query,
    data: {
      number: c.reference,
      date: longDay(c.approvedOn ?? c.madeAt.slice(0, 10)),
      party: c.firm,
      boxes: [
        [
          {
            title: "SUBCONTRACTOR",
            name: c.firm,
            rows: [["Place", g.firm.city || "—"]],
          },
          {
            title: "WORK ORDER",
            region: "number",
            rows: [
              ["Number", c.order],
              ["Project", c.projectId + " · " + c.project],
              ["Period", longDay(c.from) + " – " + longDay(c.to)],
              ["Value of the work", amount(c.valuePaise)],
            ],
          },
        ],
      ],
      before: [
        {
          title: "Certificate",
          text: `This is to certify that ${c.firm} completed the work named below under ${c.order}, from ${longDay(c.from)} to ${longDay(c.to)}. The value of the work done is ${amount(c.valuePaise)}.`,
        },
      ],
      columns: [
        { k: "item", label: "Work done", min: 90 },
        { k: "qty", label: "Quantity", min: 30 },
        { k: "unit", label: "Unit", min: 18 },
      ],
      lines: c.items.map((i) => ({
        item: i.description,
        qty: units(i.quantityMilli),
        unit: i.unit,
      })),
      after: [
        { title: "Quality", text: qualityWords(c) },
        { title: "Safety", text: safetyWords(c) },
        ...(c.remarks
          ? [{ title: "Remarks of the Project Manager", text: c.remarks }]
          : []),
      ],
      people: [
        {
          role: "Prepared by",
          name: c.maker,
          designation: "Quantity Surveyor",
          state: "signed",
          at: longDay(c.madeAt.slice(0, 10)),
        },
        ...steps
          .filter((x) => x.state !== "SKIPPED")
          .map((x) => ({
            role: x.label,
            name: x.by || "",
            designation: x.role,
            state: x.state === "APPROVED" ? "signed" : "outside",
            at: x.at ? longDay(x.at.slice(0, 10)) : "",
          })),
      ],
    },
  });
}
