import { BudgetCompare } from "../../../platform/workdesk/BudgetCompare";
import { useState } from "react";
import { Calculator, FileText, Table2 } from "lucide-react";
import { ScopedHome } from "../../../platform/workdesk/ScopedHome";
import { MachineBadge } from "../../../platform/design/MachineBadge";
import { Sheet } from "../../../platform/workdesk/RecordFiles";
import { ScanPhotoSheet } from "../../../platform/workdesk/ScanPhotoSheet";
import { est } from "../api";
import { estText, money, rateTabs } from "../labels";
import { homeConfig } from "./homeConfig";
import "../est.css";

function Title({ row, t }) {
  const Icon = { ANALYSIS: Calculator, BOQ: Table2, ESTIMATE: FileText }[
    row.kind
  ];
  return (
    <span className="estTitle">
      {Icon ? (
        <Icon size={19} aria-hidden />
      ) : (
        <MachineBadge size={32} icon="erp.cx.machine" />
      )}
      <span>
        {row.code}
        {row.revision > 1 ? " · v" + row.revision : ""}
        <span>{t(row.title)}</span>
      </span>
    </span>
  );
}
function Actions({ actor, row, t, notify }) {
  const [photo, open] = useState(false),
    [busy, set] = useState(false);
  async function update() {
    set(true);
    try {
      await est.reprice(row);
      notify("Estimate re-priced", true);
    } catch {
      notify("Re-price failed. Refresh and try again");
    } finally {
      set(false);
    }
  }
  return (
    <>
      {row.canReprice && (
        <button disabled={busy} onClick={update}>
          {t("Re-price")}
        </button>
      )}
      {row.canPhoto && <button onClick={() => open(true)}>{t("Photo")}</button>}
      {photo && (
        <Sheet label={t("Scan · Photo")} close={() => open(false)}>
          <b>
            {row.code} · {row.project}
          </b>
          <ScanPhotoSheet
            actor={actor}
            t={t}
            project={row.project}
            record={{
              entityType: "est_document",
              entityId: row.id,
              purpose: "OTHER",
            }}
            home={(queued) => {
              open(false);
              notify(queued ? "Waiting to send" : "Photo saved");
            }}
          />
          <button onClick={() => open(false)}>{t("Close")}</button>
        </Sheet>
      )}
    </>
  );
}
function Sidebar({ data, t, go, scope, actor }) {
  const { chart, rates } = data;
  return (
    <>
      {rates.length > 0 && (
        <section className="panel padBox estRates">
          <h2>{t("Rates used this month")}</h2>
          {rates.map(({ tab, count, date, grades }) => {
            const monthly = tab === "machines" || tab === "plant";
            const stamp =
              date &&
              new Date(date).toLocaleDateString(
                actor.language === "te" ? "te-IN" : "en-IN",
                {
                  day: monthly ? undefined : "numeric",
                  month: "short",
                  year: "numeric",
                  timeZone: "Asia/Kolkata",
                },
              );
            return (
              <button
                key={tab}
                onClick={() => go("/est/rates", "All", "", scope, { tab })}
              >
                <span>{t(rateTabs[tab])}</span>
                <small>
                  {date
                    ? [
                        tab === "plant"
                          ? grades.join(", ")
                          : tab === "labour"
                            ? count + " " + t("trades")
                            : tab === "materials"
                              ? count
                              : null,
                        stamp,
                      ]
                        .filter(Boolean)
                        .join(" · ")
                    : t("No rates")}
                </small>
              </button>
            );
          })}
        </section>
      )}
      {chart && (
        <section className="panel padBox setupChart">
          <h2>{t(chart.titleKey)}</h2>
          {!chart.data.length ? (
            <p>{t("No matching records")}</p>
          ) : (
            <>
              {chart.data.map(([code, ...values]) => (
                <div key={code} className="estMix">
                  <b>{code}</b>
                  <div
                    className="mixBar"
                    role="img"
                    aria-label={values
                      .map((n, i) => t(chart.categories[i]) + " " + n + "%")
                      .join(", ")}
                  >
                    {values.map((n, i) => (
                      <span
                        key={i}
                        className={"mix" + i}
                        style={{ flexGrow: n }}
                      />
                    ))}
                  </div>
                </div>
              ))}
              <table className="mixKey">
                <thead>
                  <tr>
                    <th>{t("Resource")}</th>
                    {chart.data.map(([code]) => (
                      <th key={code} className="num">
                        {code}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {chart.categories.map((name, i) => (
                    <tr key={name}>
                      <td>
                        <span className={"mix" + i} />
                        {t(name)}
                      </td>
                      {chart.data.map(([code, ...values]) => (
                        <td key={code} className="num">
                          {values[i]}%
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </section>
      )}
    </>
  );
}
function HomeBody(props) {
  const { actor, scope, go, route, hasPath } = props,
    t = estText(actor.language);
  const [notice, set] = useState(null),
    [version, refresh] = useState(0);
  function notify(text, reload = false) {
    set({ text, id: route.id });
    if (reload) refresh((v) => v + 1);
  }
  return (
    <div className={"estHome" + (!route.id ? " folded" : "")}>
      <ScopedHome
        key={version}
        {...props}
        authenticated
        module="est"
        t={t}
        homeConfig={{
          ...homeConfig,
          text: t,
          headerMenu: hasPath("/admin/rate-analyses") && (
            <button
              onClick={() => go("/admin/rate-analyses", "All", "", scope)}
            >
              {t("Rate analysis")}
            </button>
          ),
          renderTitle: (row) => <Title row={row} t={t} />,
          nextStep: (r) => t(r.nextStep),
          extraFacts: (r) => (
            <>
              {r.sellingPaise != null && (
                <p className="estAmount">
                  {t("Selling value")} <strong>{money(r.sellingPaise)}</strong>{" "}
                  · {t("Margin")} {r.margin}%
                </p>
              )}
              {(r.stale > 0 || r.unpriced > 0) && (
                <p>
                  {t("Not priced")} {r.unpriced} · {t("Out of date")} {r.stale}
                </p>
              )}
            </>
          ),
          actions: (row) => (
            <>
              <Actions key={row.id} {...{ row, t, actor, notify }} />
              {notice?.id === route.id && notice && (
                <span role="status">{t(notice.text)}</span>
              )}
            </>
          ),
          sidebar: (data) => <Sidebar {...{ data, t, go, scope, actor }} />,
        }}
      />
    </div>
  );
}

export default function EstHomePage(props) {
  return (
    <>
      <HomeBody {...props} />
      {!props.route.id && (
        <BudgetCompare module="est" scope={props.scope} actor={props.actor} />
      )}
    </>
  );
}
