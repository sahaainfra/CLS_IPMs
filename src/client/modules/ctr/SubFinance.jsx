import { useState } from "react";
import { say } from "../../../shared/words/say";
import { day } from "../../../shared/words/format";
import { api } from "../../platform/api/client";
import { useServerData } from "../../platform/shell/useNavigation";
import { PageHeader } from "../../platform/workdesk/PageHeader";
import { money, stateText, pct } from "./OrderList";
import { Amount, amount, Document, NewPaper, typeName } from "./FinanceForms";
import "./measurements.css";
import "./subBills.css";
import "./subFinance.css";
const actions = {
  CHECK: "Check guarantee",
  EXTEND: "Ask to extend",
  REDUCE: "Reduction accepted",
  INVOKE: "Invoke the guarantee",
  ACCEPT: "Approve",
  DECLINE: "Decline",
};
const titles = {
  advances: "Advances",
  retention: "Retention",
  "sub-guarantees": "Guarantees received",
  "defect-liability": "Defect liability",
};
const expiry = (g, t) =>
  g.word.startsWith("Ends in ")
    ? t("Ends in {n} days").replace("{n}", g.days)
    : t(g.word);
function Guarantee({ g, o, d, t, dates, post, busy }) {
  const update = (action, extra = {}) =>
    post("ctr/sub-guarantees/" + g.id + "/actions", {
      version: g.version,
      action,
      ...extra,
    });
  const decision = g.decision;
  return (
    <div className="jmsStack raLine">
      <div className="jmsSplit">
        <b>
          {o.reference} · {o.party}
        </b>
        <strong className="status">{expiry(g, t)}</strong>
      </div>
      <div className="jmsSplit">
        {g.bank} · {g.number}
        <b>{money(g.amount)}</b>
      </div>
      <div className="jmsSplit">
        {t(typeName(g.purpose))}
        <span>
          {t("Valid to")} · {dates(g.validTo)}
        </span>
      </div>
      {g.purpose === "ADVANCE" && (
        <div className="jmsSplit">
          {t("Advance left")}
          <strong>{money(o.left)}</strong>
        </div>
      )}
      {decision && <strong>{t(decision)}</strong>}
      <div className="jmsActions">
        {!g.checked && d.finance && g.days >= 0 && (
          <button disabled={busy} onClick={() => update("CHECK")}>
            {t("Check guarantee")}
          </button>
        )}
        {(d.create || d.finance) &&
          !decision?.startsWith("Invoke") &&
          decision !== "Extension requested" && (
            <button disabled={busy} onClick={() => update("EXTEND")}>
              {t("Ask to extend")}
            </button>
          )}
        {g.purpose === "ADVANCE" &&
          !!g.checked &&
          d.finance &&
          g.days >= 0 &&
          o.left > 0 &&
          o.left < g.amount && (
            <button
              disabled={busy}
              onClick={() => update("REDUCE", { amountPaise: o.left })}
            >
              {t("Accept reduced")}
            </button>
          )}
        {g.purpose === "ADVANCE" &&
          g.days < 0 &&
          o.left > 0 &&
          (d.create || d.finance) &&
          !decision?.startsWith("Invoke") && (
            <button disabled={busy} onClick={() => update("INVOKE")}>
              {t("Invoke the guarantee")}
            </button>
          )}
      </div>
      {((d.finance && decision === "Invoke the guarantee") ||
        (d.director && decision === "Invoke pending director")) && (
        <form
          className="jmsStack"
          onSubmit={(e) => {
            e.preventDefault();
            const button = e.nativeEvent.submitter;
            if (!(button instanceof HTMLButtonElement)) return;
            update(button.value, {
              reason: new FormData(e.currentTarget).get("reason"),
            });
          }}
        >
          <label>
            {t("Reason")}
            <input name="reason" required />
          </label>
          <div className="jmsActions">
            <button value="ACCEPT" disabled={busy}>
              {t("Approve")}
            </button>
            <button value="DECLINE" disabled={busy}>
              {t("Decline")}
            </button>
          </div>
        </form>
      )}
      {g.history.length > 0 && (
        <details>
          <summary>{t("History")}</summary>
          {g.history.map((x, i) => (
            <div key={i}>
              {dates(x.day)} · {x.by} · {t(actions[x.action] || x.action)}{" "}
              {x.reason}
            </div>
          ))}
        </details>
      )}
    </div>
  );
}
function Receive({ d, t, post, busy }) {
  return (
    <details className="panel padBox">
      <summary>{t("Record guarantee")}</summary>
      <form
        className="jmsFields"
        onSubmit={(e) => {
          e.preventDefault();
          const v = new FormData(e.currentTarget);
          post("ctr/sub-guarantees", {
            ...Object.fromEntries(v.entries()),
            amountPaise: amount(v),
            direction: "RECEIVED",
            projectId: d.project,
          });
        }}
      >
        <label>
          {t("Work order")}
          <select name="workOrderId">
            {d.rows.map((x) => (
              <option key={x.id} value={x.id}>
                {x.reference} · {x.party}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("Purpose")}
          <select name="purpose">
            {["ADVANCE", "RETENTION", "SECURITY"].map((k) => (
              <option key={k} value={k}>
                {t(typeName(k))}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("Bank")}
          <input name="bank" required />
        </label>
        <label>
          {t("Last four characters")}
          <input name="number" minLength={4} maxLength={4} required />
        </label>
        <Amount t={t} value={0} />
        <label>
          {t("Valid to")}
          <input name="validTo" type="date" required />
        </label>
        <button disabled={busy}>{t("Save")}</button>
      </form>
    </details>
  );
}
function Defects({ o, d, t, dates, post, busy }) {
  const command = (e, x = null) => {
    e.preventDefault();
    const v = new FormData(e.currentTarget);
    post("ctr/defect-liability", {
      workOrderId: o.id,
      ...Object.fromEntries(v.entries()),
      shareBp: Math.round(Number(v.get("share")) * 100),
      partId: x?.partId,
      version: x?.version,
    });
  };
  return (
    <div className="raLine jmsStack">
      <h2>
        {o.reference} · {o.party}
      </h2>
      {o.parts
        .filter((x) => x.kind === "RETENTION")
        .map((x, i) => (
          <div key={i} className="jmsStack">
            <div className="jmsSplit">
              <b>
                {t(x.part)} · {x.months} {t("Months")}
              </b>
              <strong>
                {x.days == null
                  ? t("Not started")
                  : x.days < 0
                    ? t("Ended")
                    : t("{n} days left").replace("{n}", x.days)}
              </strong>
            </div>
            <div className="jmsSplit">
              {t(x.basis)} · {dates(x.start)}
              <b>
                {t("Ends")} · {dates(x.end)}
              </b>
            </div>
            <div className="jmsSplit">
              {t("Retention held")} · {money(x.balance)}
              <span>
                {o.guarantees
                  .filter((y) => y.purpose === "RETENTION")
                  .map((y) => y.number + " · " + dates(y.validTo))
                  .join(", ") || t("No guarantee")}
              </span>
            </div>
            {x.extensions.map((e, n) => (
              <small key={n}>
                {dates(e.to)} · {e.reason} · {e.by}
              </small>
            ))}
            {(d.pm || d.director) &&
              x.end &&
              x.partId &&
              o.extensionMonths > 0 && (
                <details>
                  <summary>{t("Extend period")}</summary>
                  <form className="jmsFields" onSubmit={(e) => command(e, x)}>
                    <label>
                      {t("Ends")}
                      <input type="date" name="end" required />
                    </label>
                    <label>
                      {t("Reason")}
                      <input name="reason" required />
                    </label>
                    <button disabled={busy}>{t("Save")}</button>
                  </form>
                </details>
              )}
          </div>
        ))}
      {(d.pm || d.director) &&
        o.state !== "SUBMITTED" &&
        o.parts.some((x) => !x.partId) && (
          <details>
            <summary>{t("Record handover")}</summary>
            <form className="jmsFields" onSubmit={(e) => command(e)}>
              <label>
                {t("Part")}
                <input name="part" required />
              </label>
              <label>
                {t("Share")} (%)
                <input
                  type="number"
                  name="share"
                  min=".01"
                  max="100"
                  step=".01"
                  defaultValue="100"
                  required
                />
              </label>
              <label>
                {t(o.defectsFrom)}
                <input
                  type="date"
                  name={
                    o.defectsFrom === "Client taking over"
                      ? "takenOver"
                      : "certificate"
                  }
                  max={d.day}
                  required
                />
              </label>
              <button disabled={busy}>{t("Save")}</button>
            </form>
          </details>
        )}
    </div>
  );
}
function Register({ d, t, go, dates, page, post, busy, open, filter }) {
  const advance = page === "advances",
    ret = page === "retention";
  const visible = (x) =>
    !filter ||
    (x.balance > 0 &&
      x.due &&
      (filter === "Due now"
        ? x.due <= d.day
        : x.due > d.day && x.due <= d.soon));
  const rows = d.rows.filter((o) =>
    ret
      ? o.parts.some(visible)
      : advance
        ? o.given || o.papers.length
        : page === "sub-guarantees"
          ? o.guarantees.length
          : o.state !== "SUBMITTED",
  );
  const context = { d, t, dates, post, busy };
  const alerts = advance
    ? d.rows.flatMap((o) =>
        o.guarantees
          .filter(
            (g) => g.days <= d.warn && o.left > 0 && g.purpose === "ADVANCE",
          )
          .map((g) => ({ g, o })),
      )
    : [];
  return (
    <div className={alerts.length ? "financeGrid" : "jmsStack"}>
      <section className="panel padBox jmsStack">
        {ret && (
          <div className="jmsSplit">
            <b>
              {t("Retention held")} · {money(d.summary.held)}
            </b>
            {t("Released")} · {money(d.summary.released)}
            <strong>
              {t("Balance")} · {money(d.summary.balance)}
            </strong>
          </div>
        )}
        {!rows.length && <span>{t("No records")}</span>}
        {rows.map((o) => {
          const papers = o.papers.map((b) => (
            <button
              className="workRow"
              key={b.id}
              onClick={() => go("/ctr/" + page, "All", b.id, d.project)}
            >
              {b.reference} · {money(b.amount)} ·{" "}
              {t(
                b.state === "APPROVED"
                  ? "Approved, to pay"
                  : stateText(b.state),
              )}
            </button>
          ));
          if (page === "sub-guarantees")
            return (
              <div key={o.id} className="jmsStack">
                {o.guarantees.map((g) => (
                  <Guarantee key={g.id} {...context} g={g} o={o} />
                ))}
              </div>
            );
          if (page === "defect-liability")
            return <Defects key={o.id} {...context} o={o} />;
          return (
            <div key={o.id} className="raLine jmsStack">
              <div className="jmsSplit">
                <h2>
                  {o.reference} · {o.party}
                </h2>
                {advance && (
                  <strong>
                    {t("Advance left")} · {money(o.left)}
                  </strong>
                )}
              </div>
              {advance ? (
                <>
                  <div className="jmsSplit">
                    {t("Advance given")} · {money(o.given)}
                    <b>
                      {t("Recovered")} · {money(o.recovered)}
                    </b>
                  </div>
                  {o.given > 0 && (
                    <progress
                      aria-label={t("Recovered")}
                      max={o.given}
                      value={o.recovered}
                    />
                  )}
                  {o.guarantees
                    .filter((g) => g.purpose === "ADVANCE")
                    .map((g) => (
                      <div className="jmsSplit" key={g.id}>
                        {g.number} · {dates(g.validTo)}
                        <b>{expiry(g, t)}</b>
                      </div>
                    ))}
                  {!o.guarantees.some((x) => x.purpose === "ADVANCE") && (
                    <b>{t("Waiting for the bank guarantee")}</b>
                  )}
                  <small>
                    {t("Recovery per bill")} · {pct(o.rate / 100)} ·{" "}
                    {t("Recover advance in full by")} {pct(d.fullBy / 100)}
                  </small>
                </>
              ) : (
                o.parts.filter(visible).map((x, i) => (
                  <div key={i} className="jmsStack">
                    <div className="jmsSplit">
                      {t(typeName(x.kind))} · {t(x.part)}
                      <strong>
                        {t("Balance")} · {money(x.balance)}
                      </strong>
                    </div>
                    <div className="jmsSplit">
                      {t("Held")} · {money(x.held)}
                      <span>
                        {t("Released")} · {money(x.released)}
                      </span>
                    </div>
                    <small>{t(x.rule)}</small>
                    <div className="jmsSplit">
                      {t("Next due")} · {dates(x.due)}
                      <b>{x.due ? money(x.next) : "—"}</b>
                      {d.create && x.available > 0 && x.due && (
                        <button onClick={() => open({ order: o, part: x })}>
                          {t("New release")}
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
              <div className="jmsActions">{papers}</div>
            </div>
          );
        })}
      </section>
      {!!alerts.length && (
        <aside className="panel padBox jmsStack">
          <h2>{t("Guarantee ending")}</h2>
          {alerts.map(({ o, g }) => (
            <Guarantee key={g.id} {...context} o={o} g={g} />
          ))}
        </aside>
      )}
    </div>
  );
}
export default function SubFinance({ actor, route, scope, go, hasPath }) {
  const [version, refresh] = useState(0),
    [offset, move] = useState(0),
    [filter, pick] = useState(""),
    [form, open] = useState(null),
    [busy, lock] = useState(false),
    [error, fail] = useState("");
  const page = route.path.split("/").at(-1),
    advance = page === "advances",
    id = route.id,
    doc = id && (advance || page === "retention"),
    t = (k) => say(actor.language, k),
    dates = (x) => (x ? day(x.slice(0, 10), actor.language) : "—");
  const { data: d, error: loadError } = useServerData(
    true,
    doc
      ? "ctr/" + (advance ? "advances" : "retention-releases") + "/" + id
      : "ctr/" + page,
    doc ? "" : scope || "all",
    doc ? undefined : { offset },
    String(version),
  );
  const project = d?.project || d?.projectId || scope;
  async function post(url, body, created = false) {
    if (busy) return;
    lock(true);
    fail("");
    try {
      const answer = await api(url, { method: "POST", body });
      open(null);
      refresh((v) => v + 1);
      if (created) go(route.path, "All", answer.id, project);
    } catch (e) {
      fail(e.message);
    } finally {
      lock(false);
    }
  }
  const context = { t, dates, post, busy, d };
  function reset() {
    open(null);
    pick("");
    move(0);
    fail("");
  }
  return (
    <div className="jmsPage jmsStack raPage financePage" key={page}>
      <PageHeader
        title={doc && d ? d.reference : t(titles[page])}
        t={t}
        back={() => {
          reset();
          go(doc ? route.path : "/ctr/sub", "All", "", project);
        }}
      />
      {!d ? (
        <p role="status">{t(loadError?.message || "Loading…")}</p>
      ) : doc ? (
        <Document {...context} b={d} advance={advance} error={error} />
      ) : (
        <>
          <div className="jmsActions">
            {Object.entries(titles)
              .filter(([k]) => hasPath("/ctr/" + k))
              .map(([k, name]) => (
                <button
                  key={k}
                  aria-pressed={k === page}
                  onClick={() => {
                    reset();
                    go("/ctr/" + k, "All", "", project);
                  }}
                >
                  {t(name)}
                </button>
              ))}
          </div>
          <div className="jmsActions">
            {(!scope || scope === "all") && (
              <select
                aria-label={t("Project")}
                value={d.project}
                onChange={(e) => {
                  reset();
                  go(route.path, "All", "", e.target.value);
                }}
              >
                {d.projects.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.name}
                  </option>
                ))}
              </select>
            )}
            {advance &&
              d.create &&
              !form &&
              d.rows.some((o) => o.state !== "CLOSED") && (
                <button
                  className="primary"
                  onClick={() =>
                    open({ order: d.rows.find((o) => o.state !== "CLOSED") })
                  }
                >
                  {t("New advance")}
                </button>
              )}
            {page === "retention" &&
              ["", "Due in 30 days", "Due now"].map((k) => (
                <button
                  key={k}
                  aria-pressed={filter === k}
                  onClick={() => pick(k)}
                >
                  {t(k || "All")}
                </button>
              ))}
          </div>
          {page === "sub-guarantees" && (d.finance || d.create) && (
            <Receive {...context} />
          )}
          {form && d.rows.some((o) => o.id === form.order.id) && (
            <NewPaper
              {...context}
              advance={advance}
              form={form}
              close={() => open(null)}
            />
          )}
          {error && <strong role="alert">{t(error)}</strong>}
          <Register
            {...context}
            page={page}
            filter={filter}
            open={open}
            go={go}
          />
          {offset || d.total > d.limit ? (
            <div className="jmsActions">
              <button disabled={!offset} onClick={() => move(offset - d.limit)}>
                {t("Previous")}
              </button>
              <button
                disabled={offset + d.limit >= d.total}
                onClick={() => move(offset + d.limit)}
              >
                {t("Next")}
              </button>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
