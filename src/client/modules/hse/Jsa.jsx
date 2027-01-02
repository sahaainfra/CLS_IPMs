// The job safety analysis (JSA) of a task: its steps with what is done against each danger,
// its drawings and its crew. It is made from a work item, released by the Safety Engineer,
// and read to the crew on the phone.
import { useState } from "react";
import { ClipboardList, HardHat, ListChecks, ListOrdered } from "lucide-react";
import { briefWays, hiraPath, jsaPath } from "../../../shared/hseRisk";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection, RecordLink } from "../../platform/workdesk/DeskParts";
import { DrawingRefChips } from "../../platform/workdesk/DrawingRefPicker";
import { ProjectPick, Wait } from "../qa/contractParts";
import { EntryForm } from "../qa/testParts";
import { Facts, shortDay } from "../site/deskParts";
import JsaBrief from "./JsaBrief";
import { keyed, MoreRows, PaperPage, PaperWord, stepFacts, TypeChips } from "./riskParts";
import { hour, indiaDay } from "./workerParts";
const Row = ({ x, t }) => (
  <span>
    <small>{`${x.projectId} · ${x.reference}`}</small>
    <b>{x.title}</b>
    <small>{[x.location, x.highRisk && t("High risk")].filter(Boolean).join(" · ")}</small>
  </span>
);
// Ready, or why this worker may not go on a permit.
export const WorkerWord = ({ w, t }) => (
  <span className="siteState" data-tone={w.words.length ? "bad" : "good"}>
    {w.words.length ? t(w.words[0]) : t("Induction valid")}
  </span>
);
const nameLine = (w) => [w.code, w.name].filter(Boolean).join(" · ");
function Paper({ d, go, actor, buttons, t }) {
  return (
    <>
      <section className="siteCard">
        <DeskSection title={d.reference} icon={ClipboardList} summary={d.projectId}>
          <div className="siteHead">
            <h3>{d.title}</h3>
            <PaperWord x={d} released t={t} />
          </div>
          {d.drawings.length > 0 && <DrawingRefChips refs={d.drawings} actor={actor} />}
          <Facts
            rows={[
              [t("Work"), [d.workItem?.reference, d.activity?.title].filter(Boolean).join(" · ") || null],
              [t("Place"), d.location],
              [t("WBS code"), d.wbsCode],
              [
                "HIRA",
                <span key="h" className="riskLink">
                  <RecordLink icon={ListChecks} onOpen={() => go(hiraPath, "All", d.hira.id, d.projectId)}>
                    {d.hira.reference}
                  </RecordLink>
                  <small>{d.hira.title}</small>
                </span>,
              ],
              [t("Permits needed"), <TypeChips key="p" types={d.permitTypes} t={t} />],
              [t("Method statement"), d.method && `${d.method.reference} Rev ${d.method.revision} · ${d.method.title}`],
              ...stepFacts(d, t),
            ]}
          />
          {d.hira.replaced && (
            <p className="siteWarn" role="note">
              {t("The HIRA has a newer revision. Make a new JSA for the next work.")}
            </p>
          )}
          {d.sentBack && d.state === "DRAFT" && (
            <p className="siteWarn" role="note">
              <b>{t("Sent back")}</b> · {d.sentBack}
            </p>
          )}
          {buttons}
        </DeskSection>
      </section>
      <section className="siteCard" data-steps={d.steps.length}>
        <DeskSection title={t("Steps")} icon={ListOrdered} count={d.steps.length}>
          <ol className="riskList riskSteps">
            {d.steps.map((s, n) => (
              <li key={n}>
                <div>
                  <b>{s.step}</b>
                  <p>{s.controls}</p>
                  {s.own && <small>{t("Added for this site")}</small>}
                </div>
              </li>
            ))}
          </ol>
        </DeskSection>
      </section>
      <section className="siteCard" data-crew={d.crew.length} data-signed={d.signed}>
        <DeskSection title={t("Crew")} icon={HardHat} count={`${d.signed}/${d.crew.length}`}>
          {!d.crew.length && <p className="siteNote">{t("No worker is named yet")}</p>}
          <ul className="siteRows">
            {d.crew.map((w) => (
              <li key={w.id} className="hseRow" data-worker={w.code}>
                <span>
                  <b>{nameLine(w)}</b>
                  <small>
                    {[t(w.trade), w.briefedAt && `${t("Briefed")} ${shortDay(indiaDay(w.briefedAt))}, ${hour(w.briefedAt)} · ${t(briefWays[w.how])}`].filter(Boolean).join(" · ")}
                  </small>
                </span>
                <WorkerWord w={w} t={t} />
              </li>
            ))}
          </ul>
        </DeskSection>
      </section>
    </>
  );
}
// ---------- the form ----------
function PickWork({ project, pick, t }) {
  const [search, find] = useState(""),
    { data, error } = useServerData(!!project, "hse/jsa-work", "", { projectId: project, search }, "", true);
  return (
    <fieldset className="contractPick" data-work={data?.rows.length ?? ""}>
      <legend>{t("For which work")}</legend>
      <input type="search" aria-label={t("Search the work")} placeholder={t("Search the work")} value={search} onChange={(e) => find(e.target.value)} />
      {!data ? (
        <Wait error={error} t={t} />
      ) : !data.rows.length ? (
        <p>{t("No open work with a WBS code")}</p>
      ) : (
        <ul className="siteRows">
          {data.rows.map((w) => (
            <li key={w.id}>
              <button type="button" className="workRow deskRow" data-item={w.reference} disabled={!w.hira} onClick={() => pick(w.id)}>
                <span>
                  <small>{[w.reference, w.location].filter(Boolean).join(" · ")}</small>
                  <b>{w.title}</b>
                </span>
                <span className="siteState" data-tone={w.hira ? undefined : "bad"}>
                  {w.hira ? w.types.join(", ") || t("No permit needed") : t("HIRA missing")}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </fieldset>
  );
}
function Fields({ from, old = null, ...props }) {
  const { t, actor } = props,
    [steps, write] = useState(keyed((old?.steps ?? []).filter((s) => s.own))),
    [crew, name] = useState(new Set(old ? old.crew.map((w) => w.id) : from.crew.filter((w) => w.picked).map((w) => w.id))),
    people = old ? [...old.crew, ...(from?.crew ?? []).filter((w) => !old.crew.some((x) => x.id === w.id))] : from.crew,
    given = old ? old.steps.filter((s) => !s.own) : from.steps,
    drawings = old ? old.drawings : from.drawings;
  return (
    <EntryForm
      {...props}
      wide
      title={old ? t("Change draft") + " · " + old.reference : t("New JSA from work") + " · " + from.workItem}
      press="Save draft"
      save={(v, send) => {
        const body = {
          title: v.title,
          location: v.location,
          methodStatementId: v.method || null,
          steps: steps.map(({ step, controls }) => ({ step, controls })),
          workerIds: [...crew],
        };
        return old
          ? send("hse/jsa/" + old.id, { ...body, version: old.version }, { method: "PUT" })
          : send("hse/jsa", { ...body, projectId: from.projectId, workItemId: from.workItemId });
      }}
    >
      <label>
        {t("Task")}
        <input name="title" required maxLength={200} defaultValue={(old ?? from).title ?? ""} />
      </label>
      <label>
        {t("Place")}
        <input name="location" required maxLength={200} defaultValue={(old ?? from).location ?? ""} />
      </label>
      {drawings.length > 0 && <DrawingRefChips refs={drawings} actor={actor} />}
      {(from?.methods.length > 0 || old?.method) && (
        <label>
          {t("Method statement")}
          <select name="method" defaultValue={old ? (old.method?.id ?? "") : (from.methods.find((m) => m.here)?.id ?? "")}>
            <option value="">{t("None")}</option>
            {(from?.methods ?? [old.method]).map((m) => (
              <option key={m.id} value={m.id}>
                {m.reference} · {m.title}
              </option>
            ))}
          </select>
        </label>
      )}
      <fieldset className="contractPick">
        <legend>
          {t("Steps from the HIRA")} · {(old ?? from).hira.reference}
        </legend>
        <ol className="riskList riskSteps">
          {given.map((s, n) => (
            <li key={n}>
              <div>
                <b>{s.step}</b>
                <p>{s.controls}</p>
              </div>
            </li>
          ))}
        </ol>
      </fieldset>
      <MoreRows rows={steps} change={write} empty={{ step: "", controls: "" }} add="Add a step of this site" legend="Steps of this site" t={t}>
        {(s, set) => (
          <>
            <label>
              {t("Step or danger")}
              <input required maxLength={300} value={s.step} onChange={(e) => set({ step: e.target.value })} />
            </label>
            <label>
              {t("What is done against it")}
              <textarea required rows={2} maxLength={500} value={s.controls} onChange={(e) => set({ controls: e.target.value })} />
            </label>
          </>
        )}
      </MoreRows>
      <fieldset className="contractPick" data-picked={crew.size}>
        <legend>
          {t("Crew")} · {crew.size}
        </legend>
        {from?.labour.length > 0 && (
          <small>
            {t("Daily labour")} {shortDay(from.labour[0].day)}: {from.labour.map((x) => `${t(x.trade)} ${x.count}`).join(", ")}
          </small>
        )}
        {!people.length && <p>{t("No worker of this party is in the register yet")}</p>}
        {people.map((w) => (
          <label key={w.id} className="qaCheck riskWorker">
            <input
              type="checkbox"
              checked={crew.has(w.id)}
              onChange={(e) => {
                const next = new Set(crew);
                if (e.target.checked) next.add(w.id);
                else next.delete(w.id);
                name(next);
              }}
            />
            <span>
              {nameLine(w)} <small>{t(w.trade)}</small>
            </span>
            {w.words.length > 0 && <WorkerWord w={w} t={t} />}
          </label>
        ))}
      </fieldset>
    </EntryForm>
  );
}
function Form({ old = null, projects, project, start = null, ...props }) {
  const { t } = props,
    [code, choose] = useState(start?.projectId ?? (projects.some((p) => p.code === project) ? project : projects[0]?.code)),
    [work, pick] = useState(start?.workItemId ?? ""),
    item = old ? old.workItem?.id : work,
    { data, error } = useServerData(!!item, "hse/jsa-draft", "", { projectId: old?.projectId ?? code, workItemId: item });
  if (old && (!item || error)) return <Fields {...props} old={old} from={null} />;
  if (data) return <Fields {...props} old={old} from={data} />;
  return (
    <EntryForm {...props} wide title={t("New JSA from work")} press="Next" save={() => Promise.reject(Error("Choose the work"))}>
      {projects.length > 1 && !work && <ProjectPick {...{ projects, t }} value={code} change={choose} />}
      {work ? <Wait error={error} t={t} /> : <PickWork project={code} pick={pick} t={t} />}
    </EntryForm>
  );
}
// ?q=brief opens the briefing of one JSA, ?q=new:<work item> the form of that work.
export default function Jsa(props) {
  const { route, go, scope } = props,
    [made, close] = useState(""),
    start = /^new:([\w-]+)$/.exec(route.q ?? "")?.[1];
  if (route.q === "brief" && route.id) return <JsaBrief {...props} />;
  return (
    <PaperPage
      key={start ?? ""}
      {...props}
      path={jsaPath}
      heading="Job safety analysis (JSA)"
      one="JSA"
      newLabel="New JSA from work"
      glyph={<ClipboardList />}
      {...{ Row, Paper, Form }}
      begin={start && made !== start ? { start: { projectId: scope, workItemId: start } } : null}
      begun={() => close(start)}
      more={(d) => [["Brief the crew", d.canBrief && d.signed < Math.max(1, d.crew.length), () => go(jsaPath, "All", d.id, scope, { q: "brief" })]]}
    />
  );
}
