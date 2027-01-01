import { useState } from "react";
import { ppeTerms } from "../../../shared/hsePpe";
import { termLabels, supplyType } from "../../../shared/workOrders";
import { orderTypes } from "../../../shared/subcontracts";
import { PageHeader } from "../../platform/workdesk/PageHeader";
import { useServerData } from "../../platform/shell/useNavigation";
import { Shell, useSend } from "../proc/parts";
import { money, pct } from "./OrderList";
const root = "ctr/work-orders";
const empty = {
  description: "",
  quantityMilli: 0,
  ratePaise: 0,
  unit: "",
  wbsCode: "",
  boqLineId: "",
};
const change = (list, i, b) =>
  list.map((x, j) => (i === j ? { ...x, ...b } : x));
function Section({ title, children }) {
  const [open, toggle] = useState(false);
  return (
    <details
      className="panel padBox"
      onToggle={(e) => toggle(e.currentTarget.open)}
    >
      <summary>{title}</summary>
      {open && children}
    </details>
  );
}
export default function OrderEditor(ctx) {
  const { scope, order, t, back } = ctx,
    projectId = order?.projectId || scope;
  const { data, error } = useServerData(true, root + "/new", "", { projectId });
  if (!data) return <Shell title={t("Work orders")} {...{ back, error, t }} />;
  return <Editor {...{ ...ctx, data, projectId }} />;
}
function Editor({ t, back, order, route, done, data, projectId }) {
  const [draft, set] = useState(
    () =>
      order || {
        type: "ITEM_RATE",
        subcontractorId: route.listParams?.subcontractorId || "",
        terms: data.terms,
        items: [empty],
        machines: [],
        freeIssue: [],
        chargeable: [],
      },
  );
  const [source, choose] = useState("");
  const { send, busy, error } = useSend(root, t);
  const put = (patch) => set((d) => ({ ...d, ...patch }));
  const row = (k, i, b) => put({ [k]: change(draft[k], i, b) });
  const remove = (k, i) => (
    <button
      type="button"
      onClick={() => put({ [k]: draft[k].filter((_, j) => j !== i) })}
    >
      {t("Remove")}
    </button>
  );
  const input = (
    label,
    key,
    obj = draft,
    update = put,
    scale = 0,
    type = "text",
  ) => (
    <label key={key}>
      {t(label)}
      {scale === 100 && key.endsWith("Bp") ? " %" : ""}
      <input
        type={scale ? "number" : type}
        min={scale ? 0 : undefined}
        step={scale ? 1 / scale : undefined}
        value={
          scale ? (obj[key] == null ? "" : obj[key] / scale) : (obj[key] ?? "")
        }
        onChange={(e) =>
          update({
            [key]: scale
              ? Math.round(Number(e.target.value) * scale)
              : e.target.value,
          })
        }
      />
    </label>
  );
  const select = (label, value, items, onChange) => (
    <label>
      {t(label)}
      <select value={value || ""} onChange={(e) => onChange(e.target.value)}>
        <option value="">{t("Choose")}</option>
        {items.map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
      </select>
    </label>
  );
  function save(e) {
    e.preventDefault();
    const body = source
      ? {
          projectId,
          type: draft.type,
          startsOn: draft.startsOn,
          endsOn: draft.endsOn,
        }
      : { ...draft, projectId };
    if (!source)
      body.items = draft.items.map(
        ({
          description,
          boqLineId,
          comparisonLineId,
          wbsCode,
          budgetLineId,
          activityId,
          notInBoq,
          internalReason,
          quantityMilli,
          unit,
          ratePaise,
          milestones,
          drawing,
        }) => ({
          description,
          boqLineId,
          comparisonLineId,
          wbsCode,
          budgetLineId,
          activityId,
          notInBoq,
          internalReason,
          quantityMilli,
          unit,
          ratePaise,
          milestones,
          drawing,
        }),
      );
    send(
      source ? "/from-comparison/" + source : order ? "/" + order.id : "",
      order ? "PATCH" : "POST",
      body,
      done,
    );
  }
  return (
    <form className="woPage" onSubmit={save}>
      <PageHeader
        title={t(order ? "Edit draft" : "New work order") + " · " + projectId}
        back={back}
        t={t}
      />
      <section className="panel padBox woGrid">
        {!order && (
          <label>
            {t("Source")}
            <select value={source} onChange={(e) => choose(e.target.value)}>
              <option value="">{t("Negotiated")}</option>
              {data.comparisons.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.reference}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          {t("Type")}
          <select
            value={draft.type}
            onChange={(e) => put({ type: e.target.value })}
          >
            {Object.entries(orderTypes).map(([k, v]) => (
              <option key={k} value={k}>
                {t(supplyType(k))} {k !== "LABOUR_RATE" && " · " + t(v)}
              </option>
            ))}
          </select>
        </label>
        {input("Start date", "startsOn", draft, put, 0, "date")}
        {input("End date", "endsOn", draft, put, 0, "date")}
        {!source && (
          <>
            {select(
              "Subcontractor",
              draft.subcontractorId,
              data.firms.map((f) => [f.id, f.name]),
              (v) => put({ subcontractorId: v }),
            )}
            {input("Scope", "title")}
            {!draft.comparison && input("Negotiation reason", "reason")}
          </>
        )}
      </section>
      {!source && (
        <>
          <h2>{t("Items")}</h2>
          {draft.items.map((l, i) => {
            const patch = (b) => row("items", i, b),
              boq = data.boq.find((b) => b.id === l.boqLineId);
            const budgets = data.budgets.filter(
              (b) =>
                (l.wbsCode === b.wbsCode ||
                  l.wbsCode.startsWith(b.wbsCode + ".")) &&
                (b.costCode === "LAB-CON") === (draft.type === "LABOUR_RATE"),
            );
            const activities = data.activities.filter(
              (a) => a.wbsCode === l.wbsCode,
            );
            return (
              <section key={i} className="panel padBox woStack">
                <div className="woGrid">
                  <label className="woTick">
                    <input
                      type="checkbox"
                      checked={!!l.notInBoq}
                      onChange={(e) =>
                        patch({
                          notInBoq: e.target.checked,
                          drawing: "",
                          boqLineId: null,
                          activityId: null,
                          budgetLineId: null,
                          wbsCode: "",
                        })
                      }
                    />
                    {t("Not in client BOQ")}
                  </label>
                  {l.notInBoq ? (
                    <>
                      {select(
                        "WBS",
                        l.wbsCode,
                        data.wbs.map((w) => [w.code, w.code + " · " + w.name]),
                        (wbsCode) =>
                          patch({
                            wbsCode,
                            drawing:
                              data.wbs.find((w) => w.code === wbsCode)
                                ?.drawing || "",
                            activityId: null,
                            budgetLineId: null,
                          }),
                      )}
                      {input("Reason", "internalReason", l, patch)}
                      {input("Unit", "unit", l, patch)}
                    </>
                  ) : (
                    select(
                      "Client BOQ",
                      l.boqLineId,
                      data.boq.map((b) => [b.id, b.description]),
                      (id) => {
                        const b = data.boq.find((x) => x.id === id);
                        patch({
                          boqLineId: id,
                          wbsCode: b?.wbsCode || "",
                          drawing:
                            data.wbs.find((w) => w.code === b?.wbsCode)
                              ?.drawing || "",
                          unit: b?.unit || "",
                          description: b?.description || "",
                          quantityMilli: b?.quantityMilli || 0,
                          budgetLineId: null,
                          activityId: null,
                        });
                      },
                    )
                  )}
                  {input("Description", "description", l, patch)}
                  {select(
                    "Budget line",
                    l.budgetLineId || budgets[0]?.id,
                    budgets.map((b) => [b.id, b.costCode + " · " + b.resource]),
                    (budgetLineId) => patch({ budgetLineId }),
                  )}
                  {select(
                    "Activity",
                    l.activityId || activities[0]?.id,
                    activities.map((a) => [a.id, a.title]),
                    (activityId) => patch({ activityId }),
                  )}
                  {input("Drawing", "drawing", l, patch)}
                  {input("Quantity", "quantityMilli", l, patch, 1000)}
                  {input("Rate", "ratePaise", l, patch, 100)}
                </div>
                <p>
                  {l.wbsCode} · {l.unit} · {t("Amount")}{" "}
                  {money(Math.round((l.quantityMilli * l.ratePaise) / 1000))} ·{" "}
                  {t("Client rate")} {money(boq?.ratePaise)}{" "}
                  {l.gate && " · " + t(l.gate.result)}
                </p>
                {draft.type === "LUMP_SUM" && (
                  <>
                    {(l.milestones || []).map((m, j) => (
                      <div key={j} className="woGrid">
                        {input(
                          "Due date",
                          "dueOn",
                          m,
                          (b) =>
                            patch({ milestones: change(l.milestones, j, b) }),
                          0,
                          "date",
                        )}
                        {input(
                          "Share",
                          "shareBp",
                          m,
                          (b) =>
                            patch({ milestones: change(l.milestones, j, b) }),
                          100,
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            patch({
                              milestones: l.milestones.filter(
                                (_, k) => j !== k,
                              ),
                            })
                          }
                        >
                          {t("Remove")}
                        </button>
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() =>
                        patch({ milestones: [...(l.milestones || []), {}] })
                      }
                    >
                      {t("Add milestone")}
                    </button>
                  </>
                )}
                {draft.items.length > 1 && remove("items", i)}
              </section>
            );
          })}
          <button
            type="button"
            onClick={() => put({ items: [...draft.items, empty] })}
          >
            {t("Add item")}
          </button>
          <Section title={t("Terms")}>
            <div className="woGrid">
              {Object.entries(termLabels).map(([k, label]) => {
                const patch = (b) => put({ terms: { ...draft.terms, ...b } });
                if (k === "defectsFrom") return <div key={k}>{select(label,draft.terms[k] || "Completion certificate",["Completion certificate","Client taking over"].map(s=>[s,t(s)]),v=>patch({[k]:v}))}</div>;
                if (k === "ppeIssue") return <div key={k}>{select(label,draft.terms[k],Object.entries(ppeTerms).map(([v,s])=>[v,t(s)]),v=>patch({[k]:v}))}</div>;
                if (k === "retentionRule")
                  return (
                    <div key={k}>
                      {select(
                        label,
                        draft.terms[k],
                        [
                          "After the defects period",
                          "Half at completion, half after defects",
                        ].map((s) => [s, t(s)]),
                        (v) => patch({ [k]: v }),
                      )}
                    </div>
                  );
                return input(
                  label,
                  k,
                  draft.terms,
                  patch,
                  k.endsWith("Bp")
                    ? 100
                    : typeof data.terms[k] === "number"
                      ? 1
                      : 0,
                );
              })}
              {input("Reason for changing terms", "termsReason")}
            </div>
          </Section>
          {["freeIssue", "chargeable", "machines"].map((k, n) => (
            <Section
              key={k}
              title={
                t(["Free issue", "Chargeable materials", "Our machines"][n]) +
                " · " +
                draft[k].length
              }
            >
              {draft[k].map((r, i) => {
                const patch = (b) => row(k, i, b);
                return (
                  <div className="woGrid" key={i}>
                    {n === 2 ? (
                      <>
                        {input("Machine", "name", r, patch)}
                        {input("Hire rate", "ratePaise", r, patch, 100)}
                        {input("Unit", "unit", r, patch)}
                      </>
                    ) : (
                      select(
                        "Material",
                        r.itemId,
                        data.materials.map((m) => [m.id, m.name]),
                        (v) => patch({ itemId: v }),
                      )
                    )}
                    {n === 0 && (
                      <>
                        {select(
                          "WBS",
                          r.wbsCode,
                          [...new Set(draft.items.map((l) => l.wbsCode))].map(
                            (w) => [w, w],
                          ),
                          (v) => patch({ wbsCode: v }),
                        )}
                        {input("Allowance", "allowanceBp", r, patch, 100)}
                        {input("Scrap credit","scrapCreditBp",r,patch,100)}
                        {input("Replacement rate","replacementPaise",r,patch,100)}
                        {input("Quantity per unit","perUnitMilli",r,patch,1000)}
                        {input("Plant grade","plantGrade",r,patch)}
                        {select(
                          "Recovery basis",
                          r.basis,
                          ["ISSUE_RATE", "ISSUE_RATE_PLUS_PCT", "FIXED"].map(
                            (x) => [x, x.replaceAll("_", " ")],
                          ),
                          (v) => patch({ basis: v }),
                        )}
                        {r.basis === "FIXED" &&
                          input("Fixed rate", "fixedRatePaise", r, patch, 100)}
                        {r.basis === "ISSUE_RATE_PLUS_PCT" &&
                          input("Markup", "markupBp", r, patch, 100)}
                      </>
                    )}
                    {n === 1 && input("Handling", "handlingBp", r, patch, 100)}
                    {remove(k, i)}
                  </div>
                );
              })}
              <button
                type="button"
                onClick={() => put({ [k]: [...draft[k], {}] })}
              >
                {t("Add")}
              </button>
            </Section>
          ))}
        </>
      )}
      {order?.items?.map((l) => (
        <p key={l.id}>
          {l.wbsCode} · {t(l.gate.result)} · {pct(l.gate.usedPct)}
        </p>
      ))}
      {error}
      <div className="woActions">
        <button className="primary" type="submit" disabled={busy}>
          {t(source ? "Create from comparison" : "Save draft")}
        </button>
      </div>
    </form>
  );
}
