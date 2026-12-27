import { DeskSection } from "../../platform/workdesk/DeskParts";
import { History as SectionHistory } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { receiptsPath } from "../../../shared/stores";
import { useServerData } from "../../platform/shell/useNavigation";
import { PageHeader } from "../../platform/workdesk/PageHeader";
import { fullDate } from "../fin/words";
import { Shell, useSend } from "../proc/parts";
import { storesText } from "./words";
import "../fin/finance.css";
import "../proc/proc.css";
import "./stores.css";
const Said = ({ r, t }) =>
  r.by ? (
    <small>
      {r.by} · {fullDate(r.on.slice(0, 10))} · {t(r.reason)}
    </small>
  ) : (
    <small>{t("As the company started")}</small>
  );
// One switch for each material that needs a test.
export default function QualityHold({ actor, go, scope }) {
  const t = storesText(actor.language),
    [chosen, choose] = useState(""),
    [version, refresh] = useState(0),
    [asking, ask] = useState(null);
  const project = scope === "all" || !scope ? chosen : scope,
    { data, error } = useServerData(
      true,
      "inv/quality-hold",
      "",
      project ? { projectId: project } : {},
      String(version),
      true,
    );
  const title = t("Hold until test report"),
    back = () => go(receiptsPath, "All", "", scope);
  if (!data) return <Shell {...{ title, back, error, t }} />;
  const row = (r, name, code, note = "") => (
    <li key={code || "all"}>
      <div>
        <b>{name}</b>
        <button
          type="button"
          role="switch"
          className="storesSwitch"
          aria-checked={r.hold}
          aria-label={name}
          disabled={!data.canEdit}
          onClick={() =>
            ask({
              code,
              name,
              hold: !r.hold,
              held: r.heldLines ?? data.heldLines,
            })
          }
        >
          {t(r.hold ? "On" : "Off")}
        </button>
      </div>
      <Said r={r} t={t} />
      {note && <small>{note}</small>}
    </li>
  );
  return (
    <div className="finMaster procPage storesPage">
      <PageHeader
        t={t}
        title={title}
        parent={t("Goods received")}
        back={back}
        project={
          (scope === "all" || !scope) &&
          data.projects.length > 1 && (
            <select
              className="singleProject"
              aria-label={t("Project")}
              value={data.project}
              onChange={(e) => choose(e.target.value)}
            >
              {data.projects.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.name}
                </option>
              ))}
            </select>
          )
        }
      />
      <ul className="panel procCards">
        {row(
          data.project_rule,
          t("Whole project"),
          "",
          t("Cement and steel stay On unless you switch them Off too"),
        )}
        {data.rows.map((r) =>
          row(
            r,
            r.name,
            r.code,
            r.heldLines > 0
              ? t(
                  `${r.heldLines} ${r.heldLines === 1 ? "line" : "lines"} on hold now`,
                )
              : "",
          ),
        )}
      </ul>
      {data.history.length > 0 && (
        <DeskSection className="panel padBox storesHistory" title={t("Changes")} icon={SectionHistory} initial={false}>
          <ul className="procCards">
            {data.history.map((h) => (
              <li key={h.id}>
                <b>
                  {h.category
                    ? (data.rows.find((r) => r.code === h.category)?.name ??
                      h.category)
                    : t(h.company ? "Company" : "Whole project")}
                  : {t(h.hold ? "On" : "Off")}
                </b>
                <Said r={h} t={t} />
              </li>
            ))}
          </ul>
        </DeskSection>
      )}
      {asking && (
        <Ask
          {...{ asking, data, t }}
          close={() => ask(null)}
          done={() => {
            ask(null);
            refresh((n) => n + 1);
          }}
        />
      )}
    </div>
  );
}
function Ask({ asking, data, close, done, t }) {
  const ref = useRef(null),
    [company, whole] = useState(false),
    [release, set] = useState(false),
    { busy, send, error } = useSend("inv/quality-hold", t);
  useEffect(() => {
    ref.current.showModal();
  }, []);
  const label = asking.name + ": " + t(asking.hold ? "On" : "Off");
  return (
    <dialog ref={ref} className="kitSheet" aria-label={label} onClose={close}>
      <div className="heading">
        <h2>{label}</h2>
        <button
          type="button"
          aria-label={t("Close")}
          onClick={() => ref.current.close()}
        >
          <X size={18} />
        </button>
      </div>
      <form
        className="sheetContents procEnd"
        onSubmit={(e) => {
          e.preventDefault();
          send(
            "",
            "PUT",
            {
              projectId: company ? null : data.project,
              categoryId: asking.code || null,
              hold: asking.hold,
              reason: new FormData(e.currentTarget).get("reason"),
              releaseHeld: release,
            },
            done,
          );
        }}
      >
        <p>{t("Keep it On for cement and steel, and for government work")}</p>
        {!asking.hold && asking.held > 0 && (
          <label className="storesTick">
            <input
              type="checkbox"
              checked={release}
              onChange={(e) => set(e.target.checked)}
            />
            {t(
              `${asking.held} ${asking.held === 1 ? "line is" : "lines are"} on hold now. Release them as No test report?`,
            )}
          </label>
        )}
        {data.canCompany && (
          <label className="storesTick">
            <input
              type="checkbox"
              checked={company}
              onChange={(e) => whole(e.target.checked)}
            />
            {t("For the whole company")}
          </label>
        )}
        <label>
          {t("Reason")}
          <textarea
            name="reason"
            rows={2}
            required
            minLength={10}
            maxLength={500}
          />
        </label>
        {error}
        <button className="primary" disabled={busy}>
          {t("Save")}
        </button>
      </form>
    </dialog>
  );
}
