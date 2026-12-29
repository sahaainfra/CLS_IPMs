import { ClipboardList, FileCheck2, CircleHelp, Landmark } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api } from "../../platform/api/client";
import { Overlay } from "../../platform/shell/ShellParts";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { useSend } from "../proc/parts";
import { Lines, noneOf } from "./termParts";
// What a template would fill, line by line, from the server. Nothing is written
// before the person says so, and then only into a draft.
const heading = "Load NIT template",
  words = {
    FILL: "Fills",
    CHANGE: "Changes",
    SAME: "The same already",
    KEPT: "Stays as it is",
    NEEDS_PARTS: "Choose both parts first",
    DIFFERS: "Differs, change it in Step 11",
  },
  tones = { FILL: "good", CHANGE: "wait", NEEDS_PARTS: "wait", DIFFERS: "wait" };
const Word = ({ state, t }) => (
  <span className="billState" data-tone={tones[state]}>
    {t(words[state])}
  </span>
);
// The part whose name says so; the person sees it and may choose another.
function guess(parts) {
  const services = parts.find((p) => /E\s*&\s*M|electric|services/i.test(p.name)),
    civil = parts.find((p) => p !== services && /civil/i.test(p.name));
  return { MAJOR: civil?.id ?? "", MINOR: services?.id ?? "" };
}
export default function LoadTemplate({ d, templates, t, close, done }) {
  const { busy, send, error } = useSend("bill/", t),
    [parts, choose] = useState(() => (d.parts.length > 1 ? guess(d.parts) : {})),
    [plan, show] = useState(null),
    [problem, fail] = useState(""),
    asked = useRef(0),
    template = templates[0],
    chosen = JSON.stringify(parts);
  useEffect(() => {
    const turn = ++asked.current;
    api("bill/terms/load-template", {
      method: "POST",
      body: { contractId: d.contractId, template: template.key, parts: JSON.parse(chosen) },
      key: crypto.randomUUID(),
    }).then(
      (r) => {
        if (turn === asked.current) {
          show(r.plan);
          fail("");
        }
      },
      (e) => turn === asked.current && fail(e.message),
    );
  }, [chosen, d.contractId, template.key]);
  const group = (title, icon, rows, initial, line) =>
    rows.length > 0 && (
      <DeskSection title={t(title)} icon={icon} count={rows.length} initial={initial}>
        <ul className="billValues termPlan">{rows.map(line)}</ul>
      </DeskSection>
    );
  return (
    <Overlay title={heading} close={close} t={t}>
      <form
        className="billForm"
        onSubmit={(e) => {
          e.preventDefault();
          send(
            "terms/load-template",
            "POST",
            { contractId: d.contractId, template: template.key, parts, confirm: true },
            (r) => done({ version: { id: r.id } }, "clauses"),
          );
        }}
      >
        <p>
          <b>{template.name}</b>
          <br />
          <small>{plan?.template.source}</small>
        </p>
        {d.parts.length > 1 && plan && (
          <div className="billPairs">
            {plan.parts.map((p) => (
              <label key={p.key}>
                <span>{t(p.name)}</span>
                <select
                  value={parts[p.key] ?? ""}
                  onChange={(e) => choose({ ...parts, [p.key]: e.target.value })}
                >
                  <option value="">{t("Not in this contract")}</option>
                  {d.parts.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
        )}
        {problem && <p role="alert">{t(problem)}</p>}
        {!plan && !problem && <p role="status">{t("Loading…")}</p>}
        {plan && (
          <div className="termPlans">
            {group("Terms it fills here", FileCheck2, plan.terms, true, (r) => (
              <li key={r.key} data-plan={r.key}>
                <span>
                  <b>{t(r.label)}</b>
                  <small>
                    <Lines kind={r.kind} value={r.value} t={t} />
                  </small>
                </span>
                <Word state={r.state} t={t} />
              </li>
            ))}
            {group("Terms of Step 11, only compared", Landmark, plan.project, false, (r) => (
              <li key={r.key} data-plan={r.key}>
                <span>
                  <b>{t(r.label)}</b>
                  <small>
                    {t("NIT")}: <Lines kind={r.kind} value={r.value} none="Not in contract" t={t} />
                  </small>
                  {r.state === "DIFFERS" && (
                    <small>
                      {t("Contract")}: <Lines kind={r.kind} value={r.now} none={noneOf("PROJECT")} t={t} />
                    </small>
                  )}
                </span>
                <Word state={r.state} t={t} />
              </li>
            ))}
            {group("Clauses", ClipboardList, plan.clauses, false, (r, i) => (
              <li key={i} data-plan={r.no || r.title}>
                <span>
                  <b>{r.no || r.title}</b>
                  <small>{r.rule}</small>
                </span>
                <Word state={r.state} t={t} />
              </li>
            ))}
            {group("Points to raise", CircleHelp, plan.points, false, (r) => (
              <li key={r.item}>
                <span>{r.item}</span>
                <Word state={r.state} t={t} />
              </li>
            ))}
          </div>
        )}
        <p className="billStep">
          {t("It fills a draft. Nothing counts before the approval. The points go to the client as questions of Step 11, not as terms.")}
        </p>
        {error}
        <div className="billActs">
          <button type="button" onClick={close}>
            {t("Close")}
          </button>
          <button className="primary" disabled={busy || !plan}>
            {t("Load into a draft")}
          </button>
        </div>
      </form>
    </Overlay>
  );
}
