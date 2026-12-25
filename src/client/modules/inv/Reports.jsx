import { useState } from "react";
import { reconCreate, reconsPath } from "../../../shared/stores";
import {
  storesReportGroups,
  storesReportsPath,
} from "../../../shared/storesReports";
import { todayIST } from "../../../shared/today";
import { PrintSheet } from "../../platform/print/PrintSheet";
import { paperFile, saveBlob } from "../../platform/print/paperFiles";
import { useServerData } from "../../platform/shell/useNavigation";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { ReportRow } from "../proc/Reports";
import { Shell } from "../proc/parts";
import { storesText } from "./words";
import "../fin/finance.css";
import "../proc/proc.css";
import "./stores.css";
// Every report of Stores. Excel is saved at once. PDF opens its pages first,
// and is saved from there.
export default function Reports({ actor, go, scope, hasPath }) {
  const t = storesText(actor.language),
    phone = usePhone(),
    today = todayIST(),
    projectId = scope || "all",
    [version, refresh] = useState(0),
    [period, set] = useState({ from: today.slice(0, 8) + "01", to: today }),
    [place, choose] = useState(""),
    [open, show] = useState(null),
    [busy, lock] = useState(""),
    [error, fail] = useState(null);
  const { data, error: refused } = useServerData(
    true,
    "inv/reports",
    "",
    {},
    String(version),
    true,
  );
  const title = t("Stores reports"),
    back = () => go("/inv", "All", "", scope);
  if (!data) return <Shell {...{ title, back, t }} error={refused} />;
  const wrong = !period.from || !period.to || period.from > period.to,
    stores = data.stores.filter((s) => !scope || s.project === scope),
    // A store of another project is not chosen any more.
    storeId = stores.some((s) => s.id === place) ? place : "";
  const query = (r, more) => ({
    projectId,
    ...(storeId && { storeId }),
    ...(["period", "card"].includes(r.asks) ? period : {}),
    ...more,
  });
  const nameOf = (r, format) =>
    r.key +
    "-" +
    (r.asks ? period.from + "_" + period.to : today) +
    "." +
    format;
  async function excel(r, more) {
    lock(r.key);
    fail(null);
    try {
      const { blob } = await paperFile("inv/reports/" + r.key, {
        ...query(r, more),
        format: "xlsx",
      });
      saveBlob(blob, nameOf(r, "xlsx"));
      refresh((n) => n + 1);
    } catch (e) {
      fail({ key: r.key, text: e.message });
    } finally {
      lock("");
    }
  }
  const create = hasPath(reconsPath) &&
    actor.permissions.includes(reconCreate) && (
      <button
        type="button"
        className="primary"
        onClick={() => go(reconsPath, "All", "", scope, { q: "new" })}
      >
        {t("Create material reconciliation")}
      </button>
    );
  return (
    <div className="finMaster procPage procReports storesPage">
      <PageHeader
        t={t}
        title={title}
        parent={t("Stores")}
        back={back}
        primary={create || null}
        phoneAction
      />
      <div className="finReportBar">
        <label>
          {t("Store")}
          <select value={storeId} onChange={(e) => choose(e.target.value)}>
            <option value="">{t("All stores")}</option>
            {stores.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        {["from", "to"].map((k) => (
          <label key={k}>
            {t(k === "from" ? "From" : "To")}
            <input
              type="date"
              max={today}
              value={period[k]}
              onChange={(e) => set({ ...period, [k]: e.target.value })}
            />
          </label>
        ))}
        <p className="procNote" role={wrong ? "alert" : undefined}>
          {t(
            wrong
              ? "Check the period"
              : "The period is for the reports marked with Period",
          )}
        </p>
      </div>
      {storesReportGroups
        .map((group) => [group, data.reports.filter((r) => r.group === group)])
        .filter(([, rows]) => rows.length)
        .map(([group, rows]) => (
          <section key={group} className="panel" aria-label={t(group)}>
            <h2>{t(group)}</h2>
            <ul className="finReports">
              {rows.map((r) => (
                <Row
                  key={r.key + projectId}
                  {...{ r, t, projectId, stores, storeId }}
                  disabled={!!busy || wrong}
                  waiting={busy === r.key}
                  error={error?.key === r.key && error.text}
                  excel={(more) => excel(r, more)}
                  pdf={(more) => show({ r, more })}
                />
              ))}
            </ul>
          </section>
        ))}
      {phone && create && <PhoneActionBar t={t}>{create}</PhoneActionBar>}
      {open && (
        <PrintSheet
          path={storesReportsPath.slice(1) + "/" + open.r.key}
          fileName={nameOf(open.r, "pdf")}
          extra={{ ...query(open.r, open.more), format: "pdf" }}
          plain={open.r.asks !== "one"}
          t={t}
          language={actor.language}
          close={() => {
            show(null);
            refresh((n) => n + 1);
          }}
        />
      )}
    </div>
  );
}
function Row({ projectId, stores, storeId, excel, pdf, disabled, ...row }) {
  const { r, t } = row,
    [chosen, choose] = useState(
      /** @type {{ id?: string, storeId?: string, itemId?: string }} */ ({}),
    ),
    at = storeId || chosen.storeId,
    ready =
      r.asks === "one"
        ? chosen.id
        : r.asks === "card"
          ? at && chosen.itemId
          : 1,
    more =
      r.asks === "one"
        ? { id: chosen.id }
        : r.asks === "card"
          ? { storeId: at, itemId: chosen.itemId }
          : undefined;
  return (
    <ReportRow
      {...row}
      disabled={disabled || !ready}
      excel={() => excel(more)}
      pdf={() => pdf(more)}
    >
      {r.asks === "one" && (
        <Paper {...{ r, t, projectId }} choose={(id) => choose({ id })} />
      )}
      {r.asks === "card" && (
        <Card {...{ t, stores, storeId, chosen, choose, at }} />
      )}
    </ReportRow>
  );
}
// The number of a receipt or a slip. The newest ones are offered.
function Paper({ r, t, projectId, choose }) {
  const receipt = r.key === "grn-print",
    { data } = useServerData(
      true,
      receipt ? "inv/grns" : "inv/issues",
      "",
      { projectId, ...(!receipt && { page: "1" }) },
      "",
      true,
    );
  return (
    <>
      <input
        aria-label={t(r.title)}
        placeholder={receipt ? "GRN-0000" : "ISS-0000"}
        list={r.key}
        maxLength={20}
        onChange={(e) => choose(e.target.value.trim().toUpperCase())}
      />
      <datalist id={r.key}>
        {data?.rows.slice(0, 50).map((d) => (
          <option key={d.id} value={d.reference} />
        ))}
      </datalist>
    </>
  );
}
function Card({ t, stores, storeId, chosen, choose, at }) {
  const items = stores.find((s) => s.id === at)?.items ?? [];
  return (
    <span className="storesAsk">
      {!storeId && (
        <select
          aria-label={t("One item card") + " · " + t("Store")}
          value={chosen.storeId ?? ""}
          onChange={(e) => choose({ storeId: e.target.value })}
        >
          <option value="">{t("Choose a store")}</option>
          {stores.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      )}
      <select
        aria-label={t("One item card") + " · " + t("Item")}
        value={chosen.itemId ?? ""}
        onChange={(e) => choose({ ...chosen, itemId: e.target.value })}
      >
        <option value="">{t("Choose an item")}</option>
        {items.map((i) => (
          <option key={i.id} value={i.id}>
            {i.name}
          </option>
        ))}
      </select>
    </span>
  );
}
