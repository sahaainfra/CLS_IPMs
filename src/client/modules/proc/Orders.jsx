import { useState } from "react";
import {
  comparisonsPath,
  indentsPath,
  ordersPath,
  orderTypes,
  priceBases,
} from "../../../shared/procurement";
import { cash } from "../../../shared/rupees";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { TreeTable } from "../../platform/workdesk/TreeTable";
import { PrintSheet } from "../../platform/print/PrintSheet";
import { fullDate } from "../fin/words";
import { OrderForm } from "./OrderForm";
import { ReviseBudget, Shell, tones, useSend } from "./parts";
import { procText, quantity } from "./words";
import "../fin/finance.css";
import "./proc.css";
export default function Orders(props) {
  const t = procText(props.actor.language),
    { route } = props;
  if (route.id === "new") return <NewOrder {...props} t={t} />;
  if (route.id) return <Order key={route.id} {...props} t={t} />;
  return <List {...props} t={t} />;
}
const listed = { ...orderTypes, OPENING: "Before the ERP" };
const tabs = {
  ...listed,
  WORK: "Work orders",
};
// The first words of the budget's answer: the state without its figures.
const gateWord = (words) => words?.split(" · ")[0];
const gateTone = (result) =>
  ({ Blocked: "Late", Warning: "Waiting", Allowed: "Done" })[result] ?? "";
function List({ route, go, scope, t }) {
  const phone = usePhone(),
    title = t("Orders"),
    tab = Object.hasOwn(tabs, route.q) ? route.q : "PO";
  const { data, error } = useServerData(
    true,
    "proc/orders",
    "",
    { projectId: scope || "all" },
    "",
    true,
  );
  if (!data) return <Shell {...{ title, error, t }} back={() => go("/proc")} />;
  const name = (code) => data.projects.find((p) => p.code === code)?.name,
    rows = data.rows.filter((r) => r.type === tab),
    start = data.canCreate && tab === "PO" && (
      <button
        className="primary"
        onClick={() => go(ordersPath, "All", "new", scope)}
      >
        {t("New order")}
      </button>
    );
  return (
    <div className="finMaster procPage">
      <PageHeader
        t={t}
        title={title}
        parent={t("Procurement")}
        back={() => go("/proc", "All", "", scope)}
        primary={start}
        phoneAction
      />
      <div className="chips">
        {Object.entries(tabs).map(([key, label]) => (
          <button
            key={key}
            aria-pressed={tab === key}
            className={tab === key ? "active" : ""}
            onClick={() => go(ordersPath, "All", "", scope, { q: key })}
          >
            {t(label)}{" "}
            {Object.hasOwn(listed, key) &&
              data.rows.filter((r) => r.type === key).length}
          </button>
        ))}
      </div>
      {tab === "WORK" ? (
        <p className="panel padBox">{t("Comes with Subcontracts, Step 17")}</p>
      ) : rows.length ? (
        <TreeTable
          columns={[
            "Order no.",
            "Project",
            "Vendor",
            "Taxable value",
            "GST",
            "Total",
            "Budget",
            "Waiting with",
            "Next delivery",
            "Status",
          ].map(t)}
          selected=""
          select={(id) => go(ordersPath, "All", id, scope)}
          groups={[
            {
              id: "orders",
              label: "",
              flat: true,
              items: rows.map((r) => ({
                id: r.id,
                title: phone ? r.reference + " · " + r.vendor : r.reference,
                detail: [
                  name(r.project),
                  cash(r.totalPaise),
                  r.gateResult === "Blocked" && t(gateWord(r.gateWords)),
                  r.nextDelivery &&
                    t("Next delivery") + " " + fullDate(r.nextDelivery),
                ]
                  .filter(Boolean)
                  .join(" · "),
                status: t(r.label),
                tone: tones[r.state],
                cells: [
                  <span key="project" className="procDate">
                    {r.project}
                  </span>,
                  <span key="vendor">
                    {r.vendor}
                    <small>{r.items.join(", ")}</small>
                  </span>,
                  ...[r.amountPaise, r.gstPaise, r.totalPaise].map((v, i) => (
                    <span key={i} className="procDate">
                      {cash(v)}
                    </span>
                  )),
                  r.gateWords ? (
                    <span
                      key="gate"
                      className={"status " + gateTone(r.gateResult)}
                    >
                      {t(gateWord(r.gateWords))}
                    </span>
                  ) : (
                    "—"
                  ),
                  r.waitingWith.join(", ") || "—",
                  <span key="next" className="procDate">
                    {r.nextDelivery ? fullDate(r.nextDelivery) : "—"}
                  </span>,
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
        <p className="panel padBox">{t("No orders here")}</p>
      )}
      {phone && start && <PhoneActionBar t={t}>{start}</PhoneActionBar>}
    </div>
  );
}
function NewOrder({ go, scope, t }) {
  const [project, choose] = useState(scope || "all"),
    { busy, send, error: refused } = useSend("proc/orders", t);
  const { data, error } = useServerData(true, "proc/orders/start", "", {
    projectId: project,
  });
  const back = () => go(ordersPath, "All", "", scope),
    title = t("New order without a statement");
  if (!data) return <Shell {...{ title, back, error, t }} />;
  return (
    <div className="finMaster procPage">
      <PageHeader t={t} title={title} parent={t("Orders")} back={back} />
      <OrderForm
        key={data.project}
        {...{ data, busy, refused, choose, t }}
        close={back}
        save={(body) =>
          send("", "POST", { projectId: data.project, ...body }, (o) =>
            go(ordersPath, "All", o.id, scope),
          )
        }
      />
    </div>
  );
}
const Dimensions = ({ rows, t, className = "panel padBox" }) => (
  <dl className={className + " finDimensions"}>
    {rows
      .filter(([, value]) => value)
      .map(([label, value]) => (
        <div key={label}>
          <dt>{t(label)}</dt>
          <dd>{value}</dd>
        </div>
      ))}
  </dl>
);
function Order({ actor, route, go, scope, hasPath, t }) {
  const phone = usePhone(),
    [version, refresh] = useState(0),
    [editing, edit] = useState(false),
    [printing, print] = useState(false),
    { busy, send, error: refused } = useSend("proc/orders", t);
  const { data, error } = useServerData(
    true,
    "proc/orders/" + route.id,
    "",
    undefined,
    String(version),
    true,
  );
  const back = () => go(ordersPath, "All", "", scope);
  if (!data) return <Shell title={t("Orders")} {...{ back, error, t }} />;
  const reload = () => {
      edit(false);
      refresh((n) => n + 1);
    },
    act = (key, label, disabled = false) => (
      <button
        key={key}
        className="primary"
        disabled={busy || disabled}
        onClick={() => send("/" + data.id + "/" + key, "POST", {}, reload)}
      >
        {t(label)}
      </button>
    );
  if (editing)
    return (
      <div className="finMaster procPage">
        <PageHeader
          t={t}
          title={data.reference}
          parent={t("Orders")}
          back={() => edit(false)}
          status={t(data.label)}
        />
        <OrderForm
          {...{ busy, refused, t }}
          order={data}
          data={data}
          close={() => edit(false)}
          save={(body) =>
            send(
              "/" + data.id,
              "PATCH",
              { version: data.version, ...body },
              reload,
            )
          }
        />
      </div>
    );
  const primary =
      (data.canEdit && act("submit", "Submit", data.gate.blocked)) ||
      (data.canIssue && act("issue", "Issue")),
    change = data.canEdit && (
      <button key="edit" onClick={() => edit(true)}>
        {t("Change")}
      </button>
    ),
    // An order placed before the ERP has its own paper.
    printButton = data.type !== "OPENING" && (
      <button key="print" onClick={() => print(true)}>
        {t("Print")}
      </button>
    );
  const paper = (path, d, open = true) =>
    d &&
    (open && hasPath(path) ? (
      <button
        type="button"
        className="finLink"
        onClick={() => go(path, "All", d.id, data.project)}
      >
        {d.reference}
      </button>
    ) : (
      d.reference
    ));
  return (
    <div className="finMaster procPage procOrder">
      <PageHeader
        t={t}
        title={data.reference}
        parent={t("Orders")}
        back={back}
        status={t(data.label)}
        primary={primary}
        secondary={!phone && (change || printButton)}
        phoneAction
      />
      {refused}
      {printing && (
        <PrintSheet
          path={"proc/orders/" + data.id + "/pdf"}
          fileName={data.reference + ".pdf"}
          language={actor.language}
          close={() => print(false)}
          t={t}
        />
      )}
      <Dimensions
        t={t}
        rows={[
          [
            "Vendor",
            <>
              <b>{data.vendor}</b>
              <small>{data.gstin ?? t("No GSTIN")}</small>
            </>,
          ],
          ["Place of supply", data.supplyState],
          [
            "Statement",
            paper(comparisonsPath, data.comparison, data.comparison?.open),
          ],
          ["Reason", data.reason],
          [
            "Payment term",
            data.paymentTerm && (
              <>
                {data.paymentTerm.name}
                {data.shorterCredit && (
                  <span className="status Late">{t("Shorter credit")}</span>
                )}
              </>
            ),
          ],
          ["Price basis", t(priceBases[data.priceBasis] ?? "")],
          ["Delivery term", t(data.deliveryTerm ?? "")],
          ["Order date", fullDate(data.orderedOn)],
          ["Issued on", data.issuedOn && fullDate(data.issuedOn)],
        ]}
      />
      <Lines {...{ data, phone, paper, t }} />
      <div className="procPair">
        <section className="panel padBox procTotals">
          <h2>{t("Value and GST")}</h2>
          <dl>
            {[
              ["Taxable value", data.amountPaise],
              ...(data.interState
                ? [["IGST", data.igstPaise]]
                : [
                    ["CGST", data.cgstPaise],
                    ["SGST", data.sgstPaise],
                  ]),
            ].map(([label, value]) => (
              <div key={label}>
                <dt>{t(label)}</dt>
                <dd>{cash(value)}</dd>
              </div>
            ))}
            <div>
              <dt>
                <b>{t("Total")}</b>
              </dt>
              <dd>
                <b>{cash(data.totalPaise)}</b>
              </dd>
            </div>
          </dl>
          <small>
            {data.tds && t("TDS") + ": " + data.tds + " · "}
            {t("Rates of the tax master: confirm with tax adviser")}
          </small>
        </section>
        <Schedule {...{ data, t }} />
      </div>
      {data.terms && (
        <details className="panel padBox procTerms">
          <summary>{t("Terms and conditions")}</summary>
          <p>{data.terms}</p>
          {data.canStandard && (
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                send(
                  "/terms",
                  "PUT",
                  { type: data.type, terms: data.terms },
                  reload,
                )
              }
            >
              {t("Use as the standard terms")}
            </button>
          )}
        </details>
      )}
      <Gate {...{ data, go, t }} />
      {(phone || change) && printButton && <div>{printButton}</div>}
      {data.sent && (
        <section className="panel padBox">
          <ApprovalProtocol
            docType={data.route}
            docId={data.id}
            language={actor.language}
            onChange={reload}
            summary={
              <>
                <b>{cash(data.totalPaise)}</b>
                {data.gate.words && <> · {t(gateWord(data.gate.words))}</>}
              </>
            }
          />
        </section>
      )}
      {phone && (change || primary) && (
        <PhoneActionBar t={t}>
          {change}
          {primary}
        </PhoneActionBar>
      )}
    </div>
  );
}
function Lines({ data, phone, paper, t }) {
  const rate = (l) => (
    <>
      {cash(l.ratePaise)}
      {l.freightPaise > 0 && (
        <small>
          + {t("Freight")} {cash(l.freightPaise)}
        </small>
      )}
    </>
  );
  const gst = (l) => (l.gstCode ? l.gstRate + " %" : t("None"));
  if (phone)
    return (
      <ul className="panel procCards">
        {data.lines.map((l) => (
          <li key={l.id}>
            <div>
              <b>{l.item}</b>
              <b>{cash(l.taxablePaise)}</b>
            </div>
            <span>
              {quantity(l.quantityMilli, l.unit)} × {cash(l.ratePaise)}
              {l.freightPaise > 0 &&
                " + " + t("Freight") + " " + cash(l.freightPaise)}
            </span>
            <small>
              {l.wbsCode} · GST {gst(l)} · {cash(l.gstPaise)}
            </small>
            {l.indent && <small>{paper(indentsPath, l.indent)}</small>}
          </li>
        ))}
      </ul>
    );
  return (
    <div className="panel finRates procLines procGrid">
      <table>
        <thead>
          <tr>
            {["Item", "WBS code", "Quantity", "Rate"].map((h) => (
              <th key={h} scope="col">
                {t(h)}
              </th>
            ))}
            {["Taxable value", "GST", "Total"].map((h) => (
              <th key={h} scope="col" className="procFigures">
                {t(h)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.lines.map((l) => (
            <tr key={l.id}>
              <th scope="row">
                {l.item}
                <small>
                  {l.itemCode} · HSN {l.hsn ?? "—"}
                  {l.indent && <> · {paper(indentsPath, l.indent)}</>}
                </small>
              </th>
              <td>{l.wbsCode}</td>
              <td>{quantity(l.quantityMilli, l.unit)}</td>
              <td>{rate(l)}</td>
              <td className="procFigures">{cash(l.taxablePaise)}</td>
              <td className="procFigures">
                {cash(l.gstPaise)}
                <small>{gst(l)}</small>
              </td>
              <td className="procFigures">{cash(l.totalPaise)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
function Schedule({ data, t }) {
  return (
    <section className="panel padBox procTotals">
      <h2>{t("Delivery schedule")}</h2>
      <dl>
        {data.lines.flatMap((l) =>
          l.schedule.map((s) => (
            <div key={s.id}>
              <dt>
                {fullDate(s.dueOn)}
                {data.lines.length > 1 && " · " + l.item}
              </dt>
              <dd>{quantity(s.quantityMilli, l.unit)}</dd>
            </div>
          )),
        )}
      </dl>
    </section>
  );
}
// The budget's answer for the whole order, without GST.
function Gate({ data, go, t }) {
  const g = data.gate;
  if (!g.words) return null;
  const several = g.lines.length > 1 ? g.lines : [];
  return (
    <section className="panel padBox" aria-label={t("Budget check")}>
      <div className="procGate" data-tone={gateTone(g.result)}>
        <b>{t(g.words)}</b>
        <span>
          {t("Order")} {cash(g.amountPaise)}
          {g.releasedPaise > 0 && (
            <>
              {" − "}
              {t("indents give back")} {cash(g.releasedPaise)}
              {" · "}
              {t(g.netPaise < 0 ? "Less than the indents" : "Asked now")}{" "}
              <b>{cash(Math.abs(g.netPaise))}</b>
            </>
          )}
        </span>
        {several.map((l) => (
          <small key={l.id}>
            {l.wbsCode} · {l.item}: {t(l.words)}
          </small>
        ))}
        {g.blocked && (
          <div className="finButtons">
            <ReviseBudget
              revision={g.revision}
              project={data.project}
              {...{ go, t }}
            />
          </div>
        )}
      </div>
    </section>
  );
}
