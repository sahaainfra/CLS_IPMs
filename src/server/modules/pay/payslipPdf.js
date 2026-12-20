import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { reports } from "../core/reports.js";
import { check } from "../eng/validators.js";
import { myPayslips } from "./slips.js";
import { toPdf } from "../../../client/platform/print/toPdf.js";
import { formatField } from "../../../shared/payPages.js";

const translations = {
  en: [
    "Payslip",
    "Employee",
    "Bank account",
    "Status",
    "Gross pay",
    "Deductions",
    "Net pay",
    "Paid",
    "Not yet",
    "Details",
    "Value",
  ],
  hi: [
    "वेतन पर्ची",
    "कर्मचारी",
    "बैंक खाता",
    "स्थिति",
    "सकल वेतन",
    "कटौती",
    "शुद्ध वेतन",
    "भुगतान किया",
    "बकाया",
    "विवरण",
    "मान",
  ],
  te: [
    "జీతపు స్లిప్పు",
    "ఉద్యోగి",
    "బ్యాంకు ఖాతా",
    "స్థితి",
    "స్థూల వేతనం",
    "కోతలు",
    "నికర జీతం",
    "చెల్లించారు",
    "ఇంకా చెల్లించలేదు",
    "వివరాలు",
    "విలువ",
  ],
};
export async function payslipPdf(deps, a, id, lang = "en") {
  const { rows, languages } = myPayslips(deps, a);
  const r = rows.find((x) => x.id === id);
  check(r, 403, "Payslip unavailable");
  check(languages.includes(lang), 422, "Language unavailable");
  const labels = translations[lang];
  const last = deps.db
    .prepare(
      `SELECT d.bank_last4 FROM hr_employee_documents d JOIN hr_people h ON d.employee_id=h.id AND d.company_id=h.company_id WHERE d.company_id=? AND h.project_id=? AND h.code=? AND d.kind='BANK_PROOF' AND d.check_state='VERIFIED' AND d.deleted_at IS NULL AND h.deleted_at IS NULL ORDER BY d.verified_at DESC LIMIT 1`,
    )
    .get(a.companyId, r.project, r.code)?.bank_last4;
  const fonts = await Promise.all(
    [
      import.meta
        .resolve("@fontsource/noto-sans-telugu/files/noto-sans-telugu-latin-400-normal.woff"),
      ...["telugu", "devanagari"].map(
        (x) =>
          new URL(
            "../../../client/platform/print/fonts/" + x + ".ttf",
            import.meta.url,
          ),
      ),
    ].map((path) => readFile(new URL(path))),
  );
  const fileName = "pay-payslip-" + r.month + "-" + r.project + ".pdf";
  // Only the signed-in employee's approved run can reach this lookup.
  // Include the signatories, without exposing private workflow comments.
  const approvals = deps.db
    .prepare(
      `SELECT h.actor_name AS name,h.created_at AS at
    FROM wf_instances w JOIN wf_history h ON h.instance_id=w.id AND h.company_id=w.company_id AND h.cycle=w.cycle
    WHERE w.company_id=? AND w.project_id=? AND w.doc_id=? AND w.doc_type IN ('PAY_RUNS','PAY_WAGE_RUNS')
    AND w.status='APPROVED' AND w.deleted_at IS NULL AND h.deleted_at IS NULL AND h.action='approve' ORDER BY h.seq`,
    )
    .all(a.companyId, r.project, id);
  check(approvals.length, 409, "Approval history unavailable");
  const log = reports(deps, a).create(
    {
      reportKey: "pay-payslip",
      period: r.month,
      projectId: r.project,
      fileName,
      filters: { number: r.number, lang },
      rowCount: 1,
    },
    randomUUID(),
    {
      projectId: r.project,
      status: "APPROVED",
      approvedBy: approvals.slice(0, -1),
      authorisedBy: approvals.at(-1),
    },
  );
  const money = (v) => formatField("money", v);
  const pdf = await toPdf(
    {
      ...log,

      orientation: "portrait",
      project: r.project,
      title: labels[0],
      filters: r.number,
      notes: "",
      columns: [
        { key: "field", label: labels[9], width: 40 },
        { key: "value", label: labels[10], width: 60 },
      ],
      rows: [
        r.name + " · " + r.code,
        "XXXX " + (last || "XXXX"),
        labels[r.paid ? 7 : 8],
        money(r.grossPaise),
        money(r.deductionsPaise),
      ].map((value, i) => ({ field: labels[i + 1], value })),
      totals: { field: labels[6], value: money(r.netPaise) },
    },
    fonts,
  );
  return { fileName, bytes: Buffer.from(await pdf.arrayBuffer()) };
}
