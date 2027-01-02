// The billing terms of a client contract as data, in versions (ERP-132). A term
// that Step 11 has a field for is read from there and refused here; a version in
// force never changes: a change is a new version that BILL_TERMS approves.
import {
  chainWords,
  controls,
  ownField,
  promptPages,
  registerRules,
  sourceRefused,
  templates,
  termsEdit,
  termsFlag as flag,
  termsPath,
  termsType,
} from "../../../shared/billTerms.js";
import { priceCycles, priceValues } from "../../../shared/billPrice.js";
import { homeView } from "../../../shared/bill.js";
import { billPageBuilt } from "../../../shared/billPages.js";
import { check, valid } from "../eng/validators.js";
import { instanceOf, paperResolver, sendForApproval } from "../engg/papers.js";
import { pointsOf } from "../proj/pointsToRaise.js";
import { atomic, instant, store } from "../updates/store.js";
import { stockItems } from "./materialsAtSite.js";
import { accepted, contractRules } from "./options.js";
import {
  billProjects,
  billScope,
  listOf,
  may,
  online,
  recordScope,
  textOf,
  whole,
} from "./service.js";
import { asColumns, ownValues, projectValues, same, termRows } from "./termRows.js";
const table = "bill_contract_terms",
  clauseTable = "bill_term_clauses",
  open = ["DRAFT", "RETURNED"];
// ---------- which contract, which version ----------
// The approved contracts of the projects that this person may see. Without the
// right there is none, and the call answers 403 before it looks at any id.
function contractsOf(deps, actor) {
  const projects = billProjects(deps, actor, null, homeView, flag);
  return store(deps, actor)
    .all(
      "SELECT id,project_id,contract_no FROM proj_contracts WHERE company_id=? AND approval='APPROVED' AND deleted_at IS NULL AND project_id IN (SELECT value FROM json_each(?)) ORDER BY project_id",
      actor.companyId,
      JSON.stringify(projects.map((p) => p.code)),
    )
    .map((r) => ({
      contractId: r.id,
      projectId: r.project_id,
      contractNo: r.contract_no,
      name: projects.find((p) => p.code === r.project_id).name,
    }));
}
export function termsScope(deps, actor, contractId, right) {
  const seen = billProjects(deps, actor, null, right, flag);
  check(valid(contractId), 422, "Choose a contract");
  const row = store(deps, actor).find("proj_contracts", contractId);
  check(row && seen.some((p) => p.code === row.project_id), 403, "Client billing access denied");
  const g = billScope(deps, actor, row.project_id, right, flag),
    rules = contractRules(g);
  return { ...g, ...rules };
}
const label = (row) => "Version " + (row.revision + 1);
const versionsOf = (g) =>
  g.s.all(
    `SELECT t.*,u.name AS person FROM bill_contract_terms t LEFT JOIN iam_users u ON u.company_id=t.company_id AND u.id=t.created_by
     WHERE t.company_id=? AND t.contract_id=? AND t.deleted_at IS NULL ORDER BY t.revision DESC`,
    g.s.c,
    g.contract.id,
  );
const inForce = (versions) => versions.find((v) => v.state === "APPROVED"),
  notYet = (versions) =>
    versions.find((v) => ["DRAFT", "SUBMITTED", "RETURNED"].includes(v.state));
export const clausesOf = (g, termsId) =>
  termsId
    ? g.s.all(
        "SELECT * FROM bill_term_clauses WHERE company_id=? AND terms_id=? AND deleted_at IS NULL ORDER BY position",
        g.s.c,
        termsId,
      )
    : [];
// The bills that followed the terms: sent for approval, or further.
export const billsWith = (g) =>
  g.s.all(
    "SELECT reference,terms_id AS termsId FROM bill_bills WHERE company_id=? AND contract_id=? AND terms_id IS NOT NULL AND state NOT IN ('DRAFT','WITHDRAWN') AND deleted_at IS NULL ORDER BY period_to DESC,reference DESC",
    g.s.c,
    g.contract.id,
  );
export const standing = (g) => {
  const versions = versionsOf(g);
  return { versions, force: inForce(versions), next: notYet(versions) };
};
// The version that a page asks for: by its id, else the one in force.
function shownOf({ versions, force, next }, id) {
  const row = id ? versions.find((v) => v.id === id) : (force ?? next);
  check(row || !id, 404, "Record not found");
  return row ?? null;
}
const partsOf = (g) =>
  g.s
    .all(
      "SELECT id,name FROM proj_payment_parts WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY ordinal",
      g.s.c,
      g.projectId,
    );
// ---------- reading ----------
function chosen(deps, r) {
  const { actor, query = {} } = r,
    contracts = contractsOf(deps, actor),
    // A link names a version, and the version names its contract.
    asked =
      query.contractId ||
      (query.id && store(deps, actor).find(table, String(query.id))?.contract_id),
    row = asked
      ? contracts.find((c) => c.contractId === asked)
      : query.projectId
        ? contracts.find((c) => c.projectId === query.projectId)
        : contracts[0];
  if (!row) {
    check(!asked, 403, "Client billing access denied");
    // A project without an approved contract has no terms yet.
    check(
      !query.projectId || may({ actor, projectId: query.projectId }, homeView),
      403,
      "Client billing access denied",
    );
    return { contracts, g: null };
  }
  return { contracts, g: termsScope(deps, actor, row.contractId, homeView) };
}
export function getTerms(deps, r) {
  const { contracts, g } = chosen(deps, r);
  return { contracts, terms: g && readTerms(g, r.query?.id) };
}
function readTerms(g, id) {
  const all = standing(g),
    { versions, force } = all,
    row = shownOf(all, id),
    bills = billsWith(g),
    approved = versions.filter((v) => ["APPROVED", "SUPERSEDED"].includes(v.state)),
    asValues = (v) => ({ revision: v.revision, values: ownValues(v) }),
    before =
      row && force && row.revision > force.revision ? ownValues(force) : null;
  return {
    contractId: g.contract.id,
    contractNo: g.contract.contract_no,
    projectId: g.projectId,
    project: g.projects[0].name,
    canEdit: may(g, termsEdit),
    parts: partsOf(g),
    // The materials with a limit of consumption in the contract (ERP-136).
    limited: g.terms.consumption.map((m) => m.material),
    ...(may(g, termsEdit) && { stockItems: stockItems(g).map(({ id, code, name }) => ({ id, code, name })) }),
    version: row && {
      id: row.id,
      number: row.revision + 1,
      state: row.state,
      note: row.source_note,
      rowVersion: row.version,
      template: ownValues(row).template ?? null,
      open: open.includes(row.state),
      // The terms as signed came without an approval here.
      sent: !!instanceOf(g, termsType, row.id),
      bills: bills.filter((b) => b.termsId === row.id).map((b) => b.reference),
    },
    versions: versions.map((v) => ({
      id: v.id,
      number: v.revision + 1,
      state: v.state,
      note: v.source_note,
      by: v.person ?? "",
      at: v.created_at,
      bills: bills.filter((b) => b.termsId === v.id).length,
    })),
    values: ownValues(row),
    ...(before && { clauseChanges: clauseChanges(g, row.id, force.id) }),
    cards: termRows({
      ...g,
      shown: row && asValues(row),
      earlier: approved.filter((v) => row && v.revision < row.revision).map(asValues),
      before,
    }),
  };
}
// ---------- the clauses ----------
const plainClauses = (g, id) =>
  clausesOf(g, id).map((c) => [c.clause_no, c.title, c.rule, c.control_key]);
// How many clauses are new, changed or gone next to the version in force.
function clauseChanges(g, now, then) {
  const old = plainClauses(g, then).map((c) => JSON.stringify(c)),
    all = plainClauses(g, now).map((c) => JSON.stringify(c));
  return {
    before: old.length,
    now: all.length,
    differ: all.filter((c) => !old.includes(c)).length,
  };
}
const clauseState = (key) =>
  ({ NONE: "NOT_IN_CONTRACT", MANUAL: "MANUAL_CHECK" })[controls[key].kind] ??
  "BUILT_IN";
const controlOf = (key) => ({
  key,
  kind: controls[key].kind,
  note: controls[key].note,
});
// The page of a prompt, and whether it is built already.
const promptOf = (serial) => {
  const path = promptPages[serial] ?? null;
  return {
    serial,
    path,
    ready: serial === "ERP-132" || (!!path && billPageBuilt(path)),
  };
};
const written = (c) => ({
  id: c.id,
  no: c.clause_no,
  title: c.title,
  rule: c.rule,
  state: c.state,
  control: { key: c.control_key, kind: c.control, note: c.control_note },
  prompts: (c.prompt ?? "").split(",").filter(Boolean).map(promptOf),
  evidence: c.evidence,
  source: "HERE",
});
// Until a register is written for the contract, its clauses are the ones that
// Step 11 holds, each with the control that answers it.
const projectClauses = {
  "Billing and payment": "FOLLOW_UP",
  "Minimum interim bill": "MINIMUM_BILL",
  "Mobilisation advance": "ADVANCES",
  "Secured advance": "ADVANCES",
  Retention: "RETENTION",
  "Security deposit": "SECURITY",
  "Performance guarantee": "GUARANTEE_REGISTER",
  "Deductions from bills": "TAX_DEDUCTIONS",
  "GST on the sale value": "TAX_INVOICE",
  "Price escalation": "PRICE_VARIATION",
  "Deviation limit": "DEVIATION",
  "Quantity variation": "CONSUMPTION",
  "Milestone terms": "WITHHELD",
  "Payment stages": "STAGES",
};
// The facts of a clause of Step 11 that say something about a bill.
const told = new Set([
  "Rule", "Basis", "Percent", "Limit", "Amount", "Release", "Recovery", "Instalments",
  "Interest", "Applies", "Base month", "Plus", "Minus", "Cycle", "Validity", "Target", "Withheld",
]);
const factsOf = (r) =>
  Object.entries(r)
    .filter(([k, v]) => told.has(k) && v !== "")
    .map(([k, v]) => ({ label: k, value: v }));
function fromProject(contract) {
  const terms = JSON.parse(contract.terms || "{}"),
    absent = "Not in contract";
  return Object.entries(projectClauses)
    .filter(([title]) => terms[title] != null)
    .map(([title, key]) => {
      let value = terms[title];
      // A milestone without money withheld has no control to show.
      if (title === "Milestone terms" && Array.isArray(value))
        value = value.filter((r) => r.Withheld && r.Withheld !== absent);
      const none =
          value === absent ||
          (Array.isArray(value) && !value.length) ||
          value.Applies === "No",
        facts = none
          ? []
          : Array.isArray(value)
            ? value.length > 6
              ? [{ label: "Lines", value: String(value.length) }]
              : value.map((r) => ({ label: r.item, fields: factsOf(r) }))
            : factsOf(value);
      return {
        id: title,
        no: terms.refs?.[title] ?? "",
        title,
        rule: null,
        facts,
        state: none ? "NOT_IN_CONTRACT" : clauseState(key),
        control: controlOf(none ? "NOT_NEEDED" : key),
        prompts: controls[none ? "NOT_NEEDED" : key].prompts.map(promptOf),
        evidence: controls[none ? "NOT_NEEDED" : key].evidence,
        source: "PROJECT",
      };
    });
}
export function getClauses(deps, r) {
  const { contracts, g } = chosen(deps, r);
  if (!g) return { contracts, clauses: null };
  const row = shownOf(standing(g), r.query?.id),
    own = clausesOf(g, row?.id);
  return {
    contracts,
    clauses: {
      contractId: g.contract.id,
      termsId: row?.id ?? null,
      canEdit: may(g, termsEdit),
      source: own.length ? "HERE" : "PROJECT",
      rows: own.length ? own.map(written) : fromProject(g.contract),
      points: pointsOf(g.contract).map((p) => ({
        item: p.item,
        status: p.Status,
        answer: p.Answer ?? null,
      })),
      templates: Object.entries(templates).map(([key, name]) => ({ key, name })),
    },
  };
}
// ---------- checking what a person enters ----------
const wrong = "Check the value";
const take = {
  DAY: (g, f, v) => (check(whole(v, 1, f.most), 422, wrong), v),
  DAYS: (g, f, v) => (check(whole(v, 1, f.most), 422, wrong), v),
  PERCENT: (g, f, v) => (check(whole(v, 0, f.most), 422, wrong), v),
  MONEY: (g, f, v) => (check(whole(v, 1), 422, wrong), v),
  YESNO: (g, f, v) => (check(typeof v === "boolean", 422, wrong), v),
  TEXT: (g, f, v) => textOf(v, wrong, { needed: true, most: f.most }),
  SAC: (g, f, v) => (
    check(typeof v === "string" && /^99\d{2,4}$/.test(v), 422, "A SAC code has 4 to 6 digits and starts with 99"), v
  ),
  REGISTERS: (g, f, v) => (check(Object.hasOwn(registerRules, v ?? ""), 422, wrong), v),
  SHARES: (g, f, v) => (check(accepted.CHECK_SHARE(v), 422, wrong), v),
  CHAIN: (g, f, v) => {
    const rows = listOf(v, wrong, 12);
    check(rows.length, 422, wrong);
    return rows.map((r) => {
      check(Object.hasOwn(chainWords, r?.word ?? ""), 422, wrong);
      return {
        step: chainWords[r.word],
        by: textOf(r.by, "Name who certifies for the client", { needed: true, most: 120 }),
        word: r.word,
        ...partOf(g, r),
      };
    });
  },
  PART_MONEY: (g, f, v) => {
    const rows = listOf(v, wrong, 60),
      ids = new Set(rows.map((r) => r?.partId));
    // One part is the whole contract: its minimum stands in Step 11.
    check(partsOf(g).length > 1, 422, sourceRefused);
    check(rows.length && ids.size === rows.length, 422, wrong);
    return rows.map((r) => {
      check(valid(r?.partId) && whole(r.paise, 1), 422, wrong);
      return { ...partOf(g, r), paise: r.paise };
    });
  },
  // The stock items of the project that the contract names.
  ITEMS: (g, f, v) => {
    const ids = listOf(v, wrong, 60).map((r) => r?.itemId),
      items = stockItems(g);
    check(ids.length && new Set(ids).size === ids.length, 422, wrong);
    return ids.map((id) => {
      const item = items.find((i) => i.id === id);
      check(item, 422, "Choose a material that Stores keeps for this project");
      return { itemId: item.id, code: item.code, name: item.name };
    });
  },
  COMPONENTS: (g, f, v) => {
    const rows = listOf(v, wrong, 12).map((r) => ({
      name: textOf(r?.name, wrong, { needed: true, most: 60 }),
      bp: (check(whole(r?.bp, 0, 10000), 422, wrong), r.bp),
      // The published index that the share follows (ERP-136).
      ...(r.index && { index: textOf(r.index, wrong, { most: 120 }) }),
    }));
    check(
      rows.length &&
        new Set(rows.map((r) => r.name.toLowerCase())).size === rows.length,
      422,
      wrong,
    );
    check(
      rows.reduce((n, r) => n + r.bp, 0) <= 10000,
      422,
      "The shares are more than 100 % together",
    );
    return rows;
  },
  // ERP-136
  PRICE_CYCLE: (g, f, v) => (check(Object.hasOwn(priceCycles, v ?? ""), 422, wrong), v),
  PRICE_VALUE: (g, f, v) => (check(Object.hasOwn(priceValues, v ?? ""), 422, wrong), v),
  PARTS: (g, f, v) => {
    const rows = listOf(v, wrong, 60);
    check(rows.length && new Set(rows.map((r) => r?.partId)).size === rows.length, 422, wrong);
    return rows.map((r) => (check(valid(r?.partId), 422, wrong), partOf(g, { partId: r.partId })));
  },
  // What one unit of an item of the BOQ takes of a material of the contract. 0: none.
  NORMS: (g, f, v) => {
    const rows = listOf(v, wrong, 300).map((r) => {
      check(whole(r?.milli, 0), 422, wrong);
      return { code: textOf(r.code, "Enter the number of the item", { needed: true, most: 60 }), material: limited(g, r.material), milli: r.milli };
    });
    check(rows.length && new Set(rows.map((r) => r.code + "\n" + r.material)).size === rows.length, 422, wrong);
    return rows;
  },
  STOCK_MATERIALS: (g, f, v) => {
    const all = stockItems(g),
      rows = listOf(v, wrong, 60).map((r) => {
        const item = all.find((i) => i.id === r?.itemId);
        check(item, 422, "Choose a material that Stores keeps for this project");
        return { material: limited(g, r.material), itemId: item.id, code: item.code, name: item.name };
      });
    check(rows.length && new Set(rows.map((r) => r.itemId)).size === rows.length, 422, wrong);
    return rows;
  },
};
// A material that the contract has a limit of consumption for.
function limited(g, material) {
  check(g.terms.consumption.some((m) => m.material === material), 422, "The contract has no limit for this material");
  return material;
}
// A part of this contract, with its name. Without a part it is the whole one.
function partOf(g, { partId, part }) {
  if (!partId) return part ? { part: textOf(part, wrong, { most: 120 }) } : {};
  const row = partsOf(g).find((p) => p.id === partId);
  check(row, 422, "Choose a part of this contract");
  return { partId: row.id, part: row.name };
}
export function changed(g, values, wanted = {}) {
  check(wanted && typeof wanted === "object" && !Array.isArray(wanted), 422, "Check the terms");
  const next = { ...values },
    held = projectValues(g.contract, g.terms);
  for (const [key, value] of Object.entries(wanted)) {
    const field = ownField(key);
    if (!field) {
      check(Object.hasOwn(held, key), 422, "Check the terms");
      // The same value as Step 11 is no change; another one belongs there.
      check(same(held[key], value), 422, sourceRefused);
    } else if (value === null || value === "") delete next[key];
    else next[key] = take[field.kind](g, field, value);
  }
  return next;
}
// ---------- the clauses of a version ----------
export function clauseFields(c) {
  const control = controls[c.control];
  check(Object.hasOwn(controls, c.control ?? ""), 422, "Choose the control of the clause");
  return {
    clause_no: textOf(c.no, "Check the clause", { most: 60 }) ?? "",
    title: textOf(c.title, "Check the clause", { most: 200 }),
    rule: textOf(c.rule, "Enter the rule in plain words", { needed: true, most: 1000 }),
    control: control.kind,
    control_key: c.control,
    control_note: control.note,
    prompt: control.prompts.join(","),
    evidence: control.evidence,
    state: clauseState(c.control),
  };
}
export function addClause(g, termsId, position, fields) {
  check(fields.clause_no || fields.title, 422, "Enter the number or the title of the clause");
  return g.s.save(clauseTable, {
    project_id: g.projectId,
    contract_id: g.contract.id,
    terms_id: termsId,
    position,
    ...fields,
  });
}
function writeClauses(g, row, wanted) {
  const now = clausesOf(g, row.id);
  let last = now.at(-1)?.position ?? 0;
  for (const c of listOf(wanted, "Check the clause", 60)) {
    const old = c?.id && now.find((x) => x.id === c.id);
    check(c && (!c.id || old), 422, "Check the clause");
    if (c.remove) {
      check(old, 422, "Check the clause");
      g.s.save(clauseTable, { deleted_at: instant(g.deps) }, old);
    } else if (old) {
      const fields = clauseFields(c);
      check(fields.clause_no || fields.title, 422, "Enter the number or the title of the clause");
      g.s.save(clauseTable, fields, old);
    } else addClause(g, row.id, ++last, clauseFields(c));
  }
}
// ---------- a new version ----------
// A copy of the version in force, with its clauses, that a person may change.
export function startVersion(g, base, note) {
  const { n } = g.s.one(
      "SELECT coalesce(max(revision),-1)+1 AS n FROM bill_contract_terms WHERE company_id=? AND contract_id=?",
      g.s.c,
      g.contract.id,
    ),
    id = g.s.save(table, {
      project_id: g.projectId,
      contract_id: g.contract.id,
      revision: n,
      state: "DRAFT",
      ...asColumns(ownValues(base)),
      source_note: textOf(note, "Say why it changes and where it stands in the contract", {
        needed: true,
        most: 300,
      }),
    });
  for (const c of clausesOf(g, base?.id)) {
    const { clause_no, title, rule, control, control_key, control_note, prompt, evidence, state } = c;
    addClause(g, id, c.position, {
      clause_no, title, rule, control, control_key, control_note, prompt, evidence, state,
    });
  }
  return g.s.find(table, id);
}
// The version that may be changed now, or the refusal that says why not.
export function draftOf(g, { note, newVersion, rowVersion }) {
  const { force, next } = standing(g);
  check(next?.state !== "SUBMITTED", 409, "This version waits for approval");
  if (next) {
    check(
      rowVersion === undefined || rowVersion === next.version,
      409,
      "Someone else changed this version. Open it again",
    );
    return g.s.find(table, next.id);
  }
  if (force && newVersion !== true) {
    const bill = billsWith(g)[0];
    check(false, 409, bill
      ? "Bill " + bill.reference + " follows these terms. A change needs a new version"
      : "These terms are in force. A change needs a new version");
  }
  return startVersion(g, force, note);
}
// PUT: change the open version (or start one), fill a missing title, send it for
// approval, or drop it. Everything in one call is saved together or not at all.
export function putTerms(deps, r, key) {
  const { actor, body: b = {} } = r;
  check(actor?.userId, 401, "Sign in required");
  online(b);
  const g = termsScope(deps, actor, b.contractId, termsEdit);
  return atomic(deps.db, () => {
    if (b.titles) return fillTitles(g, b.titles);
    if (b.drop) {
      const row = standing(g).next;
      check(row?.state === "DRAFT", 409, "Only a draft can be dropped");
      for (const c of clausesOf(g, row.id))
        g.s.save(clauseTable, { deleted_at: instant(deps) }, c);
      g.s.save(table, { deleted_at: instant(deps) }, g.s.find(table, row.id));
      return readTerms(g);
    }
    const row = draftOf(g, b);
    const values = changed(g, ownValues(row), b.changes);
    g.s.save(
      table,
      {
        ...asColumns(values),
        ...(b.note !== undefined && {
          source_note: textOf(b.note, "Say why it changes and where it stands in the contract", {
            needed: true,
            most: 300,
          }),
        }),
      },
      row,
    );
    if (b.clauses) writeClauses(g, row, b.clauses);
    if (b.submit) submitTerms(deps, { actor, params: { id: row.id }, body: {} }, key);
    return readTerms(g, row.id);
  });
}
// A title that the template left empty comes from the contract text. It is no
// new term, so it may be entered on a version in force, once.
function fillTitles(g, titles) {
  const { versions } = standing(g);
  let row;
  for (const { id, title } of listOf(titles, "Check the clause", 60)) {
    const c = valid(id) && g.s.find(clauseTable, id);
    row = c && versions.find((v) => v.id === c.terms_id);
    check(row, 422, "Check the clause");
    check(!c.title, 409, "The title is there already. A change needs a new version");
    check(row.state !== "SUBMITTED", 409, "This version waits for approval");
    g.s.save(
      clauseTable,
      { title: textOf(title, "Enter the title as in the contract", { needed: true }) },
      c,
    );
  }
  check(row, 422, "Check the clause");
  return readTerms(g, row.id);
}
// ---------- approval ----------
export function submitTerms(deps, r, key) {
  online(r.body);
  const { row, ...rest } = recordScope(deps, r.actor, table, r.params.id, termsEdit, flag),
    g = { ...rest, ...contractRules(rest) };
  check(open.includes(row.state), 409, "Only a draft can be sent for approval");
  const { force } = standing(g);
  check(
    !force ||
      !same(ownValues(force), ownValues(row)) ||
      !same(plainClauses(g, force.id), plainClauses(g, row.id)),
    422,
    "Nothing has changed in this version",
  );
  return atomic(deps.db, () => {
    g.s.save(table, { state: "SUBMITTED" }, row);
    sendForApproval(
      g,
      {
        type: termsType,
        id: row.id,
        number: g.contract.contract_no + " · " + label(row),
      },
      key,
    );
    return readTerms(g, row.id);
  });
}
export function termsResolver(deps) {
  const paper = paperResolver(deps, {
      type: termsType,
      table,
      right: homeView,
      flag,
      waiting: "SUBMITTED",
      link: (x) => termsPath + "?project=" + x.project_id + "&id=" + x.doc_id + "&q=approval",
      approved(g, row) {
        const old = g.s.one(
          "SELECT * FROM bill_contract_terms WHERE company_id=? AND contract_id=? AND state='APPROVED' AND deleted_at IS NULL",
          g.s.c,
          row.contract_id,
        );
        if (old) g.s.save(table, { state: "SUPERSEDED" }, old);
        g.s.save(table, { state: "APPROVED" }, row);
      },
      returned: (g, row, remark) =>
        g.s.save(table, { state: remark ? "RETURNED" : "DRAFT" }, row),
      send: submitTerms,
    }),
    // Who has to decide: the Project Director joins once a bill followed the
    // terms, and stands in when the Project Manager made the change.
    facts = (actor, projectId, id) => ({
      billed:
        billsWith({
          s: store(deps, actor),
          contract: { id: store(deps, actor).find(table, id).contract_id },
        }).length > 0,
      makerIsPm: actor.roles.some(
        (r) => r.code === "PM" && (!r.projectId || r.projectId === projectId),
      ),
    });
  return {
    ...paper,
    submitContext(actor, projectId, id) {
      paper.submitContext(actor, projectId, id);
      return facts(actor, projectId, id);
    },
    resubmitContext: (actor, x) => facts(actor, x.project_id, x.doc_id),
  };
}
