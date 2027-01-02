// The quantity of every item against the contract and its deviation limit (ERP-137): what
// the contract has, what the book has, what is still to come, and the share of the limit
// that is used. People are told at 80 % and at 100 %, before a bill crosses it. The
// statement goes to the client, and its answer says what is paid past the limit.
import { billPrepare, billSubmit, certificationRecord, homeView } from "../../../shared/bill.js";
import {
  alertLevels,
  answers,
  deviationAnswerType,
  deviationFlag as flag,
  deviationsPath,
  deviationType,
  limitWord,
} from "../../../shared/billDeviation.js";
import { check, valid } from "../eng/validators.js";
import { photosShown } from "../qa/testFiles.js";
import { atomic } from "../updates/store.js";
import { mulDiv, variance } from "./calc.js";
import { beyondLeft } from "./beyond.js";
import { answeredPaper, isOpen, stateOf } from "./clientAnswers.js";
import { tell } from "./events.js";
import { registerGate } from "./gates.js";
import { contractRules } from "./options.js";
import { billProjects, billScope, contractNumber, contractOf, may, recordScope, textOf, whole } from "./service.js";
const table = "bill_deviation_statements",
  forecasts = "bill_qty_forecasts",
  alerts = "bill_deviation_alerts";
// ---------- the items ----------
// Of the limit, in hundredths of a percent. Less work than the contract uses none of it.
const usedOf = (deviationBp, limitBp) => (limitBp ? Math.max(0, mulDiv(deviationBp, 10000, limitBp)) : null);
// Every item of the BOQ in force with its approved measurements and its forecast, and the
// items that stand only in the paper book so far. Without a forecast the item is judged by
// what is done, and it says so.
export function itemsAgainstLimit(g) {
  const contract = contractOf(g),
    limitBp = contract.deviation_bp,
    done = new Map(
      g.s
        .all(
          "SELECT coalesce(boq_line_id,item_code) item,sum(quantity_milli) milli FROM bill_mb_entries WHERE company_id=? AND project_id=? AND state='APPROVED' AND stage_id IS NULL AND extra_item_id IS NULL AND deleted_at IS NULL GROUP BY 1",
          g.s.c,
          g.projectId,
        )
        .map((r) => [r.item, r.milli]),
    ),
    typed = new Map(
      g.s
        .all("SELECT * FROM bill_qty_forecasts WHERE company_id=? AND contract_id=? AND deleted_at IS NULL", g.s.c, contract.id)
        .map((f) => [f.boq_line_id ?? f.item_code, f]),
    ),
    told = Map.groupBy(
      g.s.all("SELECT item_key,level_bp,alerted_on FROM bill_deviation_alerts WHERE company_id=? AND contract_id=? AND deleted_at IS NULL", g.s.c, contract.id),
      (a) => a.item_key,
    ),
    row = (key, { boqLineId, code, name, unit, contractMilli, earlierMilli = 0 }) => {
      const forecast = typed.get(key),
        executedMilli = (done.get(key) ?? 0) + earlierMilli,
        totalMilli = executedMilli + (forecast?.forecast_milli ?? 0),
        deviationBp = variance(totalMilli, contractMilli),
        usedBp = usedOf(deviationBp, limitBp);
      return {
        key,
        boqLineId,
        code,
        name,
        unit,
        contractMilli,
        executedMilli,
        forecastMilli: forecast?.forecast_milli ?? null,
        forecastOn: forecast?.forecast_on ?? null,
        forecastVersion: forecast?.version ?? null,
        totalMilli,
        deviationBp,
        limitBp,
        usedBp,
        word: limitWord(usedBp),
        alerts: (told.get(key) ?? []).map((a) => ({ levelBp: a.level_bp, on: a.alerted_on })).sort((a, b) => a.levelBp - b.levelBp),
      };
    };
  return [
    ...g.s
      .all(
        `SELECT b.id,b.unit,b.quantity_milli,coalesce(b.item_code,w.code) code,coalesce(b.item_title,w.name) name FROM proj_boq_lines b JOIN proj_records r ON r.id=b.record_id AND r.kind='VERSION' AND r.state='APPROVED' AND r.deleted_at IS NULL
         LEFT JOIN proj_wbs w ON w.id=b.wbs_id WHERE b.company_id=? AND b.project_id=? AND b.quantity_milli>0 AND b.deleted_at IS NULL
         AND r.id=(SELECT r2.id FROM proj_records r2 WHERE r2.company_id=r.company_id AND r2.project_id=r.project_id AND r2.kind='VERSION' AND r2.state='APPROVED' AND r2.deleted_at IS NULL ORDER BY r2.created_at DESC,r2.rowid DESC LIMIT 1) ORDER BY code`,
        g.s.c,
        g.projectId,
      )
      .map((b) => row(b.id, { boqLineId: b.id, code: b.code, name: b.name, unit: b.unit, contractMilli: b.quantity_milli })),
    ...[...typed.values()]
      .filter((f) => !f.boq_line_id)
      .map((f) =>
        row(f.item_code, { boqLineId: null, code: f.item_code, name: f.description, unit: f.unit, contractMilli: f.contract_milli, earlierMilli: f.earlier_milli }),
      ),
  ].sort((a, b) => (b.usedBp ?? -1) - (a.usedBp ?? -1) || a.code.localeCompare(b.code));
}
// The people of the bill are told once at each level. An item that came back under it and
// goes over it again is not told twice: the page shows it all the time.
export function raiseAlerts(g, key = null) {
  if (!contractRules(g).opt("deviation_alert")) return [];
  const contract = contractOf(g),
    made = [];
  for (const x of itemsAgainstLimit(g).filter((i) => i.usedBp != null && (!key || i.key === key)))
    for (const level of alertLevels)
      if (x.usedBp >= level && !x.alerts.some((a) => a.levelBp === level)) {
        g.s.save(alerts, {
          project_id: g.projectId,
          contract_id: contract.id,
          item_key: x.key,
          item_code: x.code,
          level_bp: level,
          used_bp: x.usedBp,
          alerted_on: g.day,
        });
        tell(g, "deviation.alert", { docId: x.key, docNo: x.code, levelBp: level, usedBp: x.usedBp });
        made.push({ code: x.code, levelBp: level });
      }
  return made;
}
// What is still to come of an item: the one quantity that a person gives.
export function saveForecast(deps, { actor, body: b = {} }) {
  const g = billScope(deps, actor, b.projectId, billPrepare, flag),
    contract = contractOf(g),
    item = itemsAgainstLimit(g).find((i) => i.key === b.itemKey);
  check(valid(b.itemKey) && item, 422, "Choose the item");
  check(whole(b.forecastMilli, 0, 1e15), 422, "Enter the quantity that is still to come");
  check((item.forecastVersion ?? undefined) === (b.version ?? undefined), 409, "Record changed");
  return atomic(deps.db, () => {
    const old = g.s.one(
      "SELECT * FROM bill_qty_forecasts WHERE company_id=? AND contract_id=? AND coalesce(boq_line_id,item_code)=? AND deleted_at IS NULL",
      g.s.c,
      contract.id,
      item.key,
    );
    g.s.save(
      forecasts,
      {
        ...(!old && { project_id: g.projectId, contract_id: contract.id, boq_line_id: item.boqLineId, item_code: item.code, description: item.name, unit: item.unit }),
        forecast_milli: b.forecastMilli,
        forecast_on: g.day,
        note: textOf(b.note, "The note is too long", { most: 300 }),
      },
      old,
    );
    raiseAlerts(g, item.key);
    return itemsAgainstLimit(g).find((i) => i.key === item.key);
  });
}
// An item that the paper book of the contract has and the BOQ of the ERP has not: what the
// contract says, what was done before the ERP, and what is still to come.
export function openingItem(deps, { actor, body: b = {} }) {
  const g = billScope(deps, actor, b.projectId, billPrepare, flag),
    contract = contractOf(g);
  check(whole(b.contractMilli, 1) && whole(b.earlierMilli) && (b.forecastMilli == null || whole(b.forecastMilli)), 422, "Check the quantities");
  return atomic(deps.db, () => {
    const id = g.s.save(forecasts, {
      project_id: g.projectId,
      contract_id: contract.id,
      item_code: textOf(b.itemCode, "Choose the item", { needed: true, most: 60 }),
      description: textOf(b.description, "Choose the item", { needed: true }),
      unit: textOf(b.unit, "Enter the unit", { needed: true, most: 20 }),
      contract_milli: b.contractMilli,
      earlier_milli: b.earlierMilli,
      forecast_milli: b.forecastMilli ?? null,
      forecast_on: b.forecastMilli == null ? null : g.day,
      source: "EARLIER",
    });
    raiseAlerts(g, b.itemCode);
    return { id };
  });
}
// ---------- the statement ----------
// Its figures are those of the item at this moment. Nobody types them. `past`: a statement
// of the paper file, with its number and its day.
export function saveStatement(deps, r, key_, past = {}) {
  const { actor, body: b = {}, params } = r,
    old = params?.id ? recordScope(deps, actor, table, params.id, billPrepare, flag) : null,
    g = old ?? billScope(deps, actor, b.projectId, billPrepare, flag),
    contract = contractOf(g),
    key = old ? (old.row.boq_line_id ?? old.row.item_code) : b.itemKey,
    item = itemsAgainstLimit(g).find((i) => i.key === key);
  check(item, 422, "Choose the item");
  check(!old || isOpen(old.row), 409, "Only a draft can change");
  check(!old || b.version === old.row.version, 409, "Record changed");
  check(item.forecastMilli != null, 422, "Enter the quantity that is still to come");
  check(item.deviationBp > 0, 422, "This item does not go over the contract quantity");
  check(
    old ||
      !g.s.one(
        "SELECT 1 FROM bill_deviation_statements WHERE company_id=? AND contract_id=? AND (boq_line_id=? OR boq_line_id IS NULL AND item_code=?) AND state IN ('DRAFT','SUBMITTED','RETURNED','WITH_CLIENT') AND deleted_at IS NULL",
        g.s.c,
        contract.id,
        item.boqLineId,
        item.code,
      ),
    409,
    "A statement of this item is open already",
  );
  return atomic(deps.db, () => {
    const id = g.s.save(
        table,
        {
          ...(!old && { project_id: g.projectId, contract_id: contract.id, reference: past.reference ?? contractNumber(g, table, "DS"), boq_line_id: item.boqLineId, item_code: item.code }),
          description: item.name,
          unit: item.unit,
          contract_milli: item.contractMilli,
          executed_milli: item.executedMilli,
          forecast_milli: item.forecastMilli,
          deviation_bp: item.deviationBp,
          limit_bp: item.limitBp,
          reason: textOf(b.reason, "Say why the quantity goes up", { needed: true, most: 500 }),
          statement_on: g.day,
          ...past,
        },
        old?.row,
      ),
      row = g.s.find(table, id);
    return { id, reference: row.reference, version: row.version };
  });
}
// How much lies past the limit, by the figures of the statement.
const beyondMilli = (d) =>
  d.limit_bp == null ? 0 : Math.max(0, d.executed_milli + d.forecast_milli - d.contract_milli - mulDiv(d.contract_milli, d.limit_bp, 10000));
function readAnswer(g, row, b) {
  check(Object.hasOwn(answers, b.answer ?? ""), 422, "Choose the decision of the client");
  if (b.answer === "REFUSED") return { answer: b.answer };
  const milli = b.answer === "ACCEPTED" ? (b.acceptedMilli ?? beyondMilli(row)) : b.acceptedMilli;
  check(whole(milli, 0), 422, "Enter the quantity that the client accepts");
  check(b.beyondRatePaise == null || whole(b.beyondRatePaise, 1), 422, "Check the rate");
  return { answer: b.answer, milli, ratePaise: b.beyondRatePaise ?? null };
}
const way = answeredPaper({
  table,
  type: deviationType,
  answerType: deviationAnswerType,
  link: (x) => deviationsPath + "?" + new URLSearchParams({ project: x.project_id, id: x.doc_id }),
  amountOf: () => 0,
  readAnswer,
  accept(g, row, said) {
    g.s.save(
      table,
      {
        state: "CLOSED",
        answer: said.answer,
        answered_on: said.on,
        answer_file_id: said.fileId,
        accepted_milli: said.milli ?? 0,
        beyond_rate_paise: said.ratePaise,
      },
      row,
    );
    tell(billScope(g.deps, g.actor, g.projectId, homeView, flag), "deviation.answered", { docId: row.id, docNo: row.reference, answer: said.answer });
  },
});
export const deviationResolver = way.resolver,
  deviationAnswerResolver = way.answerResolver,
  submitStatement = way.submit,
  sendStatement = way.send,
  answerStatement = way.answer;
function statementView(g, d) {
  const state = stateOf(d),
    said = d.answer_json ? JSON.parse(d.answer_json) : null;
  return {
    id: d.id,
    version: d.version,
    projectId: d.project_id,
    reference: d.reference,
    itemKey: d.boq_line_id ?? d.item_code,
    code: d.item_code,
    name: d.description,
    unit: d.unit,
    contractMilli: d.contract_milli,
    executedMilli: d.executed_milli,
    forecastMilli: d.forecast_milli,
    deviationBp: d.deviation_bp,
    limitBp: d.limit_bp,
    beyondMilli: beyondMilli(d),
    reason: d.reason,
    statementOn: d.statement_on,
    state,
    sentOn: d.sent_on,
    sentRef: d.sent_ref,
    sentBack: d.sent_back,
    answer: d.answer,
    answeredOn: d.answered_on,
    acceptedMilli: d.accepted_milli,
    beyondRatePaise: d.beyond_rate_paise,
    leftMilli: d.boq_line_id && d.state === "CLOSED" ? beyondLeft(g, d, d.boq_line_id) : null,
    file: d.answer_file_id ? (photosShown(g, [d.answer_file_id])[0] ?? null) : null,
    said: said && d.answer_state !== "APPROVED" ? { ...said, state: d.answer_state } : null,
    docType: state === "ANSWER" || d.answer_state === "RETURNED" ? deviationAnswerType : deviationType,
    sent: d.source === "ERP" && d.state !== "DRAFT",
    can: {
      edit: isOpen(d) && may(g, billPrepare),
      submit: isOpen(d) && may(g, billPrepare),
      send: state === "TO_SEND" && may(g, billSubmit),
      answer: state === "WITH_CLIENT" && may(g, certificationRecord),
    },
  };
}
export function listStatements(deps, { actor, query: q = {} }) {
  const scopes = billProjects(deps, actor, q.projectId, homeView, flag).map((p) => billScope(deps, actor, p.code, homeView, flag)),
    near = q.near === "1";
  return {
    today: scopes[0].day,
    projects: scopes
      .filter((g) => g.s.one("SELECT 1 FROM proj_contracts WHERE company_id=? AND project_id=? AND approval='APPROVED' AND deleted_at IS NULL", g.s.c, g.projectId))
      .map((g) => {
        const all = itemsAgainstLimit(g),
          count = (word) => all.filter((i) => i.word === word).length;
        return {
          projectId: g.projectId,
          name: g.projects[0].name,
          limitBp: contractOf(g).deviation_bp,
          alertsOn: contractRules(g).opt("deviation_alert") === true,
          counts: { all: all.length, near: count("NEAR"), beyond: count("BEYOND") },
          items: all.filter((i) => !near || ["NEAR", "BEYOND"].includes(i.word)),
          statements: g.s
            .all(
              "SELECT * FROM bill_deviation_statements WHERE company_id=? AND project_id=? AND state<>'WITHDRAWN' AND deleted_at IS NULL ORDER BY statement_on DESC,reference DESC LIMIT 200",
              g.s.c,
              g.projectId,
            )
            .map((d) => statementView(g, d)),
          can: { forecast: may(g, billPrepare) },
        };
      }),
  };
}
// ---------- the line of the checklist ----------
// Before a bill crosses the limit of an item its statement is with the client. The items
// of the bill count, with what stands in it past the limit.
registerGate("DEVIATION", (g, bill) => {
  const lines = bill.lines ?? (bill.id ? g.s.all("SELECT * FROM bill_client_bill_items WHERE company_id=? AND bill_id=? AND deleted_at IS NULL", g.s.c, bill.id) : []),
    // An item of the BOQ, or the code of the paper book.
    nameOf = (x) => x.boq_line_id ?? x.item_code,
    live = new Set(lines.filter((i) => !i.held).map(nameOf)),
    over = new Map(lines.filter((i) => i.rate_rule === "BEYOND").map((i) => [nameOf(i), i.item_code])),
    statements = g.s.all(
      "SELECT reference,boq_line_id,item_code,state,deviation_bp,limit_bp FROM bill_deviation_statements WHERE company_id=? AND project_id=? AND state<>'WITHDRAWN' AND deleted_at IS NULL ORDER BY reference",
      g.s.c,
      g.projectId,
    ),
    past = statements.filter((d) => (live.has(nameOf(d)) || over.has(nameOf(d))) && d.limit_bp != null && d.deviation_bp > d.limit_bp),
    waits = past.filter((d) => !["WITH_CLIENT", "CLOSED"].includes(d.state)),
    none = [...over].filter(([item]) => !statements.some((d) => nameOf(d) === item)).map(([, code]) => code);
  return waits.length || none.length
    ? { no: [...waits.map((d) => d.reference), ...none].join(", "), reason: "The deviation statement is not with the client yet" }
    : { word: "ELIGIBLE", evidence: past.length ? [["Statement", past.map((d) => d.reference).join(", ")]] : [] };
});
export const routes = [
  ["get", "/bill/deviation-statements", homeView, listStatements],
  ["post", "/bill/deviation-statements", billPrepare, saveStatement, 201],
  ["put", "/bill/deviation-statements/:id", billPrepare, saveStatement],
  ["post", "/bill/deviation-statements/:id/submit", billPrepare, way.submit],
  ["post", "/bill/deviation-statements/:id/send", billSubmit, way.send],
  ["post", "/bill/deviation-statements/:id/answer", certificationRecord, way.answer],
  ["put", "/bill/qty-forecasts", billPrepare, saveForecast],
];
