import { DeskTabs } from "../../platform/workdesk/DeskParts";
import { useState } from "react";
import { reqChips, requisitionsPath } from "../../../shared/stores";
import { cash } from "../../../shared/rupees";
import { useServerData } from "../../platform/shell/useNavigation";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { TreeTable } from "../../platform/workdesk/TreeTable";
import { fullDate } from "../fin/words";
import { Shell } from "../proc/parts";
import { Requisition } from "./Requisition";
import { NewRequisition } from "./RequisitionForm";
import { quantity, storesText } from "./words";
import "../fin/finance.css";
import "../proc/proc.css";
import "./stores.css";
const reqTone = (r) =>
  ["Done"].includes(r.chip)
    ? "Done"
    : r.chip === "Blocked by budget" ||
        ["RETURNED", "REJECTED", "WITHDRAWN", "CANCELLED"].includes(r.state)
      ? "Late"
      : "Waiting";
export default function Requisitions(props) {
  const { actor, route } = props,
    t = storesText(actor.language);
  if (route.id) return <Requisition key={route.id} {...props} t={t} />;
  if (route.q === "new") return <NewRequisition {...props} t={t} />;
  return <Register {...props} t={t} />;
}
function Register({ route, go, scope, t }) {
  const phone = usePhone(),
    chip = reqChips.includes(route.chip) ? route.chip : "",
    [at, turn] = useState({ chip, page: 1 }),
    page = at.chip === chip ? at.page : 1,
    several = !scope || scope === "all",
    title = t("Requisitions"),
    back = () => go("/inv", "All", "", scope);
  const { data, error } = useServerData(
    true,
    "inv/requisitions",
    "",
    { projectId: scope || "all", status: chip, page: String(page) },
    "",
    true,
  );
  if (!data) return <Shell {...{ title, error, back, t }} />;
  const name = (code) => data.projects.find((p) => p.code === code)?.name,
    show = (key, more) => go(requisitionsPath, key || "All", "", scope, more),
    total = Object.values(data.counts).reduce((n, x) => n + x, 0),
    pages = Math.ceil(data.page.total / data.page.size);
  const start = data.canCreate.length > 0 && (
    <button className="primary" onClick={() => show("", { q: "new" })}>
      {t("New requisition")}
    </button>
  );
  return (
    <div className="finMaster procPage storesPage">
      <PageHeader
        t={t}
        title={title}
        parent={t("Stores")}
        back={back}
        primary={start}
        phoneAction
      />
      <DeskTabs>
        {["", ...reqChips].map((key) => (
          <button
            key={key}
            aria-pressed={chip === key}
            className={chip === key ? "active" : ""}
            onClick={() => show(key)}
          >
            {t(key || "All")} {key ? (data.counts[key] ?? 0) : total}
          </button>
        ))}
      </DeskTabs>
      {data.rows.length ? (
        <TreeTable
          columns={[
            "Requisition",
            "Raised by",
            "Need by",
            "Item",
            "Asked for",
            "Allocated",
            "Budget check",
            "Status",
          ].map(t)}
          selected=""
          select={(id) =>
            go(
              requisitionsPath,
              route.chip || "All",
              id,
              data.rows.find((r) => r.id === id).project,
            )
          }
          groups={[
            {
              id: "requisitions",
              label: "",
              flat: true,
              items: data.rows.map((r) => {
                const amount = (milli) =>
                  r.unit ? quantity(milli, t(r.unit)) : "—";
                return {
                  id: r.id,
                  title: phone ? r.reference + " · " + r.item : r.reference,
                  detail: [
                    r.unit && amount(r.quantityMilli),
                    t("Need by") + " " + fullDate(r.needBy),
                    r.raisedBy,
                    several && name(r.project),
                  ]
                    .filter(Boolean)
                    .join(" · "),
                  status: t(r.label),
                  tone: reqTone(r),
                  cells: [
                    <span key="by">
                      {r.raisedBy}
                      {several && <small>{name(r.project)}</small>}
                    </span>,
                    <span key="day" className="procDate">
                      {fullDate(r.needBy)}
                    </span>,
                    r.item,
                    <span key="qty" className="procDate">
                      {amount(r.quantityMilli)}
                      {r.amountPaise > 0 && (
                        <small>{cash(r.amountPaise)}</small>
                      )}
                    </span>,
                    <span key="given" className="procDate">
                      {amount(r.allocatedMilli)}
                    </span>,
                    t(r.gateWords),
                    <span key="status" className={"status " + reqTone(r)}>
                      {t(r.label)}
                    </span>,
                  ],
                };
              }),
            },
          ]}
        />
      ) : (
        <p className="panel padBox">{t("No requisitions here")}</p>
      )}
      {pages > 1 && (
        <div className="finButtons">
          <button
            disabled={page === 1}
            onClick={() => turn({ chip, page: page - 1 })}
          >
            {t("Previous")}
          </button>
          <span>
            {page} / {pages}
          </span>
          <button
            disabled={page === pages}
            onClick={() => turn({ chip, page: page + 1 })}
          >
            {t("Next")}
          </button>
        </div>
      )}
      {phone && start && <PhoneActionBar t={t}>{start}</PhoneActionBar>}
    </div>
  );
}
