import { useEffect, useRef, useState } from "react";
import { ApprovalProtocol } from "../../../platform/workdesk/ApprovalProtocol";
import { BudgetCompare } from "../../../platform/workdesk/BudgetCompare";
import { ScopedHome } from "../../../platform/workdesk/ScopedHome";
import { cash } from "../../../../shared/rupees";
import { fieldLabels, showValue } from "../../../../shared/finance";
import { finText } from "../words";
import { homeConfig } from "./homeConfig";
import "../finance.css";
// The page draws a detail beside the list and one inside it, and hides one of
// them. Only the visible one loads the approval.
function WhenVisible({ children }) {
  const box = useRef(null),
    [seen, set] = useState(false);
  useEffect(() => {
    const watch = new ResizeObserver(() => set(!!box.current?.offsetParent));
    watch.observe(box.current);
    return () => watch.disconnect();
  }, []);
  return (
    <div ref={box} className="finOnce">
      {seen && children}
    </div>
  );
}
function Detail({ row, t, language, reload }) {
  return (
    <>
      {row.remark && (
        <p>
          <b>{t("Remark")}</b> · {row.remark}
        </p>
      )}
      {row.withdrawReason && (
        <p>
          <b>{t("Withdrawn because")}</b> · {row.withdrawReason}
        </p>
      )}
      {row.changes.length > 0 && (
        <details className="finChanges" open={row.changes.length < 9}>
          <summary>
            {t("Change requested")} · {row.changes.length}
          </summary>
          <dl>
            {row.changes.map((c) => (
              <div key={c.key + c.field}>
                <dt>
                  {c.key} · {t(fieldLabels[c.field] ?? c.field)}
                </dt>
                <dd>
                  {t(showValue(c.old))} → <b>{t(showValue(c.new))}</b>
                </dd>
              </div>
            ))}
          </dl>
        </details>
      )}
      {row.docType && (
        <WhenVisible>
          <ApprovalProtocol
            docType={row.docType}
            docId={row.docId}
            language={language}
            onChange={reload}
          />
        </WhenVisible>
      )}
    </>
  );
}
function Checklist({ lines, t }) {
  return (
    <section className="panel padBox finReady" aria-label={t("Ready to post")}>
      <h2>{t("Ready to post")}</h2>
      <ul>
        {lines.map((l) => (
          <li key={l.key} data-state={l.state}>
            <span>
              {t(l.label)}
              {l.project && <small className="muted"> · {l.project}</small>}
            </span>
            <b>
              {l.state === "ok" && "✓ "}
              {t(l.word)}
              {l.count != null && " · " + l.count}
            </b>
          </li>
        ))}
      </ul>
    </section>
  );
}
function HeadChart({ chart, projects, t }) {
  if (!chart) return null;
  const names = chart.projects.map(
      (code) => projects.find((p) => p.code === code)?.name ?? code,
    ),
    max = Math.max(1, ...chart.data.flatMap((row) => row.slice(1)));
  return (
    <div className="panel padBox setupChart">
      <h2>{t(chart.titleKey)}</h2>
      {names.length > 1 && (
        <span className="chartKey">
          {names.map((name, i) => (
            <span key={name} className={"series" + (i % 2)}>
              {name}
            </span>
          ))}
        </span>
      )}
      {chart.data.map(([label, ...values]) => (
        <div className="metric" key={label}>
          {t(label)}
          <div>
            {values.map(
              (v, i) =>
                v != null && (
                  <div key={names[i]} className={"series" + (i % 2)}>
                    <span style={{ width: (55 * v) / max + "%" }} />
                    <span className="finBar" title={cash(v)}>
                      ₹{(v / 1e9).toFixed(2)} Cr
                    </span>
                  </div>
                ),
            )}
          </div>
        </div>
      ))}
      {chart.notes.map((n) => (
        <small className="muted" key={n.reference}>
          {n.project} · {n.reference} · {t(n.text)}
        </small>
      ))}
    </div>
  );
}
export default function FinSetupHomePage(props) {
  const { actor, route, scope, hasPath, go } = props,
    t = finText(actor.language),
    [version, reload] = useState(0);
  const actions = homeConfig.proposals.filter(
    (p) => hasPath(p.path) && actor.permissions.includes(p.permission),
  );
  return (
    <div className={"finSetup" + (route.id ? "" : " folded")}>
      <ScopedHome
        key={version}
        {...props}
        authenticated
        module="fin"
        t={t}
        homeConfig={{
          ...homeConfig,
          text: t,
          headerMenu: actions.length > 0 && (
            <div className="chips">
              {actions.map((p) => (
                <button
                  key={p.labelKey}
                  onClick={() => go(p.path, "All", "", scope, p.query)}
                >
                  {t(p.labelKey)}
                </button>
              ))}
            </div>
          ),
          lead: (data) => <Checklist lines={data.checklist} t={t} />,
          extraFacts: (row) => (
            <Detail
              key={row.id}
              {...{ row, t, language: actor.language }}
              reload={() => reload((n) => n + 1)}
            />
          ),
          sidebar: (data) => (
            <HeadChart chart={data.chart} projects={data.projects} t={t} />
          ),
        }}
      />
      {!route.id && <BudgetCompare module="fin" scope={scope} actor={actor} />}
    </div>
  );
}
