import { DeskTabs } from "../../platform/workdesk/DeskParts";
import { useState } from "react";
import {
  comparisonsPath,
  comparisonType,
  ordersPath,
  orderStates,
  rfqsPath,
} from "../../../shared/procurement";
import { cash } from "../../../shared/rupees";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { DeliveryRecord } from "./DeliveryRecord";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { TreeTable } from "../../platform/workdesk/TreeTable";
import { fullDate } from "../fin/words";
import { PrintSheet } from "../../platform/print/PrintSheet";
import { milli, Shell, tones, useSend } from "./parts";
import { Exceptions } from "./RfqTerms";
import { procText, quantity } from "./words";
import "../fin/finance.css";
import "./proc.css";
const chips = ["DRAFT", "SUBMITTED", "RETURNED", "APPROVED"];
export default function Comparisons(props) {
  const t = procText(props.actor.language);
  return props.route.id ? (
    <Statement key={props.route.id} {...props} t={t} />
  ) : (
    <List {...props} t={t} />
  );
}
function List({ route, go, scope, t }) {
  const title = t("Comparative statements"),
    state = chips.includes(route.q) ? route.q : "";
  const { data, error } = useServerData(
    true,
    "proc/comparisons",
    "",
    { projectId: scope || "all" },
    "",
    true,
  );
  if (!data) return <Shell {...{ title, error, t }} back={() => go("/proc")} />;
  const name = (code) => data.projects.find((p) => p.code === code)?.name,
    show = (q) => go(comparisonsPath, "All", "", scope, q ? { q } : {}),
    rows = data.rows.filter((r) => !state || r.state === state);
  return (
    <div className="finMaster procPage">
      <PageHeader
        t={t}
        title={title}
        parent={t("Procurement")}
        back={() => go("/proc", "All", "", scope)}
      />
      <DeskTabs>
        {data.workEnabled && (
          <button onClick={() => go("/ctr/work-rfqs", "All", "", scope, { q: "comparisons" })}>
            {t("Work")}
          </button>
        )}
        {["", ...chips].map((key) => (
          <button
            key={key}
            aria-pressed={state === key}
            className={state === key ? "active" : ""}
            onClick={() => show(key)}
          >
            {t(key ? orderStates[key] : "All")}{" "}
            {key
              ? data.rows.filter((r) => r.state === key).length
              : data.rows.length}
          </button>
        ))}
      </DeskTabs>
      {rows.length ? (
        <TreeTable
          columns={[
            "CS no.",
            "Project",
            "Lowest vendor",
            "Chosen vendor",
            "Total",
            "Waiting with",
            "Status",
          ].map(t)}
          selected=""
          select={(id) => go(comparisonsPath, "All", id, scope)}
          groups={[
            {
              id: "statements",
              label: "",
              flat: true,
              items: rows.map((r) => ({
                id: r.id,
                title: r.reference + " · " + r.items.join(", "),
                detail: [
                  name(r.project),
                  r.chosen.join(", "),
                  r.notLowest && t("Not lowest"),
                  cash(r.amountPaise),
                ]
                  .filter(Boolean)
                  .join(" · "),
                status: t(r.label),
                tone: tones[r.state],
                cells: [
                  name(r.project),
                  r.lowest.join(", "),
                  <span key="chosen">
                    {r.chosen.join(", ")}{" "}
                    {r.notLowest && (
                      <span className="status Late">{t("Not lowest")}</span>
                    )}
                  </span>,
                  <span key="total" className="procDate">
                    {cash(r.amountPaise)}
                  </span>,
                  r.waitingWith.join(", ") || "—",
                  <span
                    key="status"
                    className={"status " + (tones[r.state] ?? "")}
                  >
                    {t(r.label)}
                  </span>,
                ],
              })),
            },
          ]}
        />
      ) : (
        <p className="panel padBox">{t("No comparative statements here")}</p>
      )}
    </div>
  );
}
function Statement({ actor, route, go, scope, hasPath, t }) {
  const phone = usePhone(),
    [version, refresh] = useState(0),
    [editing, edit] = useState(false),
    [printing, print] = useState(false),
    { busy, send, error: refused } = useSend("proc/comparisons", t),
    ordering = useSend("proc/orders", t);
  const { data, error } = useServerData(
    true,
    "proc/comparisons/" + route.id,
    "",
    undefined,
    String(version),
    true,
  );
  const back = () => go(comparisonsPath, "All", "", scope);
  if (!data)
    return (
      <Shell title={t("Comparative statements")} {...{ back, error, t }} />
    );
  const reload = () => {
    edit(false);
    refresh((n) => n + 1);
  };
  const change = data.canEdit && !editing && (
      <button key="edit" onClick={() => edit(true)}>
        {t("Change the choice")}
      </button>
    ),
    // A statement sent back is sent again from its approval panel.
    submit = data.canEdit && !editing && data.state === "DRAFT" && (
      <button
        key="submit"
        className="primary"
        disabled={busy}
        onClick={() => send("/" + data.id + "/submit", "POST", {}, reload)}
      >
        {t("Submit")}
      </button>
    ),
    makeOrders = data.canOrder && (
      <button
        key="orders"
        className="primary"
        disabled={ordering.busy}
        onClick={() =>
          ordering.send(
            "/from-comparison/" + data.id,
            "POST",
            {},
            ({ orders }) =>
              orders.length > 1
                ? go(ordersPath, "All", "", data.project)
                : go(ordersPath, "All", orders[0].id, data.project),
          )
        }
      >
        {t("Make orders")}
      </button>
    ),
    printButton = (
      <button key="print" onClick={() => print(true)}>
        {t("Print")}
      </button>
    );
  const words = data.lines.map((l) => l.gateWords).filter(Boolean),
    // The words of a line that needs more budget come first.
    told =
      data.lines.find((l) => l.gateResult === "Blocked")?.gateWords ?? words[0];
  return (
    <div className="finMaster procPage">
      <PageHeader
        t={t}
        title={data.reference}
        parent={t("Comparative statements")}
        back={back}
        status={t(data.label)}
        primary={submit || makeOrders}
        secondary={!phone && (change || printButton)}
        phoneAction
      />
      {refused}
      {ordering.error}
      {printing && (
        <PrintSheet
          path={"proc/comparisons/" + data.id + "/pdf"}
          fileName={data.reference + ".pdf"}
          language={actor.language}
          close={() => print(false)}
          t={t}
        />
      )}
      <dl className="panel padBox finDimensions">
        <div>
          <dt>{t("Total without GST")}</dt>
          <dd>
            <b>{cash(data.amountPaise)}</b>
          </dd>
        </div>
        <div>
          <dt>{t("Request")}</dt>
          <dd>
            {hasPath(rfqsPath) ? (
              <button
                type="button"
                className="finLink"
                onClick={() => go(rfqsPath, "All", data.rfq.id, data.project)}
              >
                {data.rfq.reference}
              </button>
            ) : (
              data.rfq.reference
            )}
          </dd>
        </div>
        {data.orders.length > 0 && (
          <div>
            <dt>{t("Orders")}</dt>
            <dd className="procPapers">
              {data.orders.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  className="finLink"
                  onClick={() => go(ordersPath, "All", o.id, data.project)}
                >
                  {o.reference}
                </button>
              ))}
            </dd>
          </div>
        )}
        {data.rfq.reason && (
          <div>
            <dt>{t("Why fewer than three vendors")}</dt>
            <dd>{data.rfq.reason}</dd>
          </div>
        )}
      </dl>
      {editing ? (
        <Choice
          {...{ data, phone, t }}
          close={() => edit(false)}
          done={reload}
        />
      ) : (
        data.lines.map((l) => (
          <section className="panel procQuotes" key={l.id}>
            <h2>
              {l.item} · {quantity(l.quantityMilli, l.unit)}
            </h2>
            <Rates l={l} t={t} />
            {!l.offers.length ? (
              <p className="padBox">{t("No quotations yet")}</p>
            ) : phone ? (
              <Cards l={l} t={t} />
            ) : (
              <Grid l={l} t={t} />
            )}
            {l.gateWords && (
              <p
                className="procGate"
                data-tone={l.gateResult === "Blocked" ? "Late" : "Done"}
              >
                <b>{t(l.gateWords)}</b>
              </p>
            )}
          </section>
        ))
      )}
      {!editing && data.termsAsked && (
        <Exceptions rows={data.exceptions} t={t} />
      )}
      {!editing && (phone || change) && <div>{printButton}</div>}
      {data.sent && !editing && (
        <section className="panel padBox">
          <ApprovalProtocol
            docType={comparisonType}
            docId={data.id}
            language={actor.language}
            onChange={reload}
            summary={
              <>
                <b>{cash(data.amountPaise)}</b>
                {told && <> · {t(told)}</>}
              </>
            }
          />
        </section>
      )}
      {phone && (change || submit || makeOrders) && (
        <PhoneActionBar t={t}>
          {change}
          {submit || makeOrders}
        </PhoneActionBar>
      )}
    </div>
  );
}
const against = (paise) =>
  paise < 0
    ? "Below budget rate"
    : paise > 0
      ? "Above budget rate"
      : "At the budget rate";
function Rates({ l, t }) {
  return (
    <dl className="finDimensions padBox">
      {[
        [
          "Budget rate",
          l.budgetRatePaise === null
            ? "—"
            : cash(l.budgetRatePaise) + " / " + l.unit,
        ],
        [
          "Last purchase rate",
          l.lastRatePaise === null ? "—" : cash(l.lastRatePaise),
        ],
        l.differencePaise !== null && [
          against(l.differencePaise),
          cash(Math.abs(l.differencePaise)),
        ],
      ]
        .filter(Boolean)
        .map(([label, value]) => (
          <div key={label}>
            <dt>{t(label)}</dt>
            <dd>{value}</dd>
          </div>
        ))}
    </dl>
  );
}
const gst = (o) =>
  o.gstCode
    ? o.gstCode.replace("GST", "") +
      "%" +
      (o.gstRate === null
        ? ""
        : " · " + cash(Math.round((o.landedPaise * o.gstRate) / 100)))
    : "—";
const Chosen = ({ o, l, t }) =>
  o.chosenMilli > 0 && (
    <span className="status Done">
      {t("Chosen")}
      {o.chosenMilli < l.quantityMilli &&
        " · " + quantity(o.chosenMilli, l.unit)}
    </span>
  );
const Reason = ({ o, t }) =>
  o.reason && (
    <small>
      {t("Reason")}: {o.reason}
    </small>
  );
function Grid({ l, t }) {
  const cost = (paise) => (paise ? cash(paise) : "—");
  /** @type {[string, (o: any) => any][]} */
  const rows = [
    ["Rate", (o) => cash(o.ratePaise)],
    ["Freight", (o) => (o.freightPaise ? cash(o.freightPaise) : t("Included"))],
    ["Other charges", (o) => cost(o.otherPaise)],
    ["Landed rate", (o) => <b>{cash(o.landedPaise)}</b>],
    [
      "Against the budget",
      (o) =>
        o.overBudgetPaise === null ? (
          "—"
        ) : (
          <>
            {cash(Math.abs(o.overBudgetPaise))}
            <small>{t(against(o.overBudgetPaise))}</small>
          </>
        ),
    ],
    ["GST", gst],
    [
      "Payment term",
      (o) => (
        <>
          {o.creditDays} {t("days")}
          {o.shorterCredit && <small>{t("Shorter credit")}</small>}
        </>
      ),
    ],
    ["Delivery days", (o) => o.deliveryDays],
    ["Valid to", (o) => (o.validTo ? fullDate(o.validTo) : "—")],
    [
      "Rank",
      (o) => (
        <>
          {t("L")}{o.rank}
          {o.rank === 1 && " · " + t("Lowest")}
        </>
      ),
    ],
  ];
  return (
    <div className="finRates procLines procGrid">
      <table>
        <thead>
          <tr>
            <th aria-label={t("Terms")} />
            {l.offers.map((o) => (
              <th
                key={o.quoteLineId}
                scope="col"
                data-chosen={o.chosenMilli > 0 || undefined}
              >
                {o.vendor} <Chosen {...{ o, l, t }} />
                <DeliveryRecord vendorId={o.vendorId} t={t} />
                <Reason {...{ o, t }} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, value]) => (
            <tr key={label}>
              <th scope="row">{t(label)}</th>
              {l.offers.map((o) => (
                <td
                  key={o.quoteLineId}
                  data-chosen={o.chosenMilli > 0 || undefined}
                >
                  {value(o)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
function Cards({ l, t }) {
  return (
    <ul className="procCards">
      {l.offers.map((o) => (
        <li key={o.quoteLineId}>
          <div>
            <b>
              {t("L")}{o.rank} · {o.vendor}
            </b>
            <Chosen {...{ o, l, t }} />
          </div>
          <DeliveryRecord vendorId={o.vendorId} t={t} />
          <span>
            {t("Landed rate")} <b>{cash(o.landedPaise)}</b> / {l.unit}
          </span>
          <small>
            {t("Rate")} {cash(o.ratePaise)} · {t("Freight")}{" "}
            {o.freightPaise ? cash(o.freightPaise) : t("Included")}
            {o.otherPaise > 0 &&
              " · " + t("Other charges") + " " + cash(o.otherPaise)}
          </small>
          <small>
            {t("Payment term")} {o.creditDays} {t("days")}
            {o.shorterCredit && " · " + t("Shorter credit")} · {t("Delivery")}{" "}
            {o.deliveryDays} {t("days")} · {t("GST")} {gst(o)}
          </small>
          <Reason {...{ o, t }} />
        </li>
      ))}
    </ul>
  );
}
// One vendor takes the line, or several share it with a quantity each.
function Choice({ data, phone, close, done, t }) {
  const { busy, send, error } = useSend("proc/comparisons", t);
  const lines = data.lines.filter((l) => l.offers.length);
  const [picks, change] = useState(() =>
    Object.fromEntries(
      lines.map((l) => {
        const own = l.offers.filter((o) => o.chosenMilli);
        return [
          l.id,
          {
            split: own.length > 1,
            vendor: (own[0] ?? l.offers[0]).quoteLineId,
            share: Object.fromEntries(
              own.map((o) => [o.quoteLineId, String(o.chosenMilli / 1000)]),
            ),
            reason: Object.fromEntries(
              own.map((o) => [o.quoteLineId, o.reason ?? ""]),
            ),
          },
        ];
      }),
    ),
  );
  const set = (id, next) =>
      change((all) => ({ ...all, [id]: { ...all[id], ...next } })),
    taken = (l) => {
      const p = picks[l.id];
      return l.offers
        .map((o) => ({
          o,
          quantityMilli: p.split
            ? milli(p.share[o.quoteLineId] || 0)
            : o.quoteLineId === p.vendor
              ? l.quantityMilli
              : 0,
        }))
        .filter((x) => x.quantityMilli > 0);
    };
  function save(e) {
    e.preventDefault();
    send(
      "/" + data.id,
      "PATCH",
      {
        version: data.version,
        lines: lines.flatMap((l) =>
          taken(l).map(({ o, quantityMilli }) => ({
            lineId: l.id,
            quoteLineId: o.quoteLineId,
            quantityMilli,
            reason: o.rank > 1 ? picks[l.id].reason[o.quoteLineId] : undefined,
          })),
        ),
      },
      done,
    );
  }
  const buttons = [
    <button key="close" type="button" onClick={close}>
      {t("Cancel")}
    </button>,
    <button key="save" className="primary" form="choice" disabled={busy}>
      {t("Save")}
    </button>,
  ];
  return (
    <form id="choice" className="procForm" onSubmit={save}>
      {lines.map((l) => {
        const p = picks[l.id];
        return (
          <div key={l.id} className="panel padBox fields finForm">
            <b className="wide">
              {l.item} · {quantity(l.quantityMilli, l.unit)}
            </b>
            {!p.split && (
              <label className="wide">
                {t("Vendor")}
                <select
                  value={p.vendor}
                  onChange={(e) => set(l.id, { vendor: e.target.value })}
                >
                  {l.offers.map((o) => (
                    <option key={o.quoteLineId} value={o.quoteLineId}>
                      {t("L")}{o.rank} · {o.vendor} · {cash(o.landedPaise)}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {p.split &&
              l.offers.map((o) => (
                <label key={o.quoteLineId}>
                  {t("L")}{o.rank} · {o.vendor} ({l.unit})
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.001"
                    value={p.share[o.quoteLineId] ?? ""}
                    onChange={(e) =>
                      set(l.id, {
                        share: { ...p.share, [o.quoteLineId]: e.target.value },
                      })
                    }
                  />
                </label>
              ))}
            {taken(l)
              .filter(({ o }) => o.rank > 1)
              .map(({ o }) => (
                <label key={"reason" + o.quoteLineId} className="wide">
                  {t("Why not the lowest")} · {o.vendor}
                  <input
                    required
                    minLength={10}
                    maxLength={500}
                    value={p.reason[o.quoteLineId] ?? ""}
                    onChange={(e) =>
                      set(l.id, {
                        reason: {
                          ...p.reason,
                          [o.quoteLineId]: e.target.value,
                        },
                      })
                    }
                  />
                </label>
              ))}
            {l.offers.length > 1 && (
              <div className="wide">
                <button
                  type="button"
                  onClick={() => set(l.id, { split: !p.split })}
                >
                  {t(p.split ? "One vendor for the line" : "Split the line")}
                </button>
              </div>
            )}
          </div>
        );
      })}
      {error}
      {phone ? (
        <PhoneActionBar t={t}>{buttons}</PhoneActionBar>
      ) : (
        <div className="finButtons">{buttons}</div>
      )}
    </form>
  );
}
