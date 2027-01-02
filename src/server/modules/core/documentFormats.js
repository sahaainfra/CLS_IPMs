import * as lib from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import {
  choiceLabels,
  choices,
  defaultLayout,
  formatsEdit,
  formatsFlag,
  formatsPath,
  formatsView,
  formatType,
  modules,
  readLayout,
} from "../../../shared/print/formats.js";
import {
  builders,
  makePaper,
  marks,
  missingInvoiceParts,
} from "../../../shared/print/paper.js";
import { LINE } from "../../../shared/print/layout.js";
import { sampleData } from "../../../shared/print/samples.js";
import { printWords } from "../../../shared/i18n/print.js";
import { fullDate } from "../../../shared/longDate.js";
import { standard } from "../../../shared/printDefaults.js";
import { can } from "../../platform/authz/index.js";
import { replay } from "../../platform/http/idempotency.js";
import { printFonts } from "../../platform/print/fonts.js";
import { checkCode } from "../../platform/print/checkCode.js";
import { workflow } from "../../platform/workflow/service.js";
import { check, valid } from "../eng/validators.js";
import { instant, store, today } from "../updates/store.js";
import { files } from "./files/service.js";
import { wordOptions } from "./words.js";
import { isEnabled } from "./flags.js";
import { activeSettings, printedHeader } from "./printSettings.js";
import { letterhead } from "./reports.js";
const everywhere = { projectId: null };
const rows = (s, where = "", ...v) =>
  s.all(
    `SELECT * FROM qa_formats WHERE (company_id=? OR company_id IS NULL) AND deleted_at IS NULL ${where} ORDER BY format_no,revision DESC`,
    s.c,
    ...v,
  );
const active = (list) => list.find((r) => r.state === "ACTIVE");
export { fullDate as longDay };
export const longTime = (at) =>
  fullDate(at) +
  ", " +
  new Date(at).toLocaleTimeString("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  });
// The format's own choices stand over the company's, and those over the first ones.
const layoutOf = (deps, s, row) => ({
  ...defaultLayout,
  ...activeSettings(deps, s.c).layout,
  ...JSON.parse(row.layout_json),
});
// How the people of one kind of paper sign it now.
export function signingKind(deps, actor, formatNo) {
  const s = store(deps, actor);
  return layoutOf(
    deps,
    s,
    (formatNo && active(rows(s, "AND format_no=?", formatNo))) || {
      layout_json: "{}",
    },
  ).signature;
}
function scope(deps, actor, right) {
  check(actor?.userId, 401, "Sign in required");
  check(
    isEnabled(deps.db, formatsFlag, deps.config.mode, actor.companyId),
    404,
    "Page disabled",
  );
  // A Director may hold the right on one project. The formats are the same for all.
  check(
    can(actor, right, right === formatsEdit ? everywhere : undefined),
    403,
    "Format access required",
  );
  return store(deps, actor);
}
export function listFormats(deps, actor, { module } = {}) {
  const s = scope(deps, actor, formatsView);
  check(!module || Object.hasOwn(modules, module), 422, "Unknown module");
  const all = rows(s).filter((r) => !module || r.module === module),
    company = { ...defaultLayout, ...activeSettings(deps, s.c).layout },
    person = (id) => (id ? s.find("iam_users", id)?.name : null) ?? null;
  return {
    canEdit: can(actor, formatsEdit, everywhere),
    company,
    formats: [...new Set(all.map((r) => r.format_no))].map((no) => {
      const list = all.filter((r) => r.format_no === no),
        now = active(list),
        draft = list.find((r) => r.state === "DRAFT");
      return {
        id: now.id,
        module: now.module,
        formatNo: no,
        title: now.title,
        revision: now.revision,
        revisedOn: now.revised_on,
        layout: layoutOf(deps, s, now),
        copyMarks: JSON.parse(now.copy_marks),
        pending: draft && {
          id: draft.id,
          revision: draft.revision,
          reason: draft.reason,
          layout: layoutOf(deps, s, draft),
        },
        history: list
          .filter((r) => r.state !== "DRAFT")
          .map((r) => ({
            revision: r.revision,
            revisedOn: r.revised_on,
            state: r === now ? "ACTIVE" : "SUPERSEDED",
            reason: r.reason,
            approvedBy: person(r.approved_by),
          })),
      };
    }),
  };
}
const oneFormat = (s, id) => {
  const row = valid(id) && rows(s, "AND id=?", id)[0];
  check(row, 404, "Format unavailable");
  return row;
};
// The revision that new papers use. An older one answers 409.
function inUse(s, row) {
  const now = active(rows(s, "AND format_no=?", row.format_no));
  check(
    now?.id === row.id,
    409,
    `${row.format_no} R${row.revision} is superseded by R${now?.revision}`,
  );
  return row;
}
export function reviseFormat(deps, actor, id, b, key) {
  const s = scope(deps, actor, formatsEdit),
    row = inUse(s, oneFormat(s, id));
  const layout = readLayout(b?.layout ?? {});
  check(layout, 422, "Unknown layout choice");
  const reason = typeof b.reason === "string" ? b.reason.trim() : "";
  check(
    reason.length >= 5 && reason.length <= 500,
    422,
    "Write the reason for the change",
  );
  const all = rows(s, "AND format_no=?", row.format_no);
  check(
    !all.some((r) => r.state === "DRAFT"),
    409,
    "A change of this format waits for approval",
  );
  const next = { ...layoutOf(deps, s, row), ...layout },
    before = layoutOf(deps, s, row);
  check(
    Object.keys(next).some((k) => next[k] !== before[k]),
    422,
    "Nothing is changed",
  );
  const revision = all[0].revision + 1;
  const made = s.save("qa_formats", {
    module: row.module,
    format_no: row.format_no,
    title: row.title,
    revision,
    revised_on: today(deps),
    orientation: row.orientation,
    layout_json: JSON.stringify(next),
    copy_marks: row.copy_marks,
    reason,
    state: "DRAFT",
  });
  workflow(deps).submit(
    actor,
    {
      docType: formatType,
      docId: made,
      docNo: row.format_no + " · R" + revision,
      projectId: "COMPANY",
      amount: 0,
      // The step before the Director belongs to the manager of the module.
      reasonType: row.module,
    },
    key,
  );
  return { id: made, revision };
}
const chainOf = (module) => "CORE_FORMAT_" + modules[module].manager;
const changes = (from, to) =>
  Object.keys(choices)
    .filter((k) => from[k] !== to[k])
    .map((k) => [choiceLabels[k], choices[k][from[k]], choices[k][to[k]]]);
export const formatResolver = (deps) => ({
  chain: ({ reasonType }) => chainOf(reasonType),
  companyWide: true,
  withdrawReturned: true,
  canView: (actor, id, project) =>
    project === "COMPANY" &&
    isEnabled(deps.db, formatsFlag, deps.config.mode, actor.companyId) &&
    can(actor, formatsView) &&
    !!store(deps, actor).find("qa_formats", id),
  details(d) {
    const s = store(deps, { companyId: d.company_id }),
      row = s.one("SELECT * FROM qa_formats WHERE id=?", d.doc_id),
      before = rows(s, "AND format_no=?", row.format_no).find(
        (r) => r.revision < row.revision && r.state !== "DRAFT",
      );
    return {
      format: {
        title: row.title,
        reason: row.reason,
        changes: changes(layoutOf(deps, s, before), layoutOf(deps, s, row)),
      },
    };
  },
  onDecision(actor, d) {
    const s = store(deps, actor),
      row = s.one(
        "SELECT * FROM qa_formats WHERE company_id=? AND id=?",
        s.c,
        d.doc_id,
      );
    if (d.status === "APPROVED") {
      // The first revision is shared by every company, so its row stays as it is.
      for (const old of rows(s, "AND format_no=?", row.format_no))
        if (old.company_id && old.state === "ACTIVE")
          s.save("qa_formats", { state: "SUPERSEDED" }, old);
      s.save(
        "qa_formats",
        {
          state: "ACTIVE",
          approved_by: actor.userId,
          revised_on: today(deps),
        },
        row,
      );
    } else if (["REJECTED", "WITHDRAWN"].includes(d.status))
      s.save("qa_formats", { deleted_at: instant(deps) }, row);
  },
});
// The company's logo and colours for the engine.
export async function dress(deps, actor) {
  const settings = activeSettings(deps, actor.companyId),
    company = printedHeader(letterhead(deps.db, actor.companyId), settings),
    images = {};
  if (company.logoFileId)
    try {
      const store = files(deps),
        { downloadUrl } = store.get(actor, company.logoFileId),
        { bytes } = store.download(
          actor,
          company.logoFileId,
          Object.fromEntries(new URL(downloadUrl, "http://erp").searchParams),
        );
      images.logo = new Uint8Array(bytes);
    } catch {
      // Without its file the logo prints as letters.
    }
  return {
    company: {
      ...company,
      logoText: company.logo,
      logoImage: !!images.logo,
    },
    images,
    margin: settings.margins,
    line:
      settings.headerColour === standard.line ? LINE : settings.headerColour,
    footer: settings.footerText,
  };
}
const kit = async () => ({ lib, fontkit, fonts: await printFonts() });
const formatBox = (row) => ({
  no: row.format_no,
  rev: "R" + row.revision,
  date: fullDate(row.revised_on),
  orientation: row.orientation,
});
const wanted = (row, copies) => {
  const all = JSON.parse(row.copy_marks);
  if (copies === undefined || copies === "") return all;
  const picked = String(copies)
    .split(",")
    .map((n) => all[n]);
  check(picked.every(Boolean), 422, "Choose copies of this paper");
  return picked;
};
export async function samplePaper(deps, actor, id, q = {}) {
  const s = scope(deps, actor, formatsView),
    row = oneFormat(s, id);
  if (row.state !== "DRAFT") inUse(s, row);
  const chosen = readLayout(q);
  check(chosen, 422, "Unknown layout choice");
  const layout = { ...layoutOf(deps, s, row), ...chosen },
    look = await dress(deps, actor),
    data = sampleData(row.format_no);
  const { pages, faults, bytes } = await makePaper(
    {
      ...look,
      format: formatBox(row),
      layout,
      // The company's name and address with invented tax numbers.
      data: {
        ...data,
        company: {
          ...look.company,
          gstin: data.company.gstin,
          pan: data.company.pan,
          cin: "",
        },
      },
      words: printWords(layout.secondLanguage),
      copies: wanted(row, q.copies).slice(0, 1),
      marks: [marks.sample],
    },
    { ...(await kit()), pdf: q.view !== "pages" },
  );
  return answer({ q, pages, faults, bytes, look, name: row.format_no });
}
const file = (name) => name.replaceAll("/", "-") + ".pdf";
const answer = ({ q, pages, faults, bytes, look, name, copyMarks = [] }) =>
  q.view === "pages"
    ? {
        pages: pages.map(({ w, h, ops, marks }) => ({ w, h, ops, marks })),
        faults: faults.length,
        copyMarks,
        logo: look.images.logo
          ? Buffer.from(look.images.logo).toString("base64")
          : null,
        // The marked small copies of the signatures, as the file has them.
        images: Object.fromEntries(
          Object.entries(look.images)
            .filter(([k]) => k !== "logo")
            .map(([k, v]) => [k, Buffer.from(v).toString("base64")]),
        ),
      }
    : { fileName: file(name), bytes, faults };
// A paper of the company. `issued` says that its approval is complete: the first
// print then ties it to the revision in use, and every later print keeps that one.
export async function printPaper(
  deps,
  actor,
  {
    formatNo,
    data,
    // The registration of this paper, when it is not the one of the head office.
    gstin,
    projectId = null,
    // The kind and id of the paper; its first print keeps the revision of the format.
    docType,
    docId,
    docRevision = 0,
    issued = false,
    marks: over = issued ? [] : [marks.draft],
    // The pictures of the signatures and the code of the check page.
    signed,
    // Photos on the paper, by the name its data uses.
    pictures = {},
    q = {},
  },
) {
  const s = store(deps, actor),
    at = instant(deps);
  check(Object.hasOwn(builders, formatNo), 422, "Unknown format");
  if (formatNo === "CLS/BIL/F-30") {
    const missing = missingInvoiceParts({
      ...data,
      company: { ...letterhead(deps.db, s.c), ...(gstin !== undefined && { gstin }) },
    });
    check(!missing.length, 422, "Tax invoice: missing " + missing.join(", "));
  }
  const issue =
    issued &&
    s.one(
      "SELECT * FROM core_paper_issues WHERE company_id=? AND doc_type=? AND doc_id=? AND doc_revision=? AND deleted_at IS NULL",
      s.c,
      docType,
      docId,
      docRevision,
    );
  const canChooseLanguage = !issued && !signed?.code && !issue &&
    isEnabled(deps.db,"ff.core.words1",deps.config.mode,actor.companyId) &&
    wordOptions(deps.db,actor.companyId).printLanguageChoice;
  const selected = canChooseLanguage ? q.language : undefined;
  check(selected === undefined || ["en","te","hi"].includes(selected),422,"Choose a language");
  const row = issue
      ? s.one("SELECT * FROM qa_formats WHERE id=?", issue.format_id)
      : active(rows(s, "AND format_no=?", formatNo)),
    kept = issue ? JSON.parse(issue.layout_json) : layoutOf(deps, s, row);
  if (issued && !issue)
    s.save("core_paper_issues", {
      project_id: projectId,
      doc_type: docType,
      doc_id: docId,
      doc_revision: docRevision,
      number: data.number,
      issued_on: today(deps),
      format_id: row.id,
      layout_json: JSON.stringify(kept),
    });
  const look = await dress(deps, actor);
  if (gstin) look.company = { ...look.company, gstin };
  Object.assign(look.images, pictures);
  // With another kind of signing the boxes hold names and no picture.
  if ((kept.signature ?? "image") === "image")
    Object.assign(look.images, signed?.images);
  const { pages, faults, bytes } = await makePaper(
    {
      ...look,
      format: formatBox(row),
      layout: kept,
      check: signed?.code
        ? checkCode(deps.config.origin, signed.code)
        : undefined,
      mono: q.mono === undefined ? kept.mono : q.mono === "true",
      data: {
        ...data,
        company: look.company,
        footer: [
          "Controlled copy",
          "Printed " + longTime(at) + " by " + actor.name,
          look.footer,
        ]
          .filter(Boolean)
          .join(" · "),
      },
      headingLanguage: selected,
      words: printWords(selected ?? kept.secondLanguage),
      copies: wanted(row, q.copies),
      marks: over,
    },
    { ...(await kit()), pdf: q.view !== "pages" },
  );
  if (faults.length)
    console.error("Print check", formatNo, data.number, faults.slice(0, 5));
  const result = answer({
    q,
    pages,
    faults,
    bytes,
    look,
    name: data.number,
    copyMarks: JSON.parse(row.copy_marks),
  });
  return canChooseLanguage && q.view === "pages" ? {...result,canChooseLanguage} : result;
}
// A paper goes out as pages for the preview or as the file itself.
export function sendPaper(res, paper) {
  if (paper.pages) return res.json({ data: paper });
  res.set("X-Print-Check", String(paper.faults?.length ?? 0));
  res
    .type(paper.type ?? "application/pdf")
    .attachment(paper.fileName)
    .send(paper.bytes);
}
export const formatRoutes = [
  ["get", formatsPath, formatsView],
  ["post", formatsPath + "/:id/revisions", formatsEdit],
  ["get", formatsPath + "/:id/sample", formatsView],
];
export function mountFormats(api, deps) {
  const run = (handler) => async (req, res, next) => {
    try {
      res.set("Cache-Control", "private, no-store");
      await handler(req, res);
    } catch (error) {
      next(error);
    }
  };
  api.get(
    formatsPath,
    run((req, res) => {
      res.json({ data: listFormats(deps, req.actor, req.query) });
    }),
  );
  api.post(
    formatsPath + "/:id/revisions",
    run((req, res) => {
      scope(deps, req.actor, formatsEdit);
      const { status, body } = replay(deps, req, () => ({
        status: 201,
        body: {
          data: reviseFormat(
            deps,
            req.actor,
            req.params.id,
            req.body,
            req.get("Idempotency-Key"),
          ),
        },
      }));
      res.status(status).json(body);
    }),
  );
  api.get(
    formatsPath + "/:id/sample",
    run(async (req, res) =>
      sendPaper(
        res,
        await samplePaper(deps, req.actor, req.params.id, req.query),
      ),
    ),
  );
}
