import { DeskTabs } from "../../platform/workdesk/DeskParts";
import { useState } from "react";
import {
  grnChips as chips,
  qualityStates,
  receiptsPath,
} from "../../../shared/stores";
import { cash } from "../../../shared/rupees";
import { useServerData } from "../../platform/shell/useNavigation";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { TreeTable } from "../../platform/workdesk/TreeTable";
import { fullDate } from "../fin/words";
import { Shell } from "../proc/parts";
import { NoStore } from "./NoStore";
import { Receipt } from "./Receipt";
import { NoOrderForm, OrderReceipt } from "./ReceiptForm";
import { quantity, storesText } from "./words";
import "../fin/finance.css";
import "../proc/proc.css";
import "./stores.css";
export const receiptTone = (r) =>
  r.label === qualityStates.FAILED
    ? "Late"
    : ["Posted", "Test passed"].includes(r.label)
      ? "Done"
      : ["REJECTED", "RETURNED", "WITHDRAWN"].includes(r.state)
        ? "Late"
        : "Waiting";
export default function Receipts(props) {
  const { actor, route, scope } = props,
    t = storesText(actor.language),
    [chosen, choose] = useState(""),
    // One project's gate at a time. The list itself can show all of them.
    project = scope === "all" || !scope ? chosen || route.project : scope;
  if (route.q?.startsWith("load~"))
    return <OrderReceipt {...props} t={t} loadId={route.q.slice(5)} />;
  if (route.q === "no-po") return <NoOrderForm {...props} t={t} />;
  if (route.id) return <Receipt key={route.id} {...props} t={t} />;
  return <Front {...props} {...{ t, project, choose }} />;
}
function Front({ route, go, scope, project, choose, hasPath, t }) {
  const phone = usePhone(),
    list = route.q === "list" || chips.includes(route.chip);
  const register = useServerData(
      true,
      "inv/grns",
      "",
      { projectId: scope || "all" },
      "",
      true,
    ),
    gate = useServerData(
      true,
      "inv/grn/expected",
      "",
      project && project !== "all" ? { projectId: project } : {},
      "",
      true,
    );
  const title = t("Goods received"),
    back = () => go("/inv", "All", "", scope);
  const error = register.error ?? gate.error;
  if (!register.data || !gate.data)
    return <Shell {...{ title, error, back, t }} />;
  const place = gate.data,
    show = (q, chip = "All") => go(receiptsPath, chip, "", scope, { q });
  const start = place.canReceive && place.stores.length > 0 && (
    <button
      className={list ? "primary" : ""}
      onClick={() => go(receiptsPath, "All", "", place.project, { q: "no-po" })}
    >
      {t("No PO for this")}
    </button>
  );
  return (
    <div className="finMaster procPage storesPage">
      <PageHeader
        t={t}
        title={title}
        parent={t("Stores")}
        back={back}
        project={
          !list &&
          (scope === "all" || !scope) &&
          place.projects.length > 1 && (
            <select
              className="singleProject"
              aria-label={t("Project")}
              value={place.project}
              onChange={(e) => choose(e.target.value)}
            >
              {place.projects.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.name}
                </option>
              ))}
            </select>
          )
        }
        primary={start}
        phoneAction
      />
      {!place.stores.length && (
        <NoStore scope={place.project} {...{ go, hasPath, t }} />
      )}
      <div className="chips" role="group" aria-label={t("Show")}>
        <button
          aria-pressed={!list}
          className={list ? "" : "active"}
          onClick={() => show("expected")}
        >
          {t("Expected today")} {place.rows.length}
        </button>
        <button
          aria-pressed={list}
          className={list ? "active" : ""}
          onClick={() => show("list")}
        >
          {t("Receipts")} {register.data.rows.length}
        </button>
      </div>
      {list ? (
        <Register {...{ data: register.data, route, go, scope, show, t }} />
      ) : (
        <Expected {...{ place, go, t }} />
      )}
      {phone && start && <PhoneActionBar t={t}>{start}</PhoneActionBar>}
    </div>
  );
}
function Expected({ place, go, t }) {
  if (!place.rows.length)
    return (
      <p className="panel padBox">
        {t("No delivery is due in the next 7 days")}
      </p>
    );
  return (
    <ul className="panel procCards storesLoads">
      {place.rows.map((r) => (
        <li key={r.scheduleId}>
          <div>
            <b>{r.item}</b>
            <span
              className={"status " + (r.state === "LATE" ? "Late" : "Waiting")}
            >
              {r.state === "LATE"
                ? t(`Late ${r.lateDays} ${r.lateDays === 1 ? "day" : "days"}`)
                : t(r.label)}
            </span>
          </div>
          <span>
            {t("Due on")} {fullDate(r.dueOn)} · {t("Open")}{" "}
            <b>{quantity(r.openMilli, t(r.unit))}</b>
          </span>
          <div>
            <small>
              {r.vendor} · {r.reference}
              {r.problem && <span>{t(r.problem)}</span>}
            </small>
            {place.canReceive && !r.problem && (
              <button
                type="button"
                className="primary"
                aria-label={
                  t("Receive") + " " + r.reference + " " + fullDate(r.dueOn)
                }
                onClick={() =>
                  go(receiptsPath, "All", "", place.project, {
                    q: "load~" + r.scheduleId,
                  })
                }
              >
                {t("Receive")}
              </button>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
function Register({ data, route, go, scope, show, t }) {
  const phone = usePhone(),
    chip = chips.includes(route.chip) ? route.chip : "",
    several = !scope || scope === "all",
    name = (code) => data.projects.find((p) => p.code === code)?.name;
  const rows = data.rows.filter((r) => !chip || r.chips.includes(chip));
  return (
    <>
      <DeskTabs>
        {["", ...chips].map((key) => (
          <button
            key={key}
            aria-pressed={chip === key}
            className={chip === key ? "active" : ""}
            onClick={() => show("list", key || "All")}
          >
            {t(key || "All")}{" "}
            {key
              ? data.rows.filter((r) => r.chips.includes(key)).length
              : data.rows.length}
          </button>
        ))}
      </DeskTabs>
      {rows.length ? (
        <TreeTable
          columns={[
            "Receipt",
            "Date",
            "Vendor",
            "Order no.",
            "Item",
            "Accepted",
            "Value",
            "Status",
          ].map(t)}
          selected=""
          select={(id) =>
            go(
              receiptsPath,
              "All",
              id,
              data.rows.find((r) => r.id === id).project,
              { q: "list" },
            )
          }
          groups={[
            {
              id: "receipts",
              label: "",
              flat: true,
              items: rows.map((r) => ({
                id: r.id,
                title: phone ? r.reference + " · " + r.item : r.reference,
                detail: [
                  fullDate(r.receivedOn),
                  r.unit && quantity(r.acceptedMilli, t(r.unit)),
                  r.vendor,
                  several && name(r.project),
                ]
                  .filter(Boolean)
                  .join(" · "),
                status: t(r.label),
                tone: receiptTone(r),
                cells: [
                  <span key="day" className="procDate">
                    {fullDate(r.receivedOn)}
                  </span>,
                  <span key="vendor">
                    {r.vendor}
                    {several && <small>{name(r.project)}</small>}
                  </span>,
                  r.order ?? (r.kind === "CASH" ? t("Cash purchase") : "—"),
                  r.item,
                  <span key="qty" className="procDate">
                    {r.unit ? quantity(r.acceptedMilli, t(r.unit)) : "—"}
                  </span>,
                  <span key="value" className="procDate">
                    {r.valuePaise === null || r.state !== "POSTED"
                      ? "—"
                      : cash(r.valuePaise)}
                  </span>,
                  <span key="status" className={"status " + receiptTone(r)}>
                    {t(r.label)}
                  </span>,
                ],
              })),
            },
          ]}
        />
      ) : (
        <p className="panel padBox">{t("No receipts here")}</p>
      )}
    </>
  );
}
