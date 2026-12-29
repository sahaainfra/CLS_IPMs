import { DeskTabs } from "../../platform/workdesk/DeskParts";
import { ProcurementOrders } from "../ctr/OrderList";
import { useState } from "react";
import {
  comparisonsPath,
  fuelBy,
  hireBases,
  indentsPath,
  ordersPath,
  orderTypes,
  priceBases,
  revisionType,
} from "../../../shared/procurement";
import { receiptsPath } from "../../../shared/stores";
import { machineTypes } from "../../../shared/machineTypes";
import { cash } from "../../../shared/rupees";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { RecordFiles } from "../../platform/workdesk/RecordFiles";
import { TreeTable } from "../../platform/workdesk/TreeTable";
import { PrintSheet } from "../../platform/print/PrintSheet";
import { fullDate } from "../fin/words";
import { AmendForm, OrderChanges, OrderRevisions } from "./OrderChanges";
import { TermsTab } from "./TermsTab";
import { Deliveries } from "./FollowUp";
import { OrderForm } from "./OrderForm";
import { WorkForm } from "./WorkForm";
import { gateTone, ReviseBudget, Shell, tones, useSend } from "./parts";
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
    start = data.canCreate && Object.hasOwn(orderTypes, tab) && (
      <button
        className="primary"
        onClick={() => go(ordersPath, "All", "new", scope, { q: tab })}
      >
        {t(tab === "PO" ? "New order" : newTitles[tab])}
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
      <DeskTabs>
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
      </DeskTabs>
      {tab === "WORK" ? (
        <ProcurementOrders {...{ go, scope, t }} />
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
            tab === "HIRE" ? "Start date" : "Next delivery",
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
                  day(r) &&
                    t(r.startsOn ? "Start date" : "Next delivery") +
                      " " +
                      fullDate(day(r)),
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
                    {day(r) ? fullDate(day(r)) : "—"}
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
// The day that comes next: a delivery, or the start of a hire.
const day = (r) => r.startsOn ?? r.nextDelivery;
const newTitles = {
  PO: "New order without a statement",
  HIRE: "New hire order",
  SERVICE: "New service order",
};
function NewOrder({ route, go, scope, t }) {
  const [project, choose] = useState(scope || "all"),
    { busy, send, error: refused } = useSend("proc/orders", t);
  // "Make the PO" of a receipt brings the material that came before its order.
  const grnId = route.q?.startsWith("GRN~") ? route.q.slice(4) : "",
    came = useServerData(!!grnId, "inv/grns/" + grnId);
  const type = Object.hasOwn(orderTypes, route.q) ? route.q : "PO",
    Form = type === "PO" ? OrderForm : WorkForm;
  const { data, error } = useServerData(true, "proc/orders/start", "", {
    projectId: project,
    type,
  });
  const back = () =>
      grnId
        ? go(receiptsPath, "All", grnId, scope)
        : go(ordersPath, "All", "", scope, { q: type }),
    title = t(grnId ? "Make the PO" : newTitles[type]);
  if (!data || (grnId && !came.data))
    return <Shell {...{ title, back, t }} error={error ?? came.error} />;
  const receipt = grnId && {
    vendorId: came.data.vendorId,
    why:
      t("Material came without a PO") +
      ": " +
      came.data.reference +
      ", " +
      fullDate(came.data.receivedOn),
    lines: came.data.lines
      .filter((l) => l.openMilli > 0)
      .map((l) => ({
        id: l.id,
        itemCode: l.itemCode,
        wbsCode: l.wbsCode,
        quantityMilli: l.openMilli,
        ratePaise: l.ratePaise,
      })),
  };
  return (
    <div className="finMaster procPage">
      <PageHeader t={t} title={title} parent={t("Orders")} back={back} />
      <Form
        key={data.project}
        {...{ type, data, busy, refused, choose, t }}
        receipt={receipt || undefined}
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
// Material that came before this order: planned for it, linked to it, or the
// question whether it belongs to it.
function ReceivedBefore({ data, reload, go, hasPath, t }) {
  const { busy, send, error } = useSend("inv/grns/", t);
  const open = (r) =>
    hasPath(receiptsPath) ? (
      <button
        type="button"
        className="finLink"
        onClick={() => go(receiptsPath, "All", r.grnId, data.project)}
      >
        {r.reference}
      </button>
    ) : (
      <b>{r.reference}</b>
    );
  const planned = data.receipts ?? [];
  if (!planned.length && !data.maybeFor?.length) return null;
  return (
    <section
      className="panel procHook"
      aria-label={t("Received before the PO")}
    >
      {planned.length > 0 && (
        <p>
          <b>{t("Received before the PO")}</b>:{" "}
          {planned.map((r) => (
            <span key={r.id} className="procDate">
              {open(r)} · {quantity(r.quantityMilli, t(r.unit))} ·{" "}
              {t(
                r.linked
                  ? "PO linked"
                  : "Linked by itself when the order is approved",
              )}
            </span>
          ))}
        </p>
      )}
      {data.maybeFor?.map((r) => (
        <p key={r.lineId} className="procChosen">
          <span>
            {t(`Is this for ${r.reference}?`)}{" "}
            <small>
              {r.item} · {quantity(r.openMilli, t(r.unit))}
            </small>
          </span>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              send(
                r.grnId + "/link-order",
                "POST",
                {
                  lineId: r.lineId,
                  orderLineId: data.lines.find((l) => l.itemCode === r.itemCode)
                    ?.id,
                },
                reload,
              )
            }
          >
            {t("Yes")}
          </button>
        </p>
      ))}
      {error}
    </section>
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
// The terms of a hire or a service, in place of the delivery schedule.
function WorkTerms({ data, t }) {
  return (
    <section className="panel padBox procTotals">
      <h2>{t(data.type === "HIRE" ? "Hire terms" : "Service terms")}</h2>
      {data.lines.map(({ id, work: w, ...l }) => {
        const charge = (v) => (v ? cash(v) : t("Included"));
        const rows =
          data.type === "SERVICE"
            ? [
                [
                  "Paid as",
                  t(w.basis === "LUMP" ? "Lump sum" : "Rate for a quantity"),
                ],
              ]
            : [
                ["Kind of machine", t(machineTypes[w.machineType])],
                ["Hire basis", t(hireBases[w.basis].label)],
                ["Minimum period", quantity(l.quantityMilli, t(l.unit))],
                ["Start date", fullDate(w.startDate)],
                ["Until at least", w.endDate && fullDate(w.endDate)],
                ["Operator", t(w.operator ? "By the vendor" : "By us")],
                ["Fuel", t(fuelBy[w.fuelBy])],
                ["Idle-time rule", w.idleRule],
                ["Mobilisation charge", charge(w.mobilisationPaise)],
                ["Demobilisation charge", charge(w.demobilisationPaise)],
                ["Vehicle number", w.vehicle],
                [
                  "Body volume (m³)",
                  w.bodyMilli && quantity(w.bodyMilli, "m³"),
                ],
                [
                  "Measured by",
                  w.measuredBy && w.measuredBy + " · " + fullDate(w.measuredOn),
                ],
              ];
        return (
          <dl key={id}>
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
      })}
    </section>
  );
}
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
    // Starting an amendment refreshes the order. Never mount an editor
    // with the previous revision while the new draft is in flight.
    !editing,
  );
  const terms =
      (route.q || route.tab) === "terms" && data?.type !== "OPENING",
    history = route.q === "revisions",
    back = () => go(ordersPath, "All", "", scope, data && { q: data.type });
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
  if (editing && data.change?.canEdit)
    return (
      <AmendForm {...{ data, t }} close={() => edit(false)} saved={reload} />
    );
  const work = ["HIRE", "SERVICE"].includes(data.type),
    Form = work ? WorkForm : OrderForm,
    // What is ordered can be followed until it is received and billed.
    live =
      !work &&
      ["APPROVED", "ISSUED", "CLOSED", "CANCELLED"].includes(data.state);
  if (editing && data.canEdit)
    return (
      <div className="finMaster procPage">
        <PageHeader
          t={t}
          title={data.reference}
          parent={t("Orders")}
          back={() => edit(false)}
          status={t(data.label)}
        />
        <Form
          {...{ type: data.type, busy, refused, t }}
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
      <ReceivedBefore {...{ data, reload, go, hasPath, t }} />
      {printing && (
        <PrintSheet
          path={"proc/orders/" + data.id + "/pdf"}
          extra={printing === true ? undefined : { revision: printing }}
          fileName={data.reference + ".pdf"}
          language={actor.language}
          close={() => print(false)}
          t={t}
        />
      )}
      <OrderChanges
        {...{ data, reload, t }}
        language={actor.language}
        amended={() => {
          refresh((n) => n + 1);
          edit(true);
        }}
      />
      {data.type !== "OPENING" && (data.sent || data.library) && (
        <DeskTabs>
          {[
            ["", "Order"],
            data.library && ["terms", "Terms"],
            data.sent && ["revisions", "Revisions"],
          ]
            .filter(Boolean)
            .map(([key, label]) => {
              const on = key === (history ? "revisions" : terms ? "terms" : "");
              return (
                <button
                  key={label}
                  aria-pressed={on}
                  className={on ? "active" : ""}
                  onClick={() =>
                    go(ordersPath, "All", data.id, scope, key ? { q: key } : {})
                  }
                >
                  {t(label)}
                  {key === "terms" && data.termsState?.deviations > 0 && (
                    <> {data.termsState.deviations}</>
                  )}
                </button>
              );
            })}
        </DeskTabs>
      )}
      {terms && (
        <TermsTab
          id={data.id}
          version={version}
          changed={() => refresh((n) => n + 1)}
          language={actor.language}
          t={t}
        />
      )}
      {history && (
        <OrderRevisions
          {...{ data, version, print, t }}
          language={actor.language}
        />
      )}
      {!history && !terms && (
        <>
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
                "Plant constraint",
                data.constraint && (
                  <>
                    {data.constraint.title}
                    {data.constraint.cleared && (
                      <span className="status Done">{t("Cleared")}</span>
                    )}
                  </>
                ),
              ],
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
            {work ? (
              <WorkTerms {...{ data, t }} />
            ) : live ? (
              <Gate {...{ data, go, t }} />
            ) : (
              <Schedule {...{ data, t }} />
            )}
          </div>
          {data.termsState && (
            <section className="panel padBox termsLine">
              <span>
                <b>{t("Terms and conditions")}</b>
                <small>
                  {data.termsState.clauses} {t("clauses")} ·{" "}
                  {t(
                    data.termsState.missing
                      ? "Needs a value"
                      : data.termsState.deviations
                        ? "Terms deviation"
                        : "All terms standard",
                  )}
                  {data.termsState.acceptance &&
                    " · " + t(data.termsState.acceptance.word)}
                </small>
              </span>
              <button
                type="button"
                onClick={() =>
                  go(ordersPath, "All", data.id, scope, { q: "terms" })
                }
              >
                {t("Open the terms")}
              </button>
            </section>
          )}
          {data.terms && !data.termsState && (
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
          {live && <Deliveries key={version} {...{ data, t }} />}
          {!live && <Gate {...{ data, go, t }} />}
          {/* The measured body of a tipper is proved with a photo. */}
          {work && actor.permissions.includes("core.file.view") && (
            <section className="panel padBox">
              <h2>{t("Photos and papers")}</h2>
              <RecordFiles
                actor={actor}
                entityType="proc_orders"
                entityId={data.id}
                projectId={data.project}
                language={actor.language}
                canAttach={data.canEdit}
              />
            </section>
          )}
          {(phone || change) && printButton && <div>{printButton}</div>}
        </>
      )}
      {data.change?.sent && (
        <section className="panel padBox">
          <ApprovalProtocol
            key={data.change.id}
            docType={revisionType}
            docId={data.change.id}
            language={actor.language}
            onChange={reload}
            summary={
              <>
                <b>
                  {t(data.change.title)} · {cash(data.change.amountPaise)}
                </b>
                {data.change.gate.words && (
                  <> · {t(gateWord(data.change.gate.words))}</>
                )}
              </>
            }
          />
        </section>
      )}
      {!history && (
        <>
          {data.sent && (
            <section className="panel padBox">
              <ApprovalProtocol
                docType={data.route}
                docId={data.id}
                language={actor.language}
                onChange={reload}
                summary={
                  <>
                    <b>{cash(work ? data.amountPaise : data.totalPaise)}</b>
                    {data.type === "HIRE" && (
                      <> · {t(hireBases[data.lines[0].work.basis].label)}</>
                    )}
                    {data.gate.words && <> · {t(gateWord(data.gate.words))}</>}
                    {data.termsState?.deviations > 0 && (
                      <> · {t("Terms deviation")}</>
                    )}
                  </>
                }
              />
            </section>
          )}
        </>
      )}
      {phone && (change || primary) && !data.change?.canEdit && (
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
              {l.work?.basis === "LUMP"
                ? t("Lump sum")
                : quantity(l.quantityMilli, t(l.unit)) +
                  " × " +
                  cash(l.ratePaise)}
              {l.freightPaise > 0 &&
                " + " + t("Freight") + " " + cash(l.freightPaise)}
            </span>
            <small>
              {l.wbsCode} · {t("GST")} {gst(l)} · {cash(l.gstPaise)}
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
            {["Item", "WBS code", "Quantity", "Rate"].map((h, i) => (
              <th key={h} scope="col" className={i > 1 ? "num" : undefined}>
                {t(h)}
              </th>
            ))}
            {["Taxable value", "GST", "Total"].map((h) => (
              <th key={h} scope="col" className="num procFigures">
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
                  {l.itemCode} · {t("HSN")} {l.hsn ?? "—"}
                  {l.indent && <> · {paper(indentsPath, l.indent)}</>}
                </small>
              </th>
              <td>{l.wbsCode}</td>
              <td className="num">
                {l.work?.basis === "LUMP"
                  ? t("Lump sum")
                  : quantity(l.quantityMilli, t(l.unit))}
              </td>
              <td className="num">{rate(l)}</td>
              <td className="num procFigures">{cash(l.taxablePaise)}</td>
              <td className="num procFigures">
                {cash(l.gstPaise)}
                <small>{gst(l)}</small>
              </td>
              <td className="num procFigures">{cash(l.totalPaise)}</td>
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
