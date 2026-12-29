import { api } from "../../platform/api/client";
import { useState } from "react";
import { orderPath, termLabels, termText } from "../../../shared/workOrders";
import { useServerData } from "../../platform/shell/useNavigation";
import { SubProtocol } from "./SubProtocol";
import { PageHeader } from "../../platform/workdesk/PageHeader";
import { PrintSheet } from "../../platform/print/PrintSheet";
import { Shell, useSend } from "../proc/parts";
import { fullDate } from "../fin/words";
import { quantity } from "../proc/words";
import { money, pct, stateText } from "./OrderList";
import { AmendSheet } from "./AmendSheet";
import { HindranceRows } from "./HindranceRows";
import { PriceVariation } from "./PriceVariation";
const root = (d) => "ctr/work-orders/" + d.id;
const show = (go, d, n) =>
  go(orderPath + "/" + d.id + "/revisions/" + n, "All", "", d.projectId);
const delta = (v) => (v > 0 ? "+" : "") + money(v);
function State({ r, t }) {
  return (
    <strong>
      {t(stateText(r.state))} {r.waitingWith?.join(", ")}
      {r.approvedBy?.length > 0 && (
        <small>
          {" "}
          · {t("Approved by")} {r.approvedBy.join(", ")}
        </small>
      )}
    </strong>
  );
}
export function RevisionList(ctx) {
  const { d, t, go } = ctx;
  const [action, set] = useState(""),
    [reason, why] = useState("");
  const { data: list, error } = useServerData(true, root(d) + "/revisions");
  const call = useSend(root(d), t);
  if (!list) return <p role="status">{t(error?.message || "Loading")}</p>;
  const done = (r) => show(go, d, r.revision);
  if (action === "Amend")
    return <AmendSheet {...ctx} list={list} done={done} back={() => set("")} />;
  return (
    <section className="woStack woRevisions">
      <div className="panel padBox woStack">
        <div className="woLine">
          <h2>{t("Revisions")}</h2>
          <strong>
            {t("In force")}
            {" · Rev " + list.inForce}
          </strong>
        </div>
        <div className="woActions">
          {list.canAmend && (
            <button className="primary" onClick={() => set("Amend")}>
              {t("Amend")}
            </button>
          )}
          {list.canClose &&
            ["Short close", "Cancel order"].map((k) => (
              <button key={k} onClick={() => set(k)}>
                {t(k)}
              </button>
            ))}
        </div>
        {list.amendStop && (
          <p role="status">
            {t("No amendment")} · {t(list.amendStop)}
          </p>
        )}
        {action && (
          <div className="woStack">
            <label>
              {t(action)} · {t("Reason")}
              <textarea value={reason} onChange={(e) => why(e.target.value)} />
            </label>
            <div className="woActions">
              <button onClick={() => set("")}>{t("Back")}</button>
              <button
                disabled={reason.trim().length < 10 || call.busy}
                onClick={() =>
                  call.send(
                    action === "Short close" ? "/short-close" : "/cancel",
                    "POST",
                    { reason },
                    done,
                  )
                }
              >
                {t("Submit for approval")}
              </button>
            </div>
            {call.error}
          </div>
        )}
        {list.rows.map((r) => (
          <div className="woLine woChange" key={r.revision}>
            <div className="woStack">
              <div>
                <strong>{"Rev " + r.revision + " · "}</strong>
                <State r={r} t={t} />
              </div>
              <p>{t(r.reason)}</p>
            </div>
            <div className="woActions">
              <strong>
                {r.revision ? delta(r.difference) : money(r.amountPaise)}
              </strong>
              <button onClick={() => done(r)}>
                {t("Compare")}
                {" · Rev " + r.revision}
              </button>
            </div>
          </div>
        ))}
        {list.hindrance && (list.evidence || !list.hindrances?.rows.length) && (
          <p>
            {list.evidence
              ? t("Hindrance days") + " · " + list.evidence.days
              : t("No hindrance records yet")}
          </p>
        )}
        <HindranceRows register={list.hindrances} t={t} />
      </div>
      {list.pvEnabled && d.pv && <PriceVariation {...ctx} />}
    </section>
  );
}
export function CompareRevision(ctx) {
  const { actor, d, t, go, route, reload } = ctx;
  const [tick, refresh] = useState(0),
    [edit, set] = useState(false),
    [print, open] = useState(false);
  const base = root(d) + "/revisions/" + route.revision;
  const { data: r, error } = useServerData(
    true,
    base + "/compare",
    "",
    undefined,
    String(tick),
  );
  const { data: list } = useServerData(edit, root(d) + "/revisions");
  const call = useSend(root(d), t);
  const changed = () => {
    set(false);
    refresh((v) => v + 1);
    reload();
  };
  const back = () =>
    go(orderPath, "All", d.id, d.projectId, { tab: "revisions" });
  if (!r) return <Shell {...{ t, error, back }} title={t("Compare")} />;
  const title = d.reference + " · Rev " + r.revision;
  const blocked = r.lines.some((l) => l.gate?.blocked);
  return (
    <div className="woPage woCompare">
      <PageHeader
        title={title}
        t={t}
        back={edit ? () => set(false) : back}
        primary={<button onClick={() => open(true)}>{t("Print")}</button>}
      />
      {edit && list ? (
        <AmendSheet
          {...ctx}
          list={list}
          revision={r}
          back={() => set(false)}
          done={changed}
        />
      ) : (
        <>
          <div className="panel padBox woStack">
            <div className="woLine">
              <h2>
                {t("Compare")} · {d.subcontractor}
              </h2>
              <State t={t} r={r} />
            </div>
            <p>{t(r.reason)}</p>
            <dl className="woFacts">
              {[
                [t("Before"), money(r.before.amountPaise)],
                [t("After"), money(r.after.amountPaise)],
                [t("Difference"), delta(r.changePaise)],
                [
                  t("Change"),
                  r.before.amountPaise
                    ? pct((100 * r.changePaise) / r.before.amountPaise)
                    : "—",
                ],
              ].map(([label, v]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
            {r.before.endsOn !== r.after.endsOn && (
              <p>
                {t("End date")} · {fullDate(r.before.endsOn)} →{" "}
                {fullDate(r.after.endsOn)}
              </p>
            )}
            {r.terms.map((k) => (
              <p key={k}>
                {t(termLabels[k])} · {termText(k, r.before.terms[k])} →{" "}
                {termText(k, r.after.terms[k])}
              </p>
            ))}
            {r.pvChanged && (
              <p>
                {t("Price variation")} ·{" "}
                {r.after.pv.components
                  .map((c) => c.name + " " + pct(c.shareBp / 100))
                  .join(", ")}
              </p>
            )}
            {r.canEdit && (
              <div className="woActions">
                {r.kind === "AMEND" && (
                  <button onClick={() => set(true)}>{t("Edit draft")}</button>
                )}
                <button
                  className="primary"
                  disabled={blocked || !r.changed || call.busy}
                  onClick={() => call.send("/submit", "POST", {}, changed)}
                >
                  {t("Submit for approval")}
                </button>
              </div>
            )}
            {call.error}
          </div>
          <div className="woLayout">
            <div className="woStack">
              {r.lines.map((l, i) => (
                <section key={l.id} className="panel padBox woStack">
                  <div className="woLine">
                    <h3>
                      {i + 1}. {l.description}
                    </h3>
                    {l.gate && (
                      <strong className={l.gate.blocked ? "woStop" : "woOK"}>
                        {t(l.gate.result)}
                      </strong>
                    )}
                  </div>
                  <div className="woCompareValues">
                    {[
                      ["Before", l.before],
                      ["After", l],
                      [
                        "Difference",
                        {
                          quantityMilli: l.changeMilli,
                          amountPaise: l.changePaise,
                        },
                      ],
                    ].map(([label, v]) => (
                      <div key={label}>
                        <small>{t(label)}</small>
                        <strong>
                          {v ? quantity(v.quantityMilli, l.unit) : "—"}
                        </strong>
                        <span>{v?.ratePaise ? money(v.ratePaise) : ""}</span>
                        <strong>
                          {v
                            ? label === "Difference"
                              ? delta(v.amountPaise)
                              : money(v.amountPaise)
                            : "—"}
                        </strong>
                      </div>
                    ))}
                  </div>
                  <small>
                    {l.wbsCode} · {l.costCode}{" "}
                    {l.gate &&
                      " · " +
                        t("Budget left") +
                        " " +
                        money(l.gate.leftAfter)}{" "}
                    {l.marginPaise != null &&
                      " · " + t("Margin") + " " + money(l.marginPaise)}
                  </small>
                  {l.extra && (
                    <p>
                      {t("Extra item")} · {l.rateBasis}{" "}
                      {l.lateReason &&
                        t("Approved after the work") + " · " + l.lateReason}
                    </p>
                  )}
                  {l.gate?.blocked &&
                    r.canEdit &&
                    l.gate.canAmend &&
                    !l.gate.waiting && (
                      <button
                        onClick={() =>
                          call.send(
                            "/revisions/" + r.revision + "/budget",
                            "POST",
                            { itemId: l.id },
                            (v) => go("/bud/budget", "All", v.id, d.projectId),
                          )
                        }
                      >
                        {t("Start a revision")}
                      </button>
                    )}
                </section>
              ))}
            </div>
            {r.protocol && (
              <aside className="panel padBox woProtocol">
                <SubProtocol
                  docType={r.docType}
                  docId={r.id}
                  language={actor.language}
                  onChange={changed}
                  summary={title + " · " + delta(r.changePaise)}
                />
              </aside>
            )}
          </div>
        </>
      )}
      {print && (
        <PrintSheet
          path={base + "/print"}
          fileName={d.reference + "-Rev-" + r.revision + ".pdf"}
          language={actor.language}
          close={() => open(false)}
          t={t}
        />
      )}
    </div>
  );
}

export function MeasurementCheck(ctx) {
  const { d, t, go } = ctx;
  const [itemId, choose] = useState(d.items[0]?.id);
  const [periodStart, period] = useState("");
  const [qty, amount] = useState("");
  const [result, set] = useState(null);
  const [edit, open] = useState(false);
  const [busy, lock] = useState(false);
  const { data: list } = useServerData(
    !!result?.itemId && d.money,
    root(d) + "/revisions",
  );
  const line = d.items.find((l) => l.id === itemId);
  async function check() {
    lock(true);
    try {
      await api(root(d) + "/measurement-check", {
        method: "POST",
        body: {
          itemId,
          periodStart,
          quantityMilli: Math.round(Number(qty) * 1000),
        },
      });
      set({ message: t("Within limit") });
    } catch (e) {
      set({ ...e.fields, message: e.message, failed: true });
    } finally {
      lock(false);
    }
  }
  if (!line) return null;
  if (edit && list?.canAmend)
    return (
      <AmendSheet
        {...ctx}
        list={list}
        prefill={result}
        done={(r) => show(go, d, r.revision)}
        back={() => open(false)}
      />
    );
  return (
    <section className="panel padBox woStack woMeasure">
      <fieldset className="woGrid" disabled={busy} onChange={() => set(null)}>
        <label>
          {t("Item")}
          <select value={itemId} onChange={(e) => choose(e.target.value)}>
            {d.items.map((l) => (
              <option value={l.id} key={l.id}>
                {l.description}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("Period start")}
          <input
            type="date"
            value={periodStart}
            onChange={(e) => period(e.target.value)}
          />
        </label>
        <label>
          {t("Quantity")} · {line.unit}
          <input
            type="number"
            min="0.001"
            step="0.001"
            value={qty}
            onChange={(e) => amount(e.target.value)}
          />
        </label>
      </fieldset>
      <div className="woActions">
        <button onClick={check} disabled={busy || !(Number(qty) > 0)}>
          {t("Check")}
        </button>
        {result?.itemId && list?.canAmend && (
          <button className="primary" onClick={() => open(true)}>
            {t("Amend")}
          </button>
        )}
      </div>
      {result && (
        <p role={result.failed ? "alert" : "status"}>{result.message}</p>
      )}
    </section>
  );
}
