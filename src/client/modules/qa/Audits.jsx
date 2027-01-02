// The monthly quality audit: the months with their scores, and one audit with its marks,
// its findings and where its score went.
import { useEffect, useState } from "react";
import { ClipboardList, FileText, ListChecks, Plus, TriangleAlert } from "lucide-react";
import { severities } from "../../../shared/qa";
import { auditsPath, findingKinds, mostMarks } from "../../../shared/qaAdditions";
import { fullDate } from "../../../shared/longDate";
import { PrintSheet } from "../../platform/print/PrintSheet";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { Facts, LinkButton, moment } from "./rfiParts";
import { EntryForm, FilePick, percent, uploadAll, useSend, whole } from "./testParts";
import { qaText } from "./words";
import "./additions.css";
const api = auditsPath.slice(1),
  monthName = (period, lang) =>
    new Date(period + "-15T00:00:00Z").toLocaleDateString({ te: "te-IN", hi: "hi-IN" }[lang] ?? "en-GB", { month: "long", year: "numeric", timeZone: "UTC" }),
  partName = (p, projectId, t) => (p.name ? `${t("Work of")} ${p.name}` : `${t("Site")} ${projectId}`);
const Score = ({ p, t }) => (
  <span className="siteState" data-tone={p.word === "Good" ? "good" : p.word ? "bad" : undefined}>
    {p.scoreBp === null ? t("Not finished") : `${percent(p.scoreBp)} · ${t(p.word)}`}
  </span>
);
const Wait = ({ error, t }) => (error ? <ApiState error={error} t={t} /> : <p role="status">{t("Loading")}</p>);
export default function Audits({ actor, go, route, scope, hasPath }) {
  const t = qaText(actor.language),
    phone = usePhone(),
    project = scope || "all",
    [version, bump] = useState(0),
    [making, make] = useState(null),
    refresh = () => bump((n) => n + 1),
    all = useServerData(!route.id, api, "", { projectId: project }, String(version), true),
    one = useServerData(!!route.id, api + "/" + route.id, "", undefined, String(version), true),
    open = (x) => go(auditsPath, "All", x.id, x.projectId),
    add = !route.id && all.data?.makeIn.length > 0 && (
      <button type="button" className={phone ? "primary" : "siteView"} data-act="new" onClick={() => make({})}>
        <Plus size={16} aria-hidden="true" />
        {t("Start an audit")}
      </button>
    );
  useEffect(() => {
    scrollTo(0, 0);
  }, [route.id]);
  return (
    <div className="sitePage auditPage">
      <PageHeader
        title={route.id ? (one.data?.reference ?? t("Quality audit")) : t("Quality audits")}
        parent={t(route.id ? "Quality audits" : "Quality")}
        glyph={<ClipboardList />}
        t={t}
        back={() => (route.id ? go(auditsPath, "All", "", project) : go("/home", "All", "", scope))}
        primary={!phone ? add || null : null}
      />
      {route.id ? (
        one.data ? (
          <Audit key={one.data.id} x={one.data} {...{ actor, phone, go, hasPath, refresh, t }} />
        ) : (
          <Wait error={one.error} t={t} />
        )
      ) : all.data ? (
        <>
          <div className="siteScroll siteList">
            <List data={all.data} {...{ open, make, t }} />
          </div>
          {phone && add && <PhoneActionBar t={t}>{add}</PhoneActionBar>}
        </>
      ) : (
        <Wait error={all.error} t={t} />
      )}
      {making && (
        <NewAudit
          {...{ t }}
          start={making}
          projects={all.data.makeIn}
          project={making.projectId ?? (project !== "all" ? project : all.data.makeIn.length === 1 ? all.data.makeIn[0] : "")}
          close={() => make(null)}
          done={(x) => {
            make(null);
            open(x);
          }}
        />
      )}
    </div>
  );
}
function List({ data, open, make, t }) {
  const months = [...new Set([...data.missing.map((m) => m.period), ...data.rows.map((r) => r.period)])].sort().reverse();
  return months.map((period) => (
    <section className="siteCard" key={period} data-month={period}>
      <DeskSection title={monthName(period, t.lang)} icon={ClipboardList}>
        <ul className="siteRows">
          {data.missing
            .filter((m) => m.period === period)
            .map((m) => (
              <li key={m.projectId} className="auditFinding" data-missing={m.projectId}>
                <div className="siteHead">
                  <h3>
                    {t("Site")} {m.projectId}
                    <small>
                      {t("Due on")} {fullDate(m.dueOn)}
                    </small>
                  </h3>
                  <span className="siteState" data-tone={m.late ? "bad" : undefined}>
                    {t(m.past ? "Not made" : m.late ? "Late" : "Due")}
                  </span>
                </div>
                {data.makeIn.includes(m.projectId) && (
                  <div className="siteButtons">
                    <LinkButton onClick={() => make({ projectId: m.projectId, period: m.period })}>{t("Start an audit")}</LinkButton>
                  </div>
                )}
              </li>
            ))}
          {data.rows
            .filter((r) => r.period === period)
            .flatMap((r) =>
              r.parts.map((p) => (
                <li key={p.id}>
                  <button type="button" className="workRow sitePick deskRow" data-audit={r.reference} onClick={() => open(r)}>
                    <span>
                      <small>{[r.reference, fullDate(r.auditedOn), !p.name && r.findings > 0 && `${t("Findings")} ${r.findings}, ${t("open")} ${r.open}`].filter(Boolean).join(" · ")}</small>
                      <b>{partName(p, r.projectId, t)}</b>
                    </span>
                    <Score p={p} t={t} />
                  </button>
                </li>
              )),
            )}
        </ul>
      </DeskSection>
    </section>
  ));
}
function NewAudit({ start, projects, project: first, close, done, t }) {
  const [project, choose] = useState(first),
    { data, error } = useServerData(!!project, api + "/draft", "", { projectId: project }, "", false);
  return (
    <EntryForm
      title={t("Start an audit")}
      press="Start"
      {...{ close, done, t }}
      save={(v, send) =>
        send(api, {
          projectId: project,
          auditedOn: v.day,
          ...(start.period && { period: start.period }),
          subcontractorIds: (data?.firms ?? []).filter((f) => v["firm_" + f.id]).map((f) => f.id),
        })
      }
    >
      <label>
        {t("Project")}
        <select required value={project} onChange={(e) => choose(e.target.value)}>
          <option value="">{t("Choose")}</option>
          {projects.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
      </label>
      {error && <p role="alert">{t(error.message ?? error)}</p>}
      {data && (
        <>
          <label>
            {t("Day of the audit")}
            <input name="day" type="date" required max={data.today} defaultValue={data.today} />
          </label>
          {data.firms.length > 0 && (
            <fieldset>
              <legend>{t("Work of these subcontractors too")}</legend>
              <ul className="pourChecks">
                {data.firms.map((f) => (
                  <li key={f.id}>
                    <label>
                      <input type="checkbox" name={"firm_" + f.id} defaultChecked />
                      {f.name}
                    </label>
                  </li>
                ))}
              </ul>
            </fieldset>
          )}
        </>
      )}
    </EntryForm>
  );
}
function Audit({ x, actor, phone, go, hasPath, refresh, t }) {
  const [doing, act] = useState(null),
    [preview, show] = useState(false),
    { busy, run, error } = useSend(t),
    done = () => {
      act(null);
      refresh();
    },
    buttons = [
      x.can.mark && (
        <button
          key="finish"
          type="button"
          className="primary"
          data-act="finish"
          disabled={busy || !x.can.finish}
          onClick={() => run((send) => send(`${api}/${x.id}/finish`, { version: x.version }), refresh)}
        >
          {t("Finish the audit")}
        </button>
      ),
      <button key="pdf" type="button" data-act="pdf" onClick={() => show(true)}>
        <FileText size={16} aria-hidden="true" />
        {t("PDF")}
      </button>,
    ].filter(Boolean);
  return (
    <>
      <div className="siteScroll siteList" data-audit={x.reference}>
        <section className="siteCard">
          <div className="siteHead">
            <h3>
              {monthName(x.period, t.lang)}
              <small>{[x.projectId, fullDate(x.auditedOn), x.by].join(" · ")}</small>
            </h3>
            <span className="siteState" data-tone={x.state === "FINAL" ? "good" : undefined}>
              {t(x.stateWord)}
            </span>
          </div>
          <Facts
            rows={[
              ...x.parts.map((p) => [partName(p, x.projectId, t), <Score key={p.id} p={p} t={t} />]),
              [t("Findings"), x.findings ? `${x.findings}, ${t("open")} ${x.open}` : t("None")],
              [t("Finished"), x.finishedAt && `${moment(x.finishedAt)} · ${x.finishedBy}`],
            ]}
          />
          {error}
          {!phone && <div className="siteButtons">{buttons}</div>}
        </section>
        {x.parts.map((p) => (
          <Part key={p.id} {...{ p, x, act, go, hasPath, t }} />
        ))}
      </div>
      {phone && <PhoneActionBar t={t}>{buttons}</PhoneActionBar>}
      {doing?.what === "marks" && <Marks p={doing.p} {...{ x, actor, done, t }} close={() => act(null)} />}
      {doing?.what === "finding" && <Finding p={doing.p} {...{ x, actor, done, t }} close={() => act(null)} />}
      {doing?.what === "end" && <End f={doing.f} {...{ x, actor, done, t }} close={() => act(null)} />}
      {preview && (
        <PrintSheet
          plain
          path="qa/reports/quality-audit"
          extra={{ format: "pdf", id: x.id }}
          fileName={`quality-audit-${x.reference}.pdf`}
          t={t}
          language={actor.language}
          close={() => show(false)}
        />
      )}
    </>
  );
}
const ratings = {
  WAITS: "The score goes into the rating of this month when it is made",
  USED: "The score is the quality part of the rating of this month",
  BEFORE: "The rating of this month was made before this audit and stays",
};
function Part({ p, x, act, go, hasPath, t }) {
  return (
    <section className="siteCard" data-part={p.name ?? "site"}>
      <DeskSection title={partName(p, x.projectId, t)} icon={ListChecks} summary={p.scoreBp === null ? null : percent(p.scoreBp)}>
        <ul className="auditMarks">
          {p.lines.map((l) => (
            <li key={l.key} data-line={l.key}>
              <span>
                {t(l.text)}
                {l.remark && <small>{l.remark}</small>}
              </span>
              <b>{l.marks === null ? "—" : `${l.marks} / ${mostMarks}`}</b>
            </li>
          ))}
        </ul>
        {p.photos.length > 0 && (
          <div className="sitePhotos">
            {p.photos.map((f) => (
              <a key={f.id} className="qaPhoto" href={f.url} target="_blank" rel="noreferrer">
                <img src={f.preview} alt={t("Photo of the audit")} />
              </a>
            ))}
          </div>
        )}
        {p.rating && <p className="siteNote">{t(ratings[p.rating])}</p>}
        {x.can.mark && (
          <div className="siteButtons">
            <button type="button" className={p.scoreBp === null ? "primary" : ""} data-act="marks" onClick={() => act({ what: "marks", p })}>
              {t("Give the marks")}
            </button>
            <button type="button" data-act="finding" onClick={() => act({ what: "finding", p })}>
              <TriangleAlert size={15} aria-hidden="true" />
              {t("Add a finding")}
            </button>
          </div>
        )}
        {p.findings.map((f) => (
          <div key={f.id} className="auditFinding" data-finding={f.kind}>
            <div className="siteHead">
              <h3>
                {f.ncrNo ?? t(f.kindWord)}
                <small>{t(f.line)}</small>
              </h3>
              <span className="siteState" data-tone={f.late ? "bad" : f.open ? undefined : "good"}>
                {t(f.ncrState ?? (f.open ? (f.late ? "Late" : "Open") : "Done"))}
              </span>
            </div>
            <p>{f.words}</p>
            <Facts
              rows={[
                [t("Who does it"), f.owner],
                [t("Until"), f.dueOn && fullDate(f.dueOn)],
                [t("What was done"), f.evidence],
                [t("Done by"), f.doneBy && `${f.doneBy}, ${moment(f.doneAt)}`],
              ]}
            />
            <div className="sitePhotos">
              {[...f.photos, ...f.donePhotos].map((photo) => (
                <a key={photo.id} className="qaPhoto" href={photo.url} target="_blank" rel="noreferrer">
                  <img src={photo.preview} alt={t("Photo of the finding")} />
                </a>
              ))}
            </div>
            <div className="siteButtons">
              {f.ncrId && hasPath("/qa/ncrs") && <LinkButton onClick={() => go("/qa/ncrs", "All", f.ncrId, x.projectId)}>{t("Open NCR")}</LinkButton>}
              {f.canEnd && (
                <button type="button" data-act="end" onClick={() => act({ what: "end", f })}>
                  {t("Say what was done")}
                </button>
              )}
            </div>
          </div>
        ))}
      </DeskSection>
    </section>
  );
}
function Marks({ p, x, actor, ...props }) {
  const { t } = props,
    [files, setFiles] = useState([]);
  return (
    <EntryForm
      {...props}
      title={partName(p, x.projectId, t)}
      save={async (v, send) =>
        send(`qa/audit-parts/${p.id}/marks`, {
          version: p.version,
          marks: Object.fromEntries(p.lines.map((l) => [l.key, { marks: whole(v["m_" + l.key]), remark: v["r_" + l.key] || null }])),
          photoIds: [...p.photoIds, ...(await uploadAll(actor, files))],
        })
      }
    >
      <p className="siteNote">{t("0 to 10 marks for each line. What is not looked at yet stays empty.")}</p>
      <ul className="auditMarks">
        {p.lines.map((l) => (
          <li key={l.key} data-line={l.key}>
            <label htmlFor={"m_" + l.key}>{t(l.text)}</label>
            <input id={"m_" + l.key} name={"m_" + l.key} type="number" inputMode="numeric" min="0" max={mostMarks} step="1" defaultValue={l.marks ?? ""} />
            <input className="auditRemark" name={"r_" + l.key} maxLength={300} aria-label={`${t("Remark, if any")}: ${t(l.text)}`} placeholder={t("Remark, if any")} defaultValue={l.remark ?? ""} />
          </li>
        ))}
      </ul>
      <FilePick {...{ actor, files, t }} projectId={x.projectId} label="Photo of the audit" change={setFiles} />
    </EntryForm>
  );
}
function Finding({ p, x, actor, ...props }) {
  const { t } = props,
    [files, setFiles] = useState([]),
    [kind, choose] = useState("ACTION");
  return (
    <EntryForm
      {...props}
      title={t("Add a finding")}
      save={async (v, send) => {
        if (!files.length) throw Error("Add a photo of the finding");
        return send(`qa/audit-parts/${p.id}/findings`, {
          lineKey: v.line,
          kind,
          words: v.words,
          photoIds: await uploadAll(actor, files),
          ...(kind === "NCR" ? { severity: v.severity, location: v.location } : { ownerId: v.owner, dueOn: v.due }),
        });
      }}
    >
      <label>
        {t("Line of the audit")}
        <select name="line" required defaultValue="">
          <option value="">{t("Choose")}</option>
          {p.lines.map((l) => (
            <option key={l.key} value={l.key}>
              {t(l.text)}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t("What is wrong")}
        <textarea name="words" rows={3} maxLength={1000} required />
      </label>
      <label>
        {t("What is done about it")}
        <select value={kind} onChange={(e) => choose(e.target.value)}>
          {Object.entries(findingKinds)
            .filter(([k]) => k !== "NCR" || x.can.ncr)
            .map(([k, label]) => (
              <option key={k} value={k}>
                {t(label)}
              </option>
            ))}
        </select>
      </label>
      {kind === "NCR" ? (
        <>
          <label>
            {t("Severity")}
            <select name="severity" required defaultValue="MINOR">
              {Object.entries(severities).map(([k, label]) => (
                <option key={k} value={k}>
                  {t(label)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("Place")}
            <input name="location" maxLength={120} required />
          </label>
        </>
      ) : (
        <>
          <label>
            {t("Who does it")}
            <select name="owner" required defaultValue="">
              <option value="">{t("Choose")}</option>
              {x.people.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("Until")}
            <input name="due" type="date" required />
          </label>
        </>
      )}
      <FilePick {...{ actor, files, t }} projectId={x.projectId} label="Photo of the finding" change={setFiles} />
    </EntryForm>
  );
}
function End({ f, x, actor, ...props }) {
  const { t } = props,
    [files, setFiles] = useState([]);
  return (
    <EntryForm
      {...props}
      title={t("Say what was done")}
      save={async (v, send) => send(`qa/audit-findings/${f.id}/done`, { version: f.version, evidence: v.evidence, photoIds: await uploadAll(actor, files) })}
    >
      <p>{f.words}</p>
      <label>
        {t("What was done")}
        <textarea name="evidence" rows={3} maxLength={1000} required />
      </label>
      <FilePick {...{ actor, files, t }} projectId={x.projectId} label="Photo" change={setFiles} />
    </EntryForm>
  );
}
