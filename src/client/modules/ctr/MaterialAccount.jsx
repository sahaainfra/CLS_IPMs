import { DeskSection } from "../../platform/workdesk/DeskParts";
import { Undo2 as SectionUndo2 } from "lucide-react";
import { useState, useRef } from "react";
import { useServerData } from "../../platform/shell/useNavigation";
import { PrintSheet } from "../../platform/print/PrintSheet";
import { api } from "../../platform/api/client";
import { day } from "../../../shared/words/format";
import { money, pct } from "./OrderList";
import "./measurements.css";
import "./material.css";
const qty = (v, u = "") => (v / 1000).toFixed(3) + (u ? " " + u : "");
const labels = { GOOD: "Good", DAMAGED: "Damaged", SCRAP: "Scrap" };
export function ProofStrip({ path, t, language = "en" }) {
  const { data, error } = useServerData(true, path + "/documents");
  const [doc, pick] = useState(null),
    [preview, print] = useState(null),
    ref = useRef(null);
  if (!data)
    return <small role="status">{t(error?.message || "Loading…")}</small>;
  const papers = data.rows.filter(
    (x) => x.kind !== "RETURN_NOTE" || path.includes("returns"),
  );
  function open(x) {
    if (x.print?.startsWith("/api/v1/inv/")) {
      print(x);
      return;
    }
    pick(x);
    ref.current.showModal();
  }
  return (
    <div className="smrDocs jmsActions">
      {papers.map((x, i) => (
        <button key={x.id + x.kind} type="button" onClick={() => open(x)}>
          {x.kind === "PHOTO"
            ? t("Photo") +
              " " +
              (papers.slice(0, i).filter((p) => p.kind === "PHOTO").length + 1)
            : x.kind === "CONFIRMATION"
              ? t("Confirmation")
              : t(x.title)}
        </button>
      ))}
      {preview && (
        <PrintSheet
          path={preview.print.slice(8)}
          fileName={preview.reference + ".pdf"}
          close={() => print(null)}
          language={language}
          t={t}
        />
      )}
      <dialog className="smrDialog" ref={ref} aria-label={t("Documents")}>
        {doc && (
          <div className="jmsStack">
            <div className="jmsSplit">
              <strong>
                {data.reference} · {t(doc.title)}
              </strong>
              <button onClick={() => ref.current.close()}>{t("Close")}</button>
            </div>
            <span>
              {[
                doc.reference,
                doc.by,
                doc.mobile,
                doc.how &&
                  t(
                    doc.how === "CODE"
                      ? "Received by code"
                      : doc.how === "PAPER"
                        ? "Signed slip photo"
                        : "Received",
                  ),
                doc.at && day(doc.at.slice(0, 10), language),
                doc.at &&
                  new Date(doc.at).toLocaleTimeString("en-IN", {
                    timeZone: "Asia/Kolkata",
                  }),
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
            {doc.lines?.map((l, i) => (
              <div key={i}>
                {l.name} · {l.wbs} · {qty(l.quantity, l.unit)}
              </div>
            ))}
            {doc.lat != null && (
              <small>
                {t("GPS")} · {doc.lat}, {doc.lng}
              </small>
            )}
            {doc.open && ["PHOTO", "RECEIPT"].includes(doc.kind) && (
              <img src={doc.open} alt={t(doc.title)} />
            )}
            <button onClick={() => window.print()}>{t("Print")}</button>
          </div>
        )}
      </dialog>
    </div>
  );
}
export function Account({
  d,
  t,
  language,
  select = undefined,
  selected = "",
  reload = undefined,
}) {
  const [id, set] = useState(""),
    row =
      d.rows.find((x) => x.freeId === (selected || id)) ||
      d.rows.find((x) => x.excess) ||
      d.rows[0];
  const dates = (x) => day(x, language);
  const slips = d.issues.filter(
    (x) => x.itemId === row?.itemId && (!row.wbs || x.wbs === row.wbs),
  );
  const pending = d.issues.filter((x) => x.pending);
  const [error, fail] = useState("");
  async function ask(e, l) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    try {
      await api("ctr/work-orders/" + d.workOrderId + "/ask-return", {
        method: "POST",
        body: {
          lineId: l.id,
          quantity: Math.round(Number(f.get("qty")) * 1000),
          due: f.get("due"),
        },
      });
      reload?.();
    } catch (err) {
      fail(err.message);
    }
  }
  const fields = [
    ["Issued", "issued"],
    ["Returned", "returned"],
    ["Net issued", "net"],
    ["Allowed", "allowed"],
    ["In hand", "inHand"],
    ["Excess", "excess"],
  ];
  return (
    <div className="smrAccount jmsStack">
      <section className="panel padBox jmsStack">
        <div className="jmsSplit">
          <h2>{t("Material account")}</h2>
          <small>
            {d.firm} · {d.order}
          </small>
        </div>
        {!row && <small>{t("No free issue items")}</small>}
        {d.rows.map((l) => (
          <button
            type="button"
            className="smrItem workRow"
            key={l.freeId}
            aria-pressed={l === row}
            onClick={() => (select ? select(l.freeId) : set(l.freeId))}
          >
            <span>
              <b>{l.name}</b>
              <small>{t(l.word)}</small>
            </span>
            {fields.map(([k, key]) => (
              <span key={key}>
                <small>{t(key === "excess" && l.saving ? "Saving" : k)}</small>
                {qty(key === "excess" && l.saving ? l.saving : l[key], l.unit)}
              </span>
            ))}
            <span>
              <small>{t("Recovery")}</small>
              <strong>{money(l.recovery)}</strong>
            </span>
          </button>
        ))}
        {row && (
          <>
            <div className="smrStats">
              {[
                [t("Opening"), qty(row.opening)],
                [t("Work done"), qty(row.work)],
                [t("Should have used"), qty(row.should)],
                [
                  t("Allowance") + " · " + pct(row.allowanceBp / 100),
                  qty(row.allowance),
                ],
                [t("Pending return"), qty(row.pending)],
                [t("Recovery rate"), money(row.unitRate)],
              ].map(([a, b]) => (
                <div key={a}>
                  <small>{a}</small>
                  <b>{b}</b>
                </div>
              ))}
            </div>
            {row.recovery > 0 && (
              <div className="smrBand">
                {row.replaceQty > 0 && (
                  <>
                    {t("Replacement rate")} · {qty(row.replaceQty, row.unit)} ×{" "}
                    {money(row.replacementRate)} +{" "}
                  </>
                )}
                {qty(row.excess - (row.replaceQty || 0), row.unit)} ×{" "}
                {money(row.unitRate)} = <strong>{money(row.recovery)}</strong> ·{" "}
                {row.wbs} · {t("At cost")}{" "}
                {money(
                  Math.min(
                    row.recovery,
                    Math.round((row.excess * row.rate) / 1000),
                  ),
                )}{" "}
                · {t("Finance")}{" "}
                {money(
                  Math.max(
                    0,
                    row.recovery - Math.round((row.excess * row.rate) / 1000),
                  ),
                )}
              </div>
            )}
            {row.mrc.map((m) => (
              <small key={m.reference}>
                {m.reference} · {t(m.state === "DRAFT" ? "Draft" : "Approved")}{" "}
                · {t("Issued")} {qty(m.issued, row.unit)} · {t("Recovery")}{" "}
                {money(m.recovery)}
              </small>
            ))}
          </>
        )}
      </section>
      <section className="panel padBox jmsStack">
        <h2>{t("Issue slips from Stores")}</h2>
        {row?.tickets.map((x) => (
          <div key={x.id} className="jmsSplit">
            {x.number} · {x.element} · {dates(x.day)}
            <b>{qty(x.quantity, row.unit)}</b>
          </div>
        ))}
        {slips.map((l) => (
          <div key={l.id} className="smrSlip jmsStack">
            <div className="jmsSplit">
              <b>
                {l.reference} · {dates(l.day)}
              </b>
              <span>{l.store}</span>
              <strong>
                {qty(l.quantity, l.unit)} · {money(l.amount)}
              </strong>
            </div>
            <small>
              {[
                l.receiver,
                l.confirmedBy,
                t(l.receipt),
                !l.signedAt && l.hours + " h",
                l.claimedBy,
              ]
                .filter(Boolean)
                .join(" · ")}{" "}
              · {l.wbs} · {money(l.rate)} / {l.unit}
            </small>
            <ProofStrip {...{ t, language }} path={"inv/issues/" + l.slipId} />
            {d.canAsk &&
              !l.returnable &&
              !l.pending &&
              l.returned < l.quantity && (
                <DeskSection title={t("Ask for return")} icon={SectionUndo2} initial={false}>
                  <form className="jmsFields" onSubmit={(e) => ask(e, l)}>
                    <label>
                      {t("Quantity")}
                      <input
                        name="qty"
                        type="number"
                        min="0.001"
                        step="0.001"
                        required
                      />
                    </label>
                    <label>
                      {t("Due date")}
                      <input name="due" type="date" required />
                    </label>
                    <button>{t("Ask for return")}</button>
                  </form>
                </DeskSection>
              )}
            {l.returns.map((r) => (
              <div className="smrBand" key={r.id}>
                <b>
                  {r.reference} · {dates(r.day)} · {qty(r.quantity, l.unit)} ·{" "}
                  {t(labels[r.condition])}
                </b>
                <p>
                  {r.reason} · {r.receivedBy} ·{" "}
                  {r.acknowledgedBy || t("Receipt not signed")}
                </p>
                <ProofStrip {...{ t, language }} path={"inv/returns/" + r.id} />
              </div>
            ))}
          </div>
        ))}
        {!slips.length && !row?.tickets.length && (
          <small>{t("No issues")}</small>
        )}
        {error && <p role="alert">{t(error)}</p>}
      </section>
      <section className="panel padBox jmsStack">
        <h2>{t("Returns and pending")}</h2>
        {row && (
          <div>
            {t("Good")} · {qty(row.good, row.unit)} · {t("Scrap credit")} ·{" "}
            {qty(row.credited, row.unit)}
          </div>
        )}
        {row?.scrap > 0 && (
          <div>
            {t("Scrap returned, counted inside the allowance")} ·{" "}
            {qty(row.scrap, row.unit)}
          </div>
        )}
        {pending.length ? (
          pending.map((l) => (
            <div key={l.id}>
              {l.reference} · {qty(l.pending, l.unit)} · {dates(l.due)} ·{" "}
              {t(l.pendingWord)} {l.late > 0 && l.late + " " + t("days")}
            </div>
          ))
        ) : (
          <small>{t("No pending returns")}</small>
        )}
      </section>
    </div>
  );
}
export function MaterialTab({ d, t, actor, go }) {
  const [rev, bump] = useState(0),
    [range, set] = useState(/** @type {Record<string,string>} */ ({})),
    [filter, toggle] = useState(false);
  const { data, error } = useServerData(
    true,
    "ctr/work-orders/" + d.id + "/material-account",
    "",
    range,
    String(rev),
  );
  return (
    <section className="jmsPage jmsStack smrPage">
      <div className="smrToolbar">
        <button aria-expanded={filter} onClick={() => toggle(!filter)}>
          {t("Period")} {range.from && day(range.from, actor.language)}{" "}
          {range.to && day(range.to, actor.language)}
        </button>
        <button
          type="button"
          onClick={() => go("/ctr/material-recons", "All", "", d.projectId)}
        >
          {t("Material reconciliations")}
        </button>
      </div>
      {filter && (
        <form
          className="smrDate"
          onSubmit={(e) => {
            toggle(false);
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            const from = String(data.get("from") || "");
            const to = String(data.get("to") || "");
            set({ ...(from && { from }), ...(to && { to }) });
          }}
        >
          {["from", "to"].map((k) => (
            <label key={k}>
              {t(k === "from" ? "From" : "To")}
              <input type="date" name={k} defaultValue={range[k] || ""} />
            </label>
          ))}
          <button>{t("Apply")}</button>
        </form>
      )}
      {data ? (
        <Account
          {...{
            d: data,
            t,
            language: actor.language,
            reload: () => bump((v) => v + 1),
          }}
        />
      ) : (
        <p role="status">{t(error?.message || "Loading…")}</p>
      )}
    </section>
  );
}
