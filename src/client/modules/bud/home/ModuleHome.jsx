import { usePhone } from "../../../platform/workdesk/PageHeader";
import {useWords} from "../../../platform/LanguagePicker.jsx";
import { FigureTile } from "../../../platform/workdesk/HomeWidgets";
import { PageHeader } from "../../../platform/workdesk/PageHeader";
import { useState } from "react";
import { api } from "../../../platform/api/client";
import { useModuleHome } from "../../../platform/workdesk/useModuleHome";
import { StepBar } from "../../../platform/workdesk/StepBar";
import { WorkList } from "../../../platform/workdesk/WorkList";
import { Overview } from "../../updates/Dashboard";
import { Pending, Chain, translate } from "../common";
import { currency, value, marginWord } from "./homeConfig";
import { Charts } from "./Charts";
import "../../../platform/workdesk/dashboard.css";
import { todayIST } from "../../../../shared/today.js";
function Detail({ row, t, go, retry }) {
  const [comment, set] = useState(""),
    [error, fail] = useState(""),
    [busy, lock] = useState(false);
  const p = row.protocol;
  async function act(action) {
    lock(true);
    try {
      await api("workflow/tasks/" + p.taskId + "/act", {
        method: "POST",
        body: { action, comment },
      });
      retry();
    } catch (e) {
      fail(e.message || "Try again");
    } finally {
      lock(false);
    }
  }
  const open = (q) => go("/bud/budgets", "All", row.docId, row.project, { q });
  return (
    <article className="panel padBox detail">
      <b className={"status " + row.status}>{row.label}</b>
      <h2>{row.title}</h2>
      <p>
        {row.project} · {row.reference} · {currency(row.amountPaise)}
      </p>
      <p>
        {t("Owner")} · {row.owner || "—"} · {t("Due")} · {row.date}
      </p>
      <StepBar steps={row.stepBar.steps.map(t)} current={row.stepBar.at} />
      {row.reason && <p>{row.reason}</p>}
      <Chain protocol={p} t={t} />
      {p?.canAct?.length > 0 && (
        <label>
          {t("Remark")}
          <input value={comment} onChange={(e) => set(e.target.value)} />
        </label>
      )}
      <div className="chips">
        <button onClick={() => open("")}>{t("Open")}</button>
        {p?.canAct?.includes("approve") && (
          <button
            disabled={busy}
            className="primary"
            onClick={() => act("approve")}
          >
            {t("Approve")}
          </button>
        )}
        {p?.canAct?.includes("return") && (
          <button
            disabled={busy || comment.trim().length < 5}
            onClick={() => act("return")}
          >
            {t("Send back")}
          </button>
        )}
        {row.revision > 0 && (
          <button onClick={() => open("compare")}>
            {t("Compare versions")}
          </button>
        )}
      </div>
      {error && (
        <p role="alert">
          {error} · {t("Try again")}
        </p>
      )}
    </article>
  );
}
// Budget requires different chips and a decision panel, using the shared workdesk components.
export function ModuleHome({ config, actor, scope, go, route }) {
  const phone = usePhone();
  const word = useWords();
  const { data, error, offline, retry } = useModuleHome("bud", scope);
  const [chip, filter] = useState("All"),
    [id, select] = useState(route.id);
  const t = translate(actor.language);
  if (!data) return <Pending error={error || offline} retry={retry} t={t} />;
  const rows = data.work
    .filter((r) => chip === "All" || r.status === chip)
    .map((r) => config.rowToItem(r, t));
  const row = rows.find((r) => r.id === id) || (!id ? rows[0] : null);
  const detail = row && <Detail key={row.id} {...{ row, t, go, retry }} />;
  const overview = {
    data: {
      ...data,
      chart: {
        ...data.chart,
        data: data.chart.data.map(([label, ...numbers]) => [
          t(label),
          ...numbers.map((n) => value("cost", n)),
        ]),
      },
    },
    config: { ...config, text: t },
    route: { ...route, project: scope, chip },
  };
  return (
    <div className="budPage budHome stack">
      <PageHeader title={t(config.titleKey)} parent={t("Home")} back={()=>go("/home")} t={t}/>

      <div className="stats">
        {config.tiles.map(({ key, labelKey }) => {
          const item = data.tiles.find((r) => r.key === key);
          return (
            item && (
              <FigureTile label={t(labelKey)} phoneLabel={key === "gst" ? t("Sales incl. GST") : undefined} value={value(key,item.value)} paise={key==="waiting"?null:item.value}
                key={key}
                onClick={() => go("/bud/budgets", "All", "", scope, { q: key })}
              >
                {key === "margin" && data.pct != null && (
                  <small className={data.warning ? "below" : "above"}>
                    {data.pct.toFixed(2)} %
                    {phone ? <span style={{ display: "block" }}>{t(data.warning ? "Under target" : "Over target")}</span> : " · " + t(marginWord(data.warning))}
                  </small>
                )}
                {item.compare && (
                  <small>
                    {t(item.compare.word)}{" "}
                    {value(key, Math.abs(item.compare.change))}
                  </small>
                )}
              </FigureTile>
            )
          );
        })}
      </div>

      <div className="columns" role="region" aria-label={t("Work list")}>
        <WorkList
          dashboard={data}
          filtered
          chipOptions={config.chips}
          {...{ t, rows, chip, detail }}
          filter={(k) => {
            filter(k);
            select("");
          }}
          selected={id || ""}
          select={(v) => select(v === id ? "" : v)}
        />
        <div>
          <div className="sideDetail">{detail}</div>
        </div>
      </div>
      {data.stats
        .filter((s) => s.revision)
        .map((s) => (
          <p key={s.project} className="budRev">
            {s.project} · {t("Rev")} {s.revision.revision} {t("waiting")} ·{" "}
            {value("cost", s.revision.total)}, {s.revision.pct.toFixed(2)} %
          </p>
        ))}
      <section className="panel padBox">
        {word("Planning, material allocation and procurement use")}{" "}
        {data.stats
          .map((s) =>
            s.live
              ? s.project +
                " · " +
                s.live.reference +
                " Rev " +
                s.live.revision +
                " in force"
              : s.project + " · No approved budget",
          )
          .join(", ")}
        <p>
          {word("Waiting with you ·")} {data.mine} ·{" "}
          <span className="missing">
            {word("Blocked checks ·")}{" "}
            {data.stats.reduce((n, s) => n + s.blocked, 0) || "—"}
          </span>
        </p>
        <div className="chips">
          {data.stats.map(
            (s) =>
              s.live?.canAmend && (
                <button
                  key={s.project}
                  onClick={() => go("/bud/budget", "All", s.live.id, s.project)}
                >
                  {s.project} ·{" "}
                  {s.revision
                    ? "Continue Rev " + s.revision.revision
                    : "Revise budget"}
                </button>
              ),
          )}
          <button onClick={() => go("/bud/reports", "All", "", scope)}>
            {t("Budget reports")}
          </button>
        </div>
      </section>
      {!!data.notices?.length && (
        <details className="panel padBox">
          <summary>
            {t("Budget notifications")} · {data.notices.length}
          </summary>
          <div className="stack">
            {data.notices.map((n, i) => (
              <button
                key={i}
                onClick={() =>
                  go(
                    n.kind === "BUDGET" ? "/bud/budget" : "/bud/change",
                    "All",
                    n.id,
                    n.project,
                    { q: "approvals" },
                  )
                }
              >
                {n.project} · {todayIST(n.at)} · {n.text}
              </button>
            ))}
          </div>
        </details>
      )}
      <div className="budActions">
        {config.actions.map(
          ([name, path, allow], i) =>
            data[allow] && (
              <button
                className={i ? "" : "primary"}
                key={path}
                onClick={() => go(path, "All", "", scope)}
              >
                {t(name)}
              </button>
            ),
        )}
      </div>
      <Overview {...overview} top />
      <p>{t(config.subtitleKey)}</p>
      <Charts data={data} t={t} />
      <Overview {...overview} />
      <small className="muted">
        {t("As of")}{" "}
        {new Date(data.asOf).toLocaleString("en-IN", {
          timeZone: "Asia/Kolkata",
        })}{" "}
        {word("IST")}
      </small>
    </div>
  );
}
