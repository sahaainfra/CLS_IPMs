import { DeskTabs } from "../../platform/workdesk/DeskParts";
import { PageHeader } from "../../platform/workdesk/PageHeader";
import { useState } from "react";
import { formatField } from "../../../shared/payPages";
import { useServerData } from "../../platform/shell/useNavigation";
import { ProofSheet } from "../hr/Employees";
import "../updates/updates.css";
import "./pay.css";
export function MissingAccounts({ actor, route, t, go }) {
  const [target, open] = useState(null),
    [count, refresh] = useState(0),
    [queued, queue] = useState(false);
  const { data, error } = useServerData(
    actor.userId,
    "pay/no-bank",
    route.project || "all",
    undefined,
    String(count),
  );
  const retry = () => refresh((n) => n + 1);
  return (
    <section className="updates payBook bankList">
      <PageHeader t={t} parent={t("Payroll")} back={()=>go("/pay/home","All","",route.project)}
        title={<>{t("No bank account")} · {data?.total ?? "…"}</>} />
      {queued && <p role="status">{t("Queued for upload")}</p>}
      {error ? (
        <button onClick={retry}>{t("Try again")}</button>
      ) : !data ? (
        <div className="setupLoading" role="status">
          <div className="panel" />
        </div>
      ) : !data.rows.length ? (
        t("No records")
      ) : (
        <div className="tiles">
          {data.rows.map((r) => (
            <article key={r.project + r.code} className="panel stack">
              <div className="stack">
                <b>{r.name}</b>
                <strong>{t(r.status)}</strong>
              </div>
              <small>
                {r.code} · {r.project}
              </small>
              <div className="band">
                <b>{formatField("money", r.netPaise)}</b>
                {t(r.mode)}
              </div>
              {r.canOpen && (
                <button
                  onClick={() =>
                    go(
                      r.staff
                        ? "/hr/employees/employee"
                        : "/labour/workers/worker",
                      "All",
                      r.code,
                      r.project,
                      { tab: "bank" },
                    )
                  }
                >
                  {t("Add bank details")}
                </button>
              )}
              {r.canPhoto && (
                <button
                  className="primary"
                  onClick={() => open({ person: r, type: "BANK_PROOF" })}
                >
                  {t("Photo of passbook")}
                </button>
              )}
              {r.cashDraft && (
                <button
                  onClick={() =>
                    go(
                      "/payroll/" + r.cashDraft.kind,
                      "All",
                      r.cashDraft.id,
                      r.project,
                      { tab: "cash" },
                    )
                  }
                >
                  {t("Pay in cash")}
                </button>
              )}
            </article>
          ))}
        </div>
      )}
      {target && (
        <ProofSheet
          {...{ actor, t, target, language: actor.language, refresh: retry }}
          close={(q) => {
            open(null);
            queue(q);
          }}
        />
      )}
    </section>
  );
}
export function Warnings({ r, t }) {
  const [group, select] = useState(""),
    [n, retry] = useState(0);
  const { data, error } = useServerData(
    r.id,
    "pay/runs/" + r.id + "/warnings",
    r.project_id,
    { group },
    String(n),
  );
  if (error)
    return <button onClick={() => retry(n + 1)}>{t("Try again")}</button>;
  if (!data)
    return (
      <div role="status" className="setupLoading">
        {t("Loading")}
      </div>
    );
  return (
    <div className="payWarnings stack">
      <b>
        {t("Check")} · {data.total}
      </b>
      <DeskTabs>
        {data.groups.map((g) => (
          <button
            key={g.code}
            aria-pressed={group === g.code}
            onClick={() => select(group === g.code ? "" : g.code)}
          >
            {t(g.label)} · {g.count}
          </button>
        ))}
      </DeskTabs>
      {data.rows.map((x) => (
        <small key={x.code}>
          {x.employee} · {t(x.message)}
        </small>
      ))}
    </div>
  );
}
