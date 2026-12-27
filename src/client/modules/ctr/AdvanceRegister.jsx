import { useRef, useState } from "react";
import { Overlay } from "../../platform/shell/ShellParts";
import {
  CirclePercent,
  Clock3,
  Flag,
  History,
  ListChecks,
  ShieldCheck,
  FileText,
  Landmark,
} from "lucide-react";
import { orderPath } from "../../../shared/workOrders";
import { DeskSection, RecordLink } from "../../platform/workdesk/DeskParts";
import { money, stateText } from "./OrderList";

export function LedgerIcon() {
  return (
    <svg
      className="ledgerBook"
      aria-hidden="true"
      viewBox="0 0 36 36"
      fill="none"
      stroke="currentColor"
    >
      <rect
        x="6"
        y="4.75"
        width="23.5"
        height="27"
        rx="4.25"
        fill="var(--brand-primary)"
        strokeWidth="1.6"
      />
      <path
        d="M10 26.5h19.5v3.7H10a1.85 1.85 0 0 1 0-3.7Z"
        fill="var(--surface)"
        strokeWidth="1.4"
      />
      <path d="M10.3 5v21" strokeWidth="1.4" />
      <path
        d="M15.6 10.2h9M15.6 13.7h9m-8.6-3.5h1.9c5.3 0 5.3 7.2-.2 7.2h-1.8l6 5.2"
        stroke="var(--text-on-primary)"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="2"
      />
      <path d="M22 27.8h4v6l-2-1.5-2 1.5z" fill="currentColor" />
    </svg>
  );
}

function Bridge() {
  return (
    <svg
      className="balanceBridge"
      aria-hidden="true"
      viewBox="0 0 420 135"
      fill="none"
      stroke="currentColor"
    >
      {[128, 294].map((x) => (
        <g key={x} transform={"translate(" + x + " 0)"}>
          <path strokeWidth="3" d="M-6 138L0 14l7 124" />
          {Array.from({ length: 11 }, (_, i) => (
            <path
              key={i}
              d={`M0 ${17 + i * 4}L${-97 + i * 8} 104M0 ${17 + i * 4}L${97 - i * 8} 104`}
            />
          ))}
        </g>
      ))}
      <path
        d="M0 104H420M0 107H420M20 109h390M53 109v26m5-26v26m300-26v26m4-26v26"
        strokeWidth="1.8"
      />
      <path d="M0 129Q120 122 225 129T420 126M0 132Q120 125 225 132T420 129" />
    </svg>
  );
}
function Balance({ order: o, t }) {
  const ratio = o.given > 0 ? o.recovered / o.given : null;
  const percent = ratio === null ? "" : (ratio * 100).toFixed(1) + "%";
  return (
    <>
      <div className="advanceBalance">
        <Bridge />
        <div>
          <span>{t("Advance outstanding")}</span>
          <strong>{money(o.left)}</strong>
        </div>
        {ratio === null ? (
          <b>{t("No advance paid")}</b>
        ) : (
          <div
            className="recoveryRing"
            role="img"
            aria-label={t("Recovered") + " " + percent}
          >
            <svg viewBox="0 0 100 100" aria-hidden="true">
              <circle cx="50" cy="50" r="46" stroke="var(--brand-desk-edge)" />
              <circle
                cx="50"
                cy="50"
                r="46"
                pathLength="1"
                stroke="var(--brand-desk-accent)"
                strokeDasharray={Math.max(0, Math.min(1, ratio)) + " 1"}
                transform="rotate(-90 50 50)"
              />
            </svg>
            <b>{percent}</b>
            <small>{t("Recovered")}</small>
          </div>
        )}
      </div>
      <div className="advanceTotals">
        <div>
          <small>{t("Advance given")}</small>
          <b>{money(o.given)}</b>
        </div>
        <div>
          <small>{t("Recovered")}</small>
          <b>{money(o.recovered)}</b>
        </div>
      </div>
    </>
  );
}
const orderLabel = "Work order";
const covers = (o) => o.guarantees.filter((g) => g.purpose === "ADVANCE");
const bank = (g) => g.bank + " · " + g.number.replace(/^•+\s*/, "");
function Recovery({ o, t, d, dates }) {
  const [wide] = useState(
    () =>
      typeof matchMedia !== "undefined" &&
      matchMedia("(min-width: 700px)").matches,
  );
  const perBill = t("{rate}% per bill", { rate: o.rate / 100 });
  return (
    <DeskSection
      title={t("Recovery trail")}
      icon={History}
      initial={wide}
      summary={perBill}
    >
      <div className="recoverySteps">
        {covers(o).map((g) => (
          <div key={g.id}>
            <ShieldCheck aria-hidden="true" />
            <span>{t("Guarantee cover")}</span>
            <b>
              {bank(g)}
              <small>{dates(g.validTo)}</small>
            </b>
          </div>
        ))}
        <div>
          <CirclePercent aria-hidden="true" />
          <span>{t("Running bill deduction")}</span>
          <b>{perBill}</b>
        </div>
        <div>
          <Flag aria-hidden="true" />
          <span>{t("Full recovery by")}</span>
          <b>{t("{rate}% of work", { rate: d.fullBy / 100 })}</b>
        </div>
      </div>
    </DeskSection>
  );
}
export function AdvanceRegister({ d, t, go, dates, hasPath, renderGuarantee }) {
  const [selection, select] = useState(null);
  const origin = useRef(null);
  const selected = hasPath(orderPath) && d.rows.find((o) => o.id === selection);
  const close = () => {
    select(null);
    const source = origin.current;
    requestAnimationFrame(() => source?.focus({ preventScroll: true }));
  };
  const active = d.rows.filter((o) => o.given > 0);
  const papers = d.rows.flatMap((o) => o.papers.map((b) => ({ o, b })));
  const alerts = d.rows.flatMap((o) =>
    covers(o)
      .filter((g) => o.left > 0 && g.days <= d.warn)
      .map((g) => ({ o, g })),
  );
  const count = papers.length + alerts.length;
  const drafts = papers.filter(({ b }) => b.state === "DRAFT").length;
  const summary = [
    drafts && drafts + " " + t(drafts === 1 ? "Draft" : "Drafts").toLowerCase(),
    papers.length > drafts &&
      papers.length - drafts + " " + t("Records").toLowerCase(),
    alerts.length &&
      alerts.length +
        " " +
        t(alerts.length === 1 ? "Guarantee" : "Guarantees").toLowerCase(),
  ]
    .filter(Boolean)
    .join(" · ");
  const who = (o, status) => (
    <div className="advanceWho">
      <RecordLink
        onOpen={
          hasPath(orderPath)
            ? (event) => {
                origin.current = event.currentTarget;
                select(o.id);
              }
            : null
        }
      >
        {o.party}
      </RecordLink>
      <div className="orderState">
        <strong data-state={status}>{t(status)}</strong>
        <small>{o.reference}</small>
      </div>
    </div>
  );
  if (!count && !active.length) return <p role="status">{t("No records")}</p>;
  return (
    <div
      className={
        "advanceRegister" + (active.length && count ? " hasFollow" : "")
      }
    >
      {selected && (
        <Overlay title={orderLabel} close={close} t={t}>
          <div className="jmsStack">
            <h2>{selected.party}</h2>
            <b>
              {selected.reference} · {t(stateText(selected.state))}
            </b>
            <Balance order={selected} t={t} />
            <button
              type="button"
              onClick={() => go(orderPath, "All", selected.id, d.project)}
            >
              {t("Work order")} · {selected.reference}
            </button>
          </div>
        </Overlay>
      )}
      {active.length > 0 && (
        <div className="advanceOrders">
          {active.map((o) => (
            <article className="advanceCard" key={o.id}>
              {who(
                o,
                o.state === "CLOSED"
                  ? stateText(o.state)
                  : ["APPROVED", "ISSUED"].includes(o.state)
                    ? "Active"
                    : stateText(o.state),
              )}
              <Balance order={o} t={t} />
              {!covers(o).length && o.left > 0 && (
                <strong className="advanceNotice">
                  {t("Waiting for the bank guarantee")}
                </strong>
              )}
              <Recovery {...{ o, t, d, dates }} />
            </article>
          ))}
        </div>
      )}
      {!!count && (
        <aside className="advanceFollow">
          <DeskSection
            title={t("Follow-up")}
            count={count}
            icon={ListChecks}
            summary={summary}
          >
            {papers.map(({ o, b }) => {
              const draft = b.state === "DRAFT",
                waiting = o.state === "SUBMITTED",
                missing = !covers(o).length;
              return (
                <article key={b.id} className="advanceTask">
                  {who(
                    o,
                    b.state === "APPROVED"
                      ? "Approved, to pay"
                      : stateText(b.state),
                  )}
                  {draft && (missing || waiting) && (
                    <div className="advanceReason">
                      <Clock3 size={15} aria-hidden="true" />
                      {t(
                        waiting && missing
                          ? "Awaiting order approval and bank guarantee"
                          : waiting
                            ? "Waiting for work order approval"
                            : "Waiting for the bank guarantee",
                      )}
                    </div>
                  )}
                  <div className="advanceLine">
                    <div>
                      <b>{money(b.amount)}</b>
                      {draft && <small>{t("Excluded from totals")}</small>}
                    </div>
                    <button
                      className="deskAction"
                      type="button"
                      onClick={() =>
                        go("/ctr/advances", "All", b.id, d.project)
                      }
                    >
                      <FileText size={15} aria-hidden="true" />
                      <span>
                        {draft && t("View draft")}
                        <small>{b.reference}</small>
                      </span>
                    </button>
                  </div>
                </article>
              );
            })}
            {alerts.map(({ o, g }) => (
              <article key={g.id} className="advanceTask">
                <div className="advanceLine">
                  <Landmark size={19} aria-hidden="true" />
                  <div className="advanceBank">
                    <b>{bank(g)}</b>
                    <small>
                      {o.party} · {o.reference}
                    </small>
                  </div>
                  <strong className="guaranteeTerm">
                    {g.word.startsWith("Ends in ")
                      ? t("Ends in {n} days", { n: g.days })
                      : t(g.word)}
                  </strong>
                </div>
                <div className="advanceLine">
                  <div>
                    <b>{t("{amount} cover", { amount: money(g.amount) })}</b>
                    <small>
                      {t("Valid until {date}", { date: dates(g.validTo) })}
                    </small>
                  </div>
                  {renderGuarantee(o, g)}
                </div>
              </article>
            ))}
          </DeskSection>
        </aside>
      )}
    </div>
  );
}
