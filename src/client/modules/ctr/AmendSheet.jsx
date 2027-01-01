import { useState } from "react";
import { ppeTerms } from "../../../shared/hsePpe";
import { termLabels } from "../../../shared/workOrders";
import { RecordFiles } from "../../platform/workdesk/RecordFiles";
import { useServerData } from "../../platform/shell/useNavigation";
import { useSend } from "../proc/parts";
import { Clause } from "./PriceVariation";
import { money } from "./OrderList";
import { quantity } from "../proc/words";
export function AmendSheet({
  d,
  list,
  revision,
  prefill = null,
  t,
  done,
  back,
  actor,
}) {
  const initial = revision?.after || d;
  const [draft, set] = useState(() => ({
    pv: undefined,
    reason: revision?.reason || "",
    endsOn: initial.endsOn,
    delayId: initial.delayId || "",
    items: initial.items.map(
      ({ id, quantityMilli, ratePaise, variationId }) => ({
        id,
        quantityMilli:
          prefill?.itemId === id ? prefill.quantityMilli : quantityMilli,
        ratePaise,
        variationId,
      }),
    ),
    terms: initial.terms,
    extraItems: [],
  }));
  const [terms, toggle] = useState(false),
    [quotes, refresh] = useState(0);
  const { data } = useServerData(true, "ctr/work-orders/new", "", {
    projectId: d.projectId,
  });
  const { data: updated } = useServerData(
    !!quotes,
    "ctr/work-orders/" + d.id + "/revisions",
    "",
    undefined,
    String(quotes),
  );
  const { send, busy, error } = useSend("ctr/work-orders/" + d.id, t);
  const change = (patch) => set((prev) => ({ ...prev, ...patch }));
  const row = (key, i, patch) =>
    change({
      [key]: draft[key].map((l, j) => (j === i ? { ...l, ...patch } : l)),
    });
  const field = (obj, label, k, update, scale = 0, type = "text") => (
    <label key={k}>
      {t(label)}
      {k.endsWith("Bp") ? " %" : ""}
      <input
        type={scale ? "number" : type}
        min={scale ? 0 : undefined}
        step={scale ? 1 / scale : undefined}
        value={obj[k] == null ? "" : scale ? obj[k] / scale : obj[k]}
        onChange={(e) =>
          update({
            [k]: scale
              ? Math.round(Number(e.target.value) * scale)
              : e.target.value,
          })
        }
      />
    </label>
  );
  const opts = updated?.options || list.options;
  const select = (label, rows, id, choose) => (
    <label>
      {t(label)}
      <select value={id || ""} onChange={(e) => choose(e.target.value)}>
        <option value="">{t("Choose")}</option>
        {rows.map((o) => (
          <option key={o.id} value={o.id}>
            {o.reference || o.code} {o.title || o.description}
          </option>
        ))}
      </select>
    </label>
  );
  const variation = (l, edit) =>
    opts.variations.length > 0 &&
    select("Client variation", opts.variations, l.variationId, (variationId) =>
      edit({ variationId }),
    );
  const editTerm = (patch) => change({ terms: { ...draft.terms, ...patch } });
  const submit = () =>
    send(
      revision ? "/revisions/" + revision.revision : "/amend",
      revision ? "PATCH" : "POST",
      { ...draft, version: revision?.version },
      done,
    );
  return (
    <section className="woStack woAmend">
      <div className="panel padBox woStack">
        <h2>
          {t("Amend")} · {d.reference}
        </h2>
        <label>
          {t("Reason")}
          <textarea
            value={draft.reason}
            onChange={(e) => change({ reason: e.target.value })}
          />
        </label>
        <div className="woGrid">
          {field(draft, "End date", "endsOn", change, 0, "date")}
          {opts.delays.length > 0 &&
            select("Delay record", opts.delays, draft.delayId, (delayId) =>
              change({ delayId }),
            )}
        </div>
        {list.hindrance && (
          <p>
            {list.evidence
              ? t("Hindrance days") + " · " + list.evidence.days
              : t("No hindrance records yet")}
          </p>
        )}
      </div>
      {draft.items.map((l, i) => {
        const before = initial.items[i],
          edit = (patch) => row("items", i, patch);
        return (
          <div key={l.id} className="panel padBox woStack">
            <h3>{before.description}</h3>
            <p>
              {quantity(before.quantityMilli, before.unit)} ×{" "}
              {money(before.ratePaise)}
            </p>
            <div className="woGrid">
              {field(l, "Quantity", "quantityMilli", edit, 1000)}
              {(!before.extra || before.rateBasis === "MARKET") &&
                field(l, "Rate", "ratePaise", edit, 100)}
              {variation(l, edit)}
            </div>
            <strong>
              {t("Difference")} ·{" "}
              {money(
                Math.round((l.quantityMilli * l.ratePaise) / 1000) -
                  before.amountPaise,
              )}
            </strong>
          </div>
        );
      })}
      {draft.extraItems.map((l, i) => {
        const edit = (patch) => row("extraItems", i, patch);
        return (
          <div className="panel padBox woStack" key={i}>
            <h3>
              {t("Extra item")} {i + 1}
            </h3>
            <div className="woActions">
              {[
                ["CLIENT", "Client rate"],
                ["ANALYSIS", "Rate analysis"],
                ["MARKET", "Market rate"],
              ].map(([k, label]) => (
                <button
                  key={k}
                  aria-pressed={l.rateBasis === k}
                  onClick={() =>
                    edit({
                      rateBasis: k,
                      analysisId: null,
                      quoteIds: [],
                      notInBoq: false,
                    })
                  }
                >
                  {t(label)}
                </button>
              ))}
            </div>
            <div className="woGrid">
              {l.rateBasis !== "CLIENT" && (
                <label className="woTick">
                  <input
                    type="checkbox"
                    checked={!!l.notInBoq}
                    onChange={(e) =>
                      edit({ notInBoq: e.target.checked, boqLineId: null })
                    }
                  />
                  {t("Not in client BOQ")}
                </label>
              )}
              {l.notInBoq ? (
                <>
                  {select(
                    "WBS",
                    (data?.wbs || []).map((x) => ({
                      id: x.code,
                      code: x.code,
                      title: x.name,
                    })),
                    l.wbsCode,
                    (wbsCode) => edit({ wbsCode }),
                  )}
                  {field(l, "Unit", "unit", edit)}
                  {field(l, "Reason", "internalReason", edit)}
                </>
              ) : (
                select(
                  "Client BOQ",
                  data?.boq || [],
                  l.boqLineId,
                  (boqLineId) =>
                    edit({
                      boqLineId,
                      description: data?.boq.find((b) => b.id === boqLineId)
                        ?.description,
                    }),
                )
              )}
              {field(l, "Description", "description", edit)}
              {field(l, "Quantity", "quantityMilli", edit, 1000)}
              {l.rateBasis === "ANALYSIS" &&
                select(
                  "Rate analysis",
                  opts.analyses,
                  l.analysisId,
                  (analysisId) => edit({ analysisId }),
                )}
              {l.rateBasis === "MARKET" &&
                field(l, "Rate", "ratePaise", edit, 100)}
              {variation(l, edit)}
              {field(l, "Work from", "workFrom", edit, 0, "date")}
              {l.workFrom &&
                field(l, "Reason for late approval", "lateReason", edit)}
            </div>
            {l.rateBasis === "MARKET" && (
              <>
                <RecordFiles
                  actor={actor}
                  entityType="ctr_work_orders"
                  entityId={d.id}
                  projectId={d.projectId}
                  kind="QUOTE"
                  canAttach={true}
                  language={actor.language}
                />
                <button onClick={() => refresh((v) => v + 1)}>
                  {t("Refresh quotes")}
                </button>
                {opts.quotes.map((q) => (
                  <label key={q.id} className="woTick">
                    <input
                      type="checkbox"
                      checked={l.quoteIds.includes(q.id)}
                      onChange={(e) =>
                        edit({
                          quoteIds: e.target.checked
                            ? [...l.quoteIds, q.id]
                            : l.quoteIds.filter((x) => x !== q.id),
                        })
                      }
                    />
                    {q.name}
                  </label>
                ))}
              </>
            )}
            <button
              onClick={() =>
                change({
                  extraItems: draft.extraItems.filter((_, j) => i !== j),
                })
              }
            >
              {t("Remove")}
            </button>
          </div>
        );
      })}
      <button
        onClick={() =>
          change({
            extraItems: [
              ...draft.extraItems,
              { rateBasis: "CLIENT", quoteIds: [] },
            ],
          })
        }
      >
        {t("Add extra item")}
      </button>
      <button onClick={() => toggle(!terms)} aria-expanded={terms}>
        {t("Terms")}
      </button>
      {terms && (
        <div className="panel padBox woGrid">
          {Object.entries(termLabels).map(([k, label]) =>
            k === "ppeIssue" ? (
              <label key={k}>
                {t(label)}
                <select value={draft.terms[k] || ""} onChange={(e) => editTerm({ [k]: e.target.value })}>
                  <option value="">{t("Choose")}</option>
                  {Object.entries(ppeTerms).map(([v, s]) => (
                    <option key={v} value={v}>
                      {t(s)}
                    </option>
                  ))}
                </select>
              </label>
            ) : field(
              draft.terms,
              label,
              k,
              editTerm,
              k.endsWith("Bp")
                ? 100
                : ["paymentDays", "defectsMonths"].includes(k)
                  ? 1
                  : 0,
            ),
          )}
        </div>
      )}
      {list.pvEnabled && (
        <Clause
          t={t}
          value={draft.pv || initial.pv}
          update={(pv) => change({ pv })}
        />
      )}
      {error}
      <div className="woActions">
        <button onClick={back}>{t("Back")}</button>
        <button
          className="primary"
          onClick={submit}
          disabled={busy || draft.reason.trim().length < 10}
        >
          {t("Save draft")}
        </button>
      </div>
    </section>
  );
}
