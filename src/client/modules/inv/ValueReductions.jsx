import { useState } from "react";
import { reductionsPath, reductionType } from "../../../shared/stores";
import { cash } from "../../../shared/rupees";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { TreeTable } from "../../platform/workdesk/TreeTable";
import { fullDate } from "../fin/words";
import { Shell, useSend } from "../proc/parts";
import { bandTone, money, percent } from "./Ageing";
import { Facts } from "./Issue";
import { quantity, storesText } from "./words";
import "../fin/finance.css";
import "../proc/proc.css";
import "./stores.css";
const tone = (state) =>
  state === "APPROVED"
    ? "Done"
    : ["RETURNED", "REJECTED"].includes(state)
      ? "Late"
      : "Waiting";
const monthWords = (month) => fullDate(month + "-01").replace(/^\d+ /, "");
export default function ValueReductions(props) {
  return props.route.id ? <One {...props} /> : <Register {...props} />;
}
function Register({ actor, go, scope }) {
  const t = storesText(actor.language),
    phone = usePhone(),
    title = t("Value reductions"),
    back = () => go("/inv/ageing", "All", "", scope);
  const { data, error } = useServerData(
    true,
    "inv/value-reductions",
    "",
    { projectId: scope || "all" },
    "",
    true,
  );
  if (!data) return <Shell {...{ title, back, error, t }} />;
  return (
    <div className="finMaster procPage storesPage">
      <PageHeader t={t} title={title} parent={t("Stock ageing")} back={back} />
      {data.rows.length ? (
        <TreeTable
          columns={[
            "Value reduction",
            "Project",
            "Month",
            "Items",
            "Amount",
            "Waiting with",
            "Status",
          ].map(t)}
          selected=""
          select={(id) =>
            go(
              reductionsPath,
              "All",
              id,
              data.rows.find((r) => r.id === id).project,
            )
          }
          groups={[
            {
              id: "reductions",
              label: "",
              flat: true,
              items: data.rows.map((r) => ({
                id: r.id,
                title: phone ? r.reference + " · " + r.project : r.reference,
                detail: [monthWords(r.month), money(r.amountPaise)].join(" · "),
                status: t(r.label),
                tone: tone(r.state),
                cells: [
                  r.project,
                  monthWords(r.month),
                  r.items,
                  money(r.amountPaise),
                  r.waitingWith.join(", ") || "—",
                  <span key="status" className={"status " + tone(r.state)}>
                    {t(r.label)}
                  </span>,
                ],
              })),
            },
          ]}
        />
      ) : (
        <p className="panel padBox">
          {t("None yet. The ERP makes them on the last day of the month")}
        </p>
      )}
    </div>
  );
}
// What Finance is asked to take off the value of slow stock.
function One({ actor, route, go, scope }) {
  const t = storesText(actor.language),
    phone = usePhone(),
    [version, refresh] = useState(0),
    { data: d, error } = useServerData(
      true,
      "inv/value-reductions/" + route.id,
      "",
      undefined,
      String(version),
      true,
    ),
    title = t("Value reduction"),
    back = () => go(reductionsPath, "All", "", scope),
    { busy, send, error: refused } = useSend("inv/value-reductions/", t);
  if (!d) return <Shell {...{ title, back, error, t }} />;
  const again = () => refresh((n) => n + 1),
    sum = (key) =>
      d.amountPaise === null ? null : d.lines.reduce((n, l) => n + l[key], 0),
    button = d.canSendAgain && (
      <button
        type="button"
        className="primary"
        disabled={busy}
        onClick={() => send(d.id + "/again", "POST", {}, again)}
      >
        {t("Count again and send")}
      </button>
    );
  return (
    <div className="finMaster procPage storesPage">
      <PageHeader
        t={t}
        title={d.reference}
        parent={title}
        back={back}
        status={t(d.label)}
        primary={button || null}
        phoneAction
      />
      {refused}
      <p className="panel padBox storesBand" data-tone={tone(d.state)}>
        {d.postedOn
          ? t("Posted on") + " " + fullDate(d.postedOn)
          : d.waitingWith.length
            ? t("Waiting with") + " " + d.waitingWith.join(", ")
            : t(d.label)}
        <small>
          {t(
            d.finance ??
              "The value changes with the last approval only. The stock stays at cost",
          )}
        </small>
      </p>
      <Facts
        t={t}
        rows={[
          ["Project", d.project],
          ["Month", monthWords(d.month)],
          ["Made on", fullDate(d.madeOn)],
          [
            "Rules used",
            d.rules
              .map(
                (r) =>
                  `${t(r.band)}: ${percent(r.rate)} ${t("a month on cost, not below")} ${percent(r.floor)}`,
              )
              .join(" · "),
          ],
        ]}
      />
      <ul className="panel procCards storesLines">
        {d.lines.map((l) => (
          <li key={l.id}>
            <div>
              <b>{l.item}</b>
              <span className={"status " + bandTone[l.band]}>
                {t(l.bandLabel)}
              </span>
            </div>
            <dl className="storesFigures">
              {[
                ["Store", l.store],
                ["Quantity", quantity(l.quantityMilli, t(l.unit))],
                ["Days without a movement", l.days],
                ["Original value", money(l.costPaise)],
                ["Reduction before", money(l.beforePaise)],
                ["This month", money(l.amountPaise)],
                ["Current value after", money(l.afterPaise)],
              ].map(([label, v]) => (
                <div key={label}>
                  <dt>{t(label)}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
        {d.amountPaise !== null && d.lines.length > 1 && (
          <li className="storesSum">
            <dl className="storesFigures">
              {[
                ["Original value", sum("costPaise")],
                ["Reduction before", sum("beforePaise")],
                ["This month", sum("amountPaise")],
                ["Current value after", sum("afterPaise")],
              ].map(([label, v]) => (
                <div key={label}>
                  <dt>{t(label)}</dt>
                  <dd>{cash(v)}</dd>
                </div>
              ))}
            </dl>
          </li>
        )}
      </ul>
      <section className="panel padBox">
        <ApprovalProtocol
          docType={reductionType}
          docId={d.id}
          language={actor.language}
          onChange={again}
        />
      </section>
      {phone && button && <PhoneActionBar t={t}>{button}</PhoneActionBar>}
    </div>
  );
}
