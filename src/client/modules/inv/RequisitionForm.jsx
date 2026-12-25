import { useState } from "react";
import { requisitionsPath } from "../../../shared/stores";
import { todayIST } from "../../../shared/today";
import { useServerData } from "../../platform/shell/useNavigation";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { fullDate } from "../fin/words";
import { Finder, LiveGate } from "../proc/Indents";
import { milli, Shell, useSend } from "../proc/parts";
import { quantity } from "./words";
const search = "inv/requisitions/search";
export function NewRequisition({ go, scope, t }) {
  const { data, error } = useServerData(true, "inv/requisitions", "", {
      projectId: "all",
      size: "1",
    }),
    [chosen, choose] = useState(scope),
    title = t("New requisition"),
    back = () => go(requisitionsPath, "All", "", scope);
  if (!data) return <Shell {...{ title, back, error, t }} />;
  const projects = data.projects.filter((p) => data.canCreate.includes(p.code));
  if (!projects.length)
    return <Shell {...{ title, back, t }} error={{ status: 403 }} />;
  const project = projects.some((p) => p.code === chosen)
    ? chosen
    : projects[0].code;
  return (
    <div className="finMaster procPage storesPage">
      <PageHeader
        t={t}
        title={title}
        parent={t("Requisitions")}
        back={back}
        project={
          projects.length > 1 && (
            <select
              className="singleProject"
              aria-label={t("Project")}
              value={project}
              onChange={(e) => choose(e.target.value)}
            >
              {projects.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.name}
                </option>
              ))}
            </select>
          )
        }
      />
      <Form
        key={project}
        {...{ project, go, t }}
        close={back}
        done={(r) => go(requisitionsPath, "All", r.id, project)}
      />
    </div>
  );
}
const blank = () => ({ key: crypto.randomUUID(), quantity: "" });
const ready = (l) => l.wbsCode && l.itemId && Number(l.quantity) > 0;
function Form({ project, go, close, done, t }) {
  const { busy, send, error } = useSend("inv/requisitions", t),
    phone = usePhone(),
    stores = useServerData(true, search, "", {
      projectId: project,
      kind: "store",
    }),
    [lines, change] = useState(() => [blank()]),
    [chosen, choose] = useState(""),
    [needBy, need] = useState("");
  if (!stores.data)
    return (
      <p className="panel padBox" role="status">
        {t(stores.error?.message ?? "Loading")}
      </p>
    );
  const storeId = chosen || stores.data[0]?.id;
  const set = (key, next) =>
    change((all) => all.map((l) => (l.key === key ? { ...l, ...next } : l)));
  const buttons = [
    <button key="close" type="button" onClick={close}>
      {t("Cancel")}
    </button>,
    <button
      key="save"
      className="primary"
      form="requisition"
      disabled={busy || !storeId || !lines.every(ready)}
    >
      {t("Send")}
    </button>,
  ];
  return (
    <form
      id="requisition"
      className="procForm"
      onSubmit={(e) => {
        e.preventDefault();
        const { purpose } = Object.fromEntries(new FormData(e.currentTarget));
        send(
          "",
          "POST",
          {
            projectId: project,
            storeId,
            needBy,
            purpose,
            lines: lines.map((l) => ({
              wbsCode: l.wbsCode,
              itemId: l.itemId,
              budgetLineId: l.budgetLineId ?? undefined,
              quantityMilli: milli(l.quantity),
            })),
          },
          done,
        );
      }}
    >
      {lines.map((l, i) => (
        <section
          key={l.key}
          aria-label={t("Line") + " " + (i + 1)}
          className="panel padBox fields finForm"
        >
          <Finder
            key={"wbs" + l.wbsCode}
            source={search}
            label={t("WBS code")}
            value={l.wbsCode && l.wbsCode + " · " + l.wbsName}
            kind="wbs"
            {...{ project, t }}
            pick={(r) =>
              set(l.key, {
                wbsCode: r.code,
                wbsName: r.name,
                itemId: "",
                item: "",
              })
            }
            row={(r) => [r.name, r.code]}
          />
          {l.wbsCode && (
            <Finder
              key={"item" + l.wbsCode + l.itemId}
              source={search}
              label={t("Item")}
              value={l.item && l.item + " · " + l.itemCode}
              kind="item"
              wbsCode={l.wbsCode}
              {...{ project, t }}
              pick={(r) =>
                set(l.key, {
                  itemId: r.id,
                  item: r.name,
                  itemCode: r.code,
                  unit: r.unit,
                  budgetLineId: r.budgetLineId,
                  budgetItem: r.budgetItem,
                })
              }
              row={(r) => [
                r.name,
                r.code +
                  " · " +
                  t(r.inBudget ? "In the budget" : "Not in the budget"),
              ]}
            />
          )}
          {l.itemId && (
            <>
              <label>
                {t("Quantity")} ({t(l.unit)})
                <input
                  type="number"
                  inputMode="decimal"
                  min="0.001"
                  step="0.001"
                  required
                  value={l.quantity}
                  onChange={(e) => set(l.key, { quantity: e.target.value })}
                />
              </label>
              <LiveGate stage="ALLOC" line={l} {...{ project, go, t }} />
              <Stock line={l} {...{ project, storeId, needBy, t }} />
            </>
          )}
          {lines.length > 1 && (
            <div className="wide finButtons">
              <button
                type="button"
                onClick={() => change(lines.filter((x) => x.key !== l.key))}
              >
                {t("Remove")}
              </button>
            </div>
          )}
        </section>
      ))}
      <div className="panel padBox fields finForm">
        <div className="wide">
          <button
            type="button"
            onClick={() => change([...lines, blank()])}
            disabled={!lines.every(ready)}
          >
            {t("Add a line")}
          </button>
        </div>
        <label>
          {t("Store")}
          <select value={storeId} onChange={(e) => choose(e.target.value)}>
            {stores.data.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("Need by")}
          <input
            type="date"
            required
            min={todayIST()}
            value={needBy}
            onChange={(e) => need(e.target.value)}
          />
        </label>
        <label className="wide">
          {t("Purpose")}
          <input name="purpose" required minLength={3} maxLength={200} />
        </label>
        {error && <div className="wide">{error}</div>}
        {!phone && <div className="wide finButtons">{buttons}</div>}
      </div>
      {phone && <PhoneActionBar t={t}>{buttons}</PhoneActionBar>}
    </form>
  );
}
// The store, the plan and what is on its way, as the quantity is typed.
function Stock({ line: l, project, storeId, needBy, t }) {
  const quantityMilli = milli(l.quantity || 0);
  const { data } = useServerData(
    quantityMilli > 0 && !!storeId,
    "inv/requisitions/stock",
    "",
    {
      projectId: project,
      storeId,
      itemId: l.itemId,
      wbsCode: l.wbsCode,
      quantityMilli: String(quantityMilli),
      needBy,
    },
    "",
    true,
  );
  if (!data || !quantityMilli) return null;
  return (
    <div className="wide storesWhat">
      <StockWords {...{ facts: data, store: data.store, unit: l.unit, t }} />
      {data.planWords && <small>{t(data.planWords)}</small>}
      {data.ask && (
        <small>
          {t("Ask for a budget revision")}: {data.ask}
        </small>
      )}
    </div>
  );
}
// "In stock 11.620 MT at Lakeview main store; 6.380 MT short: PO-0415 (…)".
export function StockWords({ facts, store, unit, link = undefined, t }) {
  const { stock, shortMilli, cover, missingMilli } = facts,
    kept = [
      stock.heldMilli > 0 &&
        t("On hold") + " " + quantity(stock.heldMilli, t(unit)),
      stock.reservedMilli > 0 &&
        t("Reserved") + " " + quantity(stock.reservedMilli, t(unit)),
    ].filter(Boolean);
  return (
    <>
      <span>
        {t("Free stock")} <b>{quantity(stock.freeMilli, t(unit))}</b> · {store}
        {shortMilli > 0 && (
          <>
            {" · "}
            <b>{quantity(shortMilli, t(unit))}</b> {t("short")}
          </>
        )}
      </span>
      {kept.length > 0 && <small>{kept.join(" · ")}</small>}
      {cover.map((c) => (
        <small key={c.kind + c.id}>
          {link && c.path ? link(c) : c.reference} ({t(c.words)})
          {c.coversMilli !== null
            ? " · " + quantity(c.coversMilli, t(unit))
            : " · " + quantity(c.openMilli, t(c.unit))}
          {c.on && " · " + t("Due on") + " " + fullDate(c.on)}
        </small>
      ))}
      {missingMilli > 0 && (
        <small className="procLate">
          {t("Nothing covers")} {quantity(missingMilli, t(unit))}
        </small>
      )}
    </>
  );
}
