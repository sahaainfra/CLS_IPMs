import { debitMake } from "../../../shared/debitNotes.js";
import {
  subApprovalFlag as flag,
  subDayPath,
} from "../../../shared/subApprovals.js";
import { moneyView, subHomeView } from "../../../shared/subcontracts.js";
import { can } from "../../platform/authz/index.js";
import { isEnabled } from "../core/flags.js";
import { check } from "../eng/validators.js";
import { registerMyDaySection } from "../ui/myDaySections.js";
import { offset, store, today } from "../updates/store.js";
import {
  advance,
  guarantees,
  portions,
  retention,
  role,
  setting,
} from "./financeLedger.js";
import { billedOn, projectData } from "./home.js";
import { chooseProject, ctrScope } from "./service.js";
// The day of the Site Engineer and of the Quantity Surveyor, in the order of
// the work: what to measure, what waits for a signature, what to bill, what was
// sent back, and what falls due.
const dueDays = 30;
function sectionsOf(g) {
  const { deps, actor, s, projectId, day } = g,
    x = projectData(deps, actor, s, projectId),
    site = role(g, "SE"),
    surveyor = role(g, "QS"),
    // A maker sees their own papers. Anyone else sees those of the project.
    own = (d) => !(site || surveyor) || d.created_by === actor.userId,
    measures = site || !surveyor,
    bills = surveyor || !site,
    link = (path, more) =>
      path + "?" + new URLSearchParams({ project: projectId, ...more }),
    row = (d, status, more) => ({
      id: d.id,
      title: d.reference,
      detail: [d.name, d.order_no].filter(Boolean).join(" · "),
      status,
      link: link(d.path, { id: d.id }),
      ...more,
    });
  const mine = x.measurements.filter(own),
    notes = x.notes.filter(own),
    inState = (rows, ...states) => rows.filter((d) => states.includes(d.state)),
    waitingFor = (d) =>
      x.waiting.find((w) => w.docId === d.id)?.names.join(", ") || null;
  const sections = [
    measures && {
      key: "measure",
      title: "Measurements to finish",
      rows: inState(mine, "DRAFT", "RETURNED").map((m) =>
        row(m, m.state === "RETURNED" ? "Sent back" : "Draft"),
      ),
    },
    measures && {
      key: "sign",
      title: "Waiting for the signature",
      rows: inState(mine, "TO_SIGN").map((m) =>
        row(m, "Not signed yet", { who: m.representative }),
      ),
    },
    measures && {
      key: "refused",
      title: "Not agreed by the subcontractor",
      rows: inState(mine, "NOT_AGREED").map((m) =>
        row(m, "Not agreed", { who: m.representative, late: true }),
      ),
    },
    bills && {
      key: "bill",
      title: "Checked and not billed",
      rows: inState(x.measurements, "APPROVED")
        .filter((m) => !billedOn(x.g, m))
        .map((m) => row(m, "Ready to bill")),
    },
    bills && {
      key: "returned",
      title: "Bills sent back",
      rows: x.bills
        .filter(
          (b) => b.state === "RETURNED" || (b.state === "DRAFT" && sentBack(b)),
        )
        .map((b) => row(b, "Sent back", { late: true })),
    },
    bills && {
      key: "waiting",
      title: "Bills waiting for approval",
      note: "For information",
      rows: inState(x.bills, "SUBMITTED").map((b) =>
        row(b, "With another person", { who: waitingFor(b) }),
      ),
    },
    {
      key: "unanswered",
      title: "Debit notes not acknowledged",
      rows: notes
        .filter((n) => n.state === "SENT" && !n.answer)
        .map((n) =>
          row(n, "Not acknowledged", { due: n.answer_due_at?.slice(0, 10) }),
        ),
    },
    {
      key: "disputed",
      title: "Disputed debit notes",
      note: "The Project Manager decides",
      rows: notes
        .filter((n) => n.answer === "DISPUTED")
        .map((n) => row(n, "Disputed", { who: waitingFor(n) })),
    },
  ];
  if (bills) {
    if (can(actor, retention, { projectId }))
      sections.push({
        key: "retention",
        title: "Retention due",
        rows: [
          ...x.releases
            .filter((r) => r.due_on && r.due_on <= offset(day, dueDays))
            .map((r) =>
              row(
                r,
                r.state === "SUBMITTED"
                  ? "Waiting for approval"
                  : "Release to send",
                {
                  due: r.due_on,
                  late: r.due_on < day,
                },
              ),
            ),
          // Due, and nobody has made the release yet.
          ...x.running
            .concat(x.orders.filter((o) => o.state === "CLOSED"))
            .flatMap((o) =>
              portions({ ...g, o: s.find("ctr_work_orders", o.id) })
                .filter(
                  (p) =>
                    p.due && p.due <= offset(day, dueDays) && p.available > 0,
                )
                .map((p) => ({
                  ...row(o, "Make the release", {
                    due: p.due,
                    late: p.due < day,
                  }),
                  id: o.id + ":" + (p.partId ?? "all"),
                  detail: [o.name, p.part].join(" · "),
                  link: link("/ctr/defect-liability", { workOrderId: o.id }),
                })),
            ),
        ].sort((a, b) => a.due.localeCompare(b.due)),
      });
    if (can(actor, advance, { projectId }))
      sections.push({
        key: "guarantees",
        title: "Guarantees ending",
        rows: x.orders
          .flatMap((o) =>
            guarantees({ ...g, o: s.find("ctr_work_orders", o.id) })
              .filter(
                (b) =>
                  !b.returned &&
                  b.days <= setting(g, "bg_warn_days") &&
                  // An advance that is recovered needs no guarantee.
                  !(b.purpose === "ADVANCE" && o.advance <= 0),
              )
              .map((b) => ({
                id: b.id,
                title: o.name,
                detail: [o.reference, b.bank, b.number].join(" · "),
                status: b.days < 0 ? "Expired" : null,
                due: b.validTo,
                days: b.days,
                late: b.days < 0,
                link: link("/ctr/sub-guarantees", { workOrderId: o.id }),
              })),
          )
          .sort((a, b) => a.days - b.days),
      });
  }
  return sections.filter(Boolean);
}
// A bill that Finance or a manager sent back is a draft with their words.
const sentBack = (b) => !!JSON.parse(b.bill_json || "{}").remark;
export function subMyDay(deps, { actor, query }) {
  check(actor?.userId, 401, "Sign in required");
  check(
    isEnabled(deps.db, flag, deps.config.mode, actor.companyId),
    404,
    "Page unavailable",
  );
  const { projects, project } = chooseProject(
      deps,
      actor,
      query.projectId,
      subHomeView,
    ),
    day = today(deps),
    g = { ...ctrScope(deps, actor, project, subHomeView, flag), day },
    sections = sectionsOf(g),
    may = (right) => can(actor, right, { projectId: project });
  return {
    day,
    projects,
    project,
    sections,
    count: sections.reduce((n, x) => n + x.rows.length, 0),
    canMeasure: may("ctr.jms.create"),
    canBill: may("ctr.subbill.create") && may(moneyView),
    canDebit: may(debitMake),
  };
}
// The same list as a part of the person's own day.
registerMyDaySection("ctr", (deps, actor, projectId) => {
  if (
    !isEnabled(deps.db, flag, deps.config.mode, actor.companyId) ||
    !can(actor, subHomeView, { projectId }) ||
    !store(deps, actor).one(
      "SELECT 1 FROM ctr_work_orders WHERE company_id=? AND project_id=? AND deleted_at IS NULL LIMIT 1",
      actor.companyId,
      projectId,
    )
  )
    return null;
  const data = subMyDay(deps, { actor, query: { projectId } });
  return {
    permission: subHomeView,
    title: "Subcontracts",
    count: data.count,
    link: subDayPath + "?" + new URLSearchParams({ project: projectId }),
    rows: data.sections
      .flatMap((x) =>
        x.rows.map((r) => ({
          id: x.key + ":" + r.id,
          title: r.title,
          detail: [x.title, r.detail].join(" · "),
          project: projectId,
          link: r.link,
        })),
      )
      .slice(0, 5),
  };
});
