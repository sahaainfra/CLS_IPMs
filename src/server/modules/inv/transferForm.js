import { can } from "../../platform/authz/index.js";
import { applies } from "../../platform/workflow/chains.js";
import {
  issueCreate,
  storesReport,
  transferCreate,
  transferFlag as flag,
  transferType,
} from "../../../shared/stores.js";
import { isEnabled } from "../core/flags.js";
import { check, valid } from "../eng/validators.js";
import { budgetInForce } from "../proc/service.js";
import { store, today } from "../updates/store.js";
import { limitsOf } from "./protocol.js";
import { placeOf, sameUnit } from "./grns.js";
import { averageOf } from "./issues.js";
import { unitOf, valueOf } from "./posting.js";
import { askWork, freeStock } from "./requisitions.js";
import { sameItems } from "./stockBySite.js";
import { stepsOfChain } from "./transferRead.js";
// The choices of the request or the offer of a transfer. A project may ask any
// store of the company, so the stores of the other project are in the list.
function begin(deps, actor, { fromStoreId, toStoreId }) {
  check(actor?.userId, 401, "Sign in required");
  check(
    isEnabled(deps.db, flag, deps.config.mode, actor.companyId),
    404,
    "Page unavailable",
  );
  const s = store(deps, actor),
    projects = s
      .all(
        "SELECT code,name FROM proj_projects WHERE company_id=? AND deleted_at IS NULL ORDER BY code",
        s.c,
      )
      .map((p) => ({
        ...p,
        asks: can(actor, transferCreate, { projectId: p.code }),
        keeps:
          can(actor, transferCreate, { projectId: p.code }) &&
          can(actor, issueCreate, { projectId: p.code }),
      })),
    mine = projects.filter((p) => p.asks).map((p) => p.code);
  check(mine.length, 403, "Stores access denied");
  const place = (id) => (id ? s.find("inv_stores", String(id)) : null),
    from = place(fromStoreId),
    to = place(toStoreId);
  check(
    [from, to].filter(Boolean).every((x) => x.state === "ACTIVE") &&
      (!from || !to || [from, to].some((x) => mine.includes(x.project_id))),
    403,
    "Stores access denied",
  );
  return { s, projects, mine, from, to };
}
const sees = (actor, places) =>
  places.some(
    (x) => x && can(actor, storesReport, { projectId: x.project_id }),
  );
export function transferStart(deps, actor, query = {}) {
  const { s, projects, mine, from, to } = begin(deps, actor, query),
    stores = s
      .all(
        "SELECT id,name,project_id AS project,kind FROM inv_stores WHERE company_id=? AND state='ACTIVE' AND deleted_at IS NULL ORDER BY project_id,code",
        s.c,
      )
      .map((x) => ({ ...x, mine: mine.includes(x.project) })),
    values = sees(actor, [from, to]),
    { rows, groupOf } = sameItems(s),
    into = to ? rows.filter((r) => r.project_id === to.project_id) : [];
  return {
    projects,
    stores,
    items: from
      ? s
          .all(
            "SELECT i.id,i.code,i.name FROM inv_stock k JOIN mdm_items i ON i.id=k.item_id WHERE k.company_id=? AND k.store_id=? AND k.quantity_milli>0 AND k.deleted_at IS NULL ORDER BY i.name",
            s.c,
            from.id,
          )
          .map((i) => ({
            ...i,
            unit: unitOf(s, i.id),
            freeMilli: freeStock(s, from.id, i.id, today(deps)).freeMilli,
            ratePaise: values
              ? averageOf(s, { storeId: from.id, item: i })
              : null,
            // The same material in the list of the receiving project.
            toItemId:
              to &&
              (groupOf(i.id)?.find((r) => r.project_id === to.project_id)?.id ??
                null),
          }))
      : [],
    toItems: into.map(({ id, code, name, unit }) => ({ id, code, name, unit })),
  };
}
// One line that is being typed: the free stock, its value at today's average,
// the works of the receiving budget that hold the item, and the budget's words.
export function transferCheck(deps, actor, query = {}) {
  const { s, from, to } = begin(deps, actor, query),
    { itemId, toItemId, toWbsCode, quantityMilli } = query,
    item = s.find("mdm_items", String(itemId ?? "")),
    milli = quantityMilli ? Number(quantityMilli) : 0;
  check(
    from && to && item?.project_id === from.project_id,
    422,
    "Check store and item",
  );
  check(Number.isSafeInteger(milli) && milli >= 0, 422, "Enter a quantity");
  const between = from.project_id !== to.project_id,
    unit = unitOf(s, item.id),
    value = valueOf(milli, averageOf(s, { storeId: from.id, item })),
    g = { deps, actor, s, projectId: to.project_id },
    toItem = between && toItemId ? s.find("mdm_items", String(toItemId)) : null;
  check(
    !toItem || toItem.project_id === to.project_id,
    422,
    "Choose the item of the receiving project",
  );
  check(
    !toItem || sameUnit(unitOf(s, toItem.id), unit),
    422,
    `${item.name} is kept in ${unit} and ${toItem?.name} in ${toItem && unitOf(s, toItem.id)}`,
  );
  const asked =
    toItem && milli && valid(toWbsCode)
      ? askWork(
          g,
          { wbsCode: toWbsCode, item: toItem, milli, unit },
          "ALLOC",
          0,
        )
      : null;
  return {
    unit,
    stock: freeStock(s, from.id, item.id, today(deps)),
    valuePaise: sees(actor, [from, to]) ? value : null,
    works: toItem ? worksOf(g, toItem) : [],
    result: asked?.result ?? null,
    blocked: asked?.blocked ?? false,
    words: asked?.words ?? null,
    approvers: approversOf(
      s,
      between,
      value,
      limitsOf(s, from.project_id, transferType),
    ),
  };
}
function worksOf(g, item) {
  const names = new Map(
    g.s
      .all(
        "SELECT code,name FROM proj_wbs WHERE company_id=? AND project_id=? AND deleted_at IS NULL",
        g.s.c,
        g.projectId,
      )
      .map((w) => [w.code, w.name]),
  );
  return [...new Set(budgetInForce(g).lines.map((l) => l.wbs_code))]
    .filter((code) => names.has(code) && placeOf(g, item, code).now)
    .map((code) => ({ code, name: names.get(code) }));
}
const approversOf = (s, between, paise, limits) =>
  between
    ? stepsOfChain(s, transferType)
        .filter((step) =>
          applies(step, {
            betweenProjects: true,
            betweenPaise: paise,
            limits,
          }),
        )
        .map((step) => step.label)
    : [];
