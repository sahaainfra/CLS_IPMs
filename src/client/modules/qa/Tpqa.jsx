// The third-party quality agency of the client: its visits with its own samples, its
// findings, our action, and the word "Payment may be held" while a serious one is late.
import { useState } from "react";
import { ClipboardList, Plus, ShieldCheck } from "lucide-react";
import { findingSeverities, tpqaPath } from "../../../shared/qaContract";
import { fullDate } from "../../../shared/longDate";
import { shortDay } from "./rfiParts";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { ContractTabs, DecisionForm, ProjectPick, Wait } from "./contractParts";
import { EntryForm, FilePick, uploadAll } from "./testParts";
import { qaText } from "./words";
const empty = (v) => (v ? v : undefined);
const FindingFields = ({ t, n = "" }) => (
  <>
    <label>
      {t("What the agency found")}
      <textarea name={"finding" + n} rows={2} required maxLength={1000} />
    </label>
    <label>
      {t("Place")}
      <input name={"place" + n} maxLength={200} />
    </label>
    <div className="sitePair">
      <label>
        {t("Severity")}
        <select name={"severity" + n} required defaultValue="MINOR">
          {Object.entries(findingSeverities).map(([k, v]) => (
            <option key={k} value={k}>
              {t(v)}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t("To put right by")}
        <input name={"dueOn" + n} type="date" required />
      </label>
    </div>
  </>
);
const findingOf = (v, n = "") => ({
  finding: v["finding" + n],
  place: empty(v["place" + n]),
  severity: v["severity" + n],
  dueOn: v["dueOn" + n],
});
// How many parts of one kind the form holds now.
function Parts({ list, set, add, legend, t, children }) {
  return (
    <>
      {list.map((n) => (
        <fieldset key={n} className="contractPart">
          <legend>{legend}</legend>
          {children(n)}
          <button type="button" onClick={() => set(list.filter((x) => x !== n))}>
            {t("Remove")}
          </button>
        </fieldset>
      ))}
      <button type="button" className="contractAdd" onClick={() => set([...list, (list.at(-1) ?? 0) + 1])}>
        <Plus size={15} aria-hidden="true" />
        {add}
      </button>
    </>
  );
}
function VisitForm({ projects, project, day, ...props }) {
  const { t } = props,
    [code, pick] = useState(projects.some((p) => p.code === project) ? project : projects[0].code),
    [found, setFound] = useState([]),
    [samples, setSamples] = useState([]),
    own = projects.find((p) => p.code === code);
  return (
    <EntryForm
      {...props}
      wide
      title={t("Record a visit")}
      save={(v, send) =>
        send("qa/tpqa/visits", {
          projectId: code,
          visitedOn: v.visitedOn,
          agency: v.agency,
          people: v.people,
          checked: v.checked,
          samples: samples.map((n) => ({ number: v["number" + n], what: v["what" + n], element: empty(v["element" + n]) })),
          findings: found.map((n) => findingOf(v, n)),
        })
      }
    >
      {projects.length > 1 && <ProjectPick {...{ projects, t }} value={code} change={pick} />}
      <div className="sitePair">
        <label>
          {t("Date of the visit")}
          <input name="visitedOn" type="date" required max={day} defaultValue={day} />
        </label>
        <label>
          {t("Agency")}
          <input name="agency" required maxLength={200} key={code} defaultValue={own.agency ?? ""} />
        </label>
      </div>
      <label>
        {t("Who came")}
        <input name="people" required maxLength={300} />
      </label>
      <label>
        {t("What they checked")}
        <textarea name="checked" rows={2} required maxLength={1000} />
      </label>
      <Parts list={samples} set={setSamples} add={t("Add a sample of the agency")} legend={t("Sample of the agency")} t={t}>
        {(n) => (
          <>
            <div className="sitePair">
              <label>
                {t("Number of the agency")}
                <input name={"number" + n} required maxLength={60} />
              </label>
              <label>
                {t("What was sampled")}
                <input name={"what" + n} required maxLength={200} />
              </label>
            </div>
            <label>
              {t("Element or lot")}
              <input name={"element" + n} maxLength={200} />
            </label>
          </>
        )}
      </Parts>
      <Parts list={found} set={setFound} add={t("Add a finding")} legend={t("Finding")} t={t}>
        {(n) => <FindingFields t={t} n={n} />}
      </Parts>
    </EntryForm>
  );
}
function ActionForm({ f, actor, ...props }) {
  const { t } = props,
    [files, setFiles] = useState([]);
  return (
    <EntryForm
      {...props}
      title={t("Record the action")}
      save={async (v, send) => {
        if (!files.length) throw Error("Add a photo of the work after it");
        return send(`qa/tpqa/findings/${f.id}/action`, { version: f.version, action: v.action, photoIds: await uploadAll(actor, files) });
      }}
    >
      <p>
        <b>{f.reference}</b> · {f.finding}
      </p>
      <label>
        {t("What was done")}
        <textarea name="action" rows={3} required minLength={10} maxLength={1000} />
      </label>
      <FilePick {...{ actor, files, t }} projectId={f.projectId} change={setFiles} label="Photos after the work" />
    </EntryForm>
  );
}
function Finding({ f, act, t }) {
  return (
    <li data-finding={f.reference}>
      <div className="contractRule">
        <span>
          <small>{[f.reference, t(findingSeverities[f.severity]), t("To put right by") + " " + fullDate(f.dueOn), f.ncrNo].filter(Boolean).join(" · ")}</small>
          <b>{f.finding}</b>
          <small>{[f.place, f.action, f.actedBy, f.closedBy && t("Closed by") + " " + f.closedBy].filter(Boolean).join(" · ")}</small>
          {f.sentBack && f.state === "OPEN" && (
            <small>
              {t("Sent back")}: {f.sentBack}
            </small>
          )}
        </span>
        <span className="siteState" data-tone={f.held ? "bad" : f.state === "CLOSED" ? "good" : f.late ? "warn" : undefined}>
          {t(f.held ?? (f.late ? "Late" : f.stateWord))}
        </span>
      </div>
      {f.photos.length > 0 && (
        <div className="sitePhotos">
          {f.photos.map((p) => (
            <a key={p.id} className="qaPhoto" href={p.url} target="_blank" rel="noreferrer">
              <img src={p.preview} alt={t("Photos after the work")} />
            </a>
          ))}
        </div>
      )}
      {(f.canAct || f.canClose || f.canRaise) && (
        <div className="siteButtons">
          {f.canAct && (
            <button type="button" onClick={() => act({ action: f })}>
              {t("Record the action")}
            </button>
          )}
          {f.canClose && (
            <>
              <button type="button" onClick={() => act({ close: f, ok: true })}>
                {t("Close the finding")}
              </button>
              <button type="button" onClick={() => act({ close: f, ok: false })}>
                {t("Send back")}
              </button>
            </>
          )}
          {f.canRaise && (
            <button type="button" onClick={() => act({ ncr: f })}>
              {t("Raise an NCR")}
            </button>
          )}
        </div>
      )}
    </li>
  );
}
export default function Tpqa({ actor, go, scope, hasPath }) {
  const t = qaText(actor.language),
    phone = usePhone(699),
    project = scope || "all",
    [version, bump] = useState(0),
    [start, move] = useState(0),
    [doing, act] = useState(null),
    { data, error } = useServerData(true, "qa/tpqa/visits", "", { projectId: project, offset: start }, String(version), true),
    makers = data?.projects.filter((p) => p.canRecord) ?? [],
    today = new Date(Date.now() + 19800000).toISOString().slice(0, 10),
    shared = {
      t,
      actor,
      close: () => act(null),
      done: () => {
        act(null);
        bump((n) => n + 1);
      },
    },
    button = makers.length > 0 && (
      <button type="button" className="primary" onClick={() => act({ visit: true })}>
        {t("Record a visit")}
      </button>
    );
  return (
    <div className="sitePage qaTests qaContract">
      <PageHeader title={t("Third-party quality (TPQA)")} parent={t("Quality")} glyph={<ShieldCheck />} primary={button || null} phoneAction t={t} back={() => go("/home", "All", "", scope)} />
      <div className="siteScroll siteList">
        <ContractTabs path={tpqaPath} {...{ go, scope, hasPath, t }} />
        {!data ? (
          <Wait error={error} t={t} />
        ) : (
          <div className="siteList">
            <section className="siteCard" data-agency>
              <DeskSection title={t("Agency of the contract")} icon={ShieldCheck}>
                <ul className="siteLevels">
                  {data.projects.map((p) => (
                    <li key={p.code} data-project={p.code}>
                      <span>
                        {p.name}
                        <small>{[p.engaged ? (p.agency ?? t("The name is not entered yet")) : null, p.note].filter(Boolean).join(" · ")}</small>
                        {p.held.length > 0 && <small>{p.held.join(", ")}</small>}
                      </span>
                      <span className="siteState" data-tone={p.held.length ? "bad" : undefined}>
                        {t(p.held.length ? "Payment may be held" : p.engaged ? "Engaged" : "Not engaged")}
                      </span>
                    </li>
                  ))}
                </ul>
              </DeskSection>
            </section>
            {data.rows.map((v) => (
              <section key={v.id} className="siteCard" data-visit={v.reference}>
                <DeskSection title={v.reference} icon={ClipboardList} summary={shortDay(v.visitedOn)} count={v.findings.length}>
                  <p className="siteNote">
                    {v.projectId} · {v.agency} · {v.people}. {v.checked}
                  </p>
                  {v.samples.length > 0 && (
                    <p className="siteNote">
                      {t("Samples of the agency")}: {v.samples.map((s) => [s.number, s.what, s.lot ?? s.element].filter(Boolean).join(", ")).join("; ")}
                    </p>
                  )}
                  {v.findings.length > 0 ? (
                    <ul className="contractRules">
                      {v.findings.map((f) => (
                        <Finding key={f.id} {...{ f, act, t }} />
                      ))}
                    </ul>
                  ) : (
                    <p className="siteNote">{t("No findings")}</p>
                  )}
                  {makers.some((p) => p.code === v.projectId) && (
                    <div className="siteButtons">
                      <button type="button" onClick={() => act({ finding: v })}>
                        <Plus size={15} aria-hidden="true" />
                        {t("Add a finding")}
                      </button>
                    </div>
                  )}
                </DeskSection>
              </section>
            ))}
            {!data.rows.length && (
              <section className="siteCard">
                <p className="siteNote" role="status">
                  {t("No visit of an agency is recorded")}
                </p>
              </section>
            )}
            {(start > 0 || data.total > start + data.limit) && (
              <div className="siteActs">
                <button type="button" disabled={!start} onClick={() => move(start - data.limit)}>
                  {t("Previous")}
                </button>
                <button type="button" disabled={start + data.limit >= data.total} onClick={() => move(start + data.limit)}>
                  {t("Next")}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
      {phone && button && <PhoneActionBar t={t}>{button}</PhoneActionBar>}
      {doing?.visit && <VisitForm {...shared} projects={makers} project={project} day={today} />}
      {doing?.finding && (
        <EntryForm {...shared} title={t("Add a finding")} save={(v, send) => send("qa/tpqa/findings", { visitId: doing.finding.id, ...findingOf(v) })}>
          <FindingFields t={t} />
        </EntryForm>
      )}
      {doing?.action && <ActionForm {...shared} f={doing.action} />}
      {doing?.close && (
        <DecisionForm
          {...shared}
          ok={doing.ok}
          yes="Close the finding"
          title={doing.close.reference}
          note={<p>{doing.close.action}</p>}
          save={(b, send) => send(`qa/tpqa/findings/${doing.close.id}/close`, { version: doing.close.version, ok: b.ok, note: b.note })}
        />
      )}
      {doing?.ncr && (
        <EntryForm {...shared} title={t("Raise an NCR")} press="Raise an NCR" save={(_, send) => send(`qa/tpqa/findings/${doing.ncr.id}/ncr`, { version: doing.ncr.version })}>
          <p>
            <b>{doing.ncr.reference}</b> · {doing.ncr.finding}
          </p>
        </EntryForm>
      )}
    </div>
  );
}
