// The register of what the client asked for (ERP-137). Every instruction has its document;
// the site records one with a photo of the page, also without signal.
import { useEffect, useRef, useState } from "react";
import { MessageSquare, Plus, ScrollText } from "lucide-react";
import { channels, instructionsPath, extrasPath, inWriting, itemKinds, outcomes } from "../../../shared/billDeviation";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { DrawingRefPicker } from "../../platform/workdesk/DrawingRefPicker";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { RecordThread } from "../../platform/workdesk/RecordThread";
import { Overlay } from "../../platform/shell/ShellParts";
import { EntryForm, FilePick } from "../qa/testParts";
import { shortDay, SiteQueue, useEntry } from "../site/deskParts";
import { fullDate } from "../../../shared/longDate";
import { FileLink, Known, Pages, VariationTabs, Wait } from "./deviationParts";
import { variationText } from "./deviationWords";
const api = "bill/instructions",
  // Nobody is paid for it. It can be chosen, so that the person reads why.
  spoken = "PHONE",
  entity = "bill_client_instructions",
  words = { ITEM_NEEDED: "Needs an item", TO_DECIDE: "To decide", DONE: "Recorded" },
  tones = { ITEM_NEEDED: "bad", TO_DECIDE: "warn", DONE: "good", ITEM: "good" };
const Word = ({ x, t }) => (
  <span className="siteState" data-word={x.word} data-tone={tones[x.word]}>
    {x.item ? x.item.reference : t(words[x.word])}
  </span>
);
const source = (x, t) => [t(channels[x.channel]), x.documentRef].filter(Boolean).join(" · ");
export default function Instructions({ actor, go, route, scope, hasPath }) {
  const t = variationText(actor.language),
    phone = usePhone(),
    project = scope && scope !== "all" ? scope : "all",
    [turn, bump] = useState(0),
    [page, change] = useState(1),
    [form, open] = useState(null),
    [told, tell] = useState(""),
    { data, error } = useServerData(true, api, "", { projectId: project, ...(route.id && { id: route.id }), ...(page > 1 && { page }) }, String(turn), true),
    refresh = () => bump((n) => n + 1),
    done = () => {
      open(null);
      refresh();
    },
    one = route.id && data?.rows[0],
    record = data?.can.record.length > 0 && !route.id && (
      <button type="button" className="primary" onClick={() => open("record")}>
        <Plus size={16} aria-hidden="true" />
        {t("Record instruction")}
      </button>
    ),
    props = { go, scope, t, data };
  useEffect(() => {
    window.addEventListener("cls-files-synced", refresh);
    return () => window.removeEventListener("cls-files-synced", refresh);
  }, []);
  return (
    <div className="sitePage bookPage cbPage varPage">
      <PageHeader
        title={t(route.id ? "Client instruction" : "Deviations and extra items")}
        parent={t(route.id ? "Client instructions" : "Client billing")}
        glyph={<ScrollText />}
        t={t}
        back={() => (route.id ? go(instructionsPath, "All", "", scope) : go(hasPath("/bill/home") ? "/bill/home" : "/home", "All", "", scope))}
        primary={record || null}
        phoneAction
      />
      <SiteQueue actor={actor} project={project} />
      {!route.id && <VariationTabs path={instructionsPath} {...{ go, scope, hasPath, t }} />}
      {told && (
        <p className="siteNote" role="status">
          {t(told)}
        </p>
      )}
      {!data ? (
        <Wait error={error} t={t} />
      ) : !data.rows.length ? (
        <p className="siteCard siteNote" role="status">
          {t("No instruction of the client yet")}
        </p>
      ) : one ? (
        <One key={one.id} x={one} decide={() => open({ decide: one })} {...props} actor={actor} />
      ) : (
        <List {...props} {...{ page, change, phone }} />
      )}
      {phone && record && <PhoneActionBar t={t}>{[record]}</PhoneActionBar>}
      {form === "record" && (
        <RecordForm
          {...{ actor, t }}
          projects={data.can.record}
          names={data.names}
          today={data.today}
          close={() => open(null)}
          done={(answer) => {
            tell(answer.queued ? "Saved on this phone. It goes when there is signal." : "Saved");
            done();
          }}
        />
      )}
      {form?.decide && (
        <EntryForm
          title={t("What it leads to") + " · " + form.decide.reference}
          close={() => open(null)}
          {...{ done, t }}
          save={(v, send) => send(`${api}/${form.decide.id}`, { leadsTo: v.leadsTo, version: form.decide.version }, { method: "PUT" })}
        >
          <LeadsTo value={form.decide.leadsTo} t={t} />
        </EntryForm>
      )}
    </div>
  );
}
const LeadsTo = ({ value = "", t }) => (
  <label>
    {t("What it leads to")}
    <select name="leadsTo" defaultValue={value ?? ""}>
      <option value="">{t("Not decided yet")}</option>
      {Object.entries(outcomes).map(([k, label]) => (
        <option key={k} value={k}>
          {t(label)}
        </option>
      ))}
    </select>
  </label>
);
function List({ data, go, phone, page, change, t }) {
  const open = (x) => go(instructionsPath, "All", x.id, x.projectId);
  return (
    <div className="siteScroll siteList">
      <section className="siteCard" data-instructions={data.total}>
        {phone ? (
          <ul className="siteRows">
            {data.rows.map((x) => (
              <li key={x.id}>
                <button type="button" className="workRow sitePick deskRow" data-instruction={x.reference} onClick={() => open(x)}>
                  <span>
                    <small>
                      {x.reference} · {shortDay(x.givenOn)}
                    </small>
                    <b>{x.description}</b>
                    <small>{[x.givenBy, x.firm].filter(Boolean).join(", ")}</small>
                    <small>{source(x, t)}</small>
                  </span>
                  <span className="bookEnd">
                    <Word x={x} t={t} />
                    {x.leadsTo && <small>{t(outcomes[x.leadsTo])}</small>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <div className="rfiTable cbTable varTable">
            <table>
              <thead>
                <tr>
                  <th>{t("Number")}</th>
                  <th>{t("What the client asks")}</th>
                  <th>{t("Given by")}</th>
                  <th>{t("Document")}</th>
                  <th>{t("Leads to")}</th>
                  <th>{t("Status")}</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((x) => (
                  <tr key={x.id} data-instruction={x.reference}>
                    <th scope="row">
                      <button type="button" className="rfiOpen" onClick={() => open(x)}>
                        {x.reference}
                      </button>
                      <small>{shortDay(x.givenOn)}</small>
                    </th>
                    <td>{x.description}</td>
                    <td>
                      {x.givenBy}
                      <small>{[x.level, x.firm].filter(Boolean).join(", ")}</small>
                    </td>
                    <td>
                      {source(x, t)}
                      <div>
                        <FileLink file={x.file} t={t} />
                      </div>
                    </td>
                    <td>{x.leadsTo ? t(outcomes[x.leadsTo]) : "—"}</td>
                    <td>
                      <Word x={x} t={t} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pages data={data} page={page} turn={change} t={t} />
      </section>
    </div>
  );
}
function One({ x, data, actor, decide, go, t }) {
  const may = data.can.decide.includes(x.projectId),
    needs = may && !x.item && (!x.leadsTo || itemKinds.includes(x.leadsTo));
  return (
    <div className="siteScroll siteList">
      <section className="siteCard" data-instruction={x.reference}>
        <DeskSection title={x.reference} icon={ScrollText} summary={fullDate(x.givenOn)}>
          <div className="siteHead">
            <h3>{x.description}</h3>
            <Word x={x} t={t} />
          </div>
          <Known
            rows={[
              [t("Given by"), [x.givenBy, x.level, x.firm].filter(Boolean).join(", ")],
              [t("How"), source(x, t)],
              [t("Document"), x.file && <FileLink file={x.file} t={t} />],
              [t("Items it touches"), x.touches.length > 0 && x.touches.map((i) => i.code + " " + i.name).join("; ")],
              [t("What it leads to"), x.leadsTo ? t(outcomes[x.leadsTo]) : t("Not decided yet")],
              [t("Recorded by"), x.recordedBy],
            ]}
          />
          <div className="siteButtons">
            {x.item?.link && (
              <button type="button" className="siteView" onClick={() => go(extrasPath, "All", x.item.id, x.projectId)}>
                {t("Open")} {x.item.reference}
              </button>
            )}
            {needs && x.leadsTo && (
              <button type="button" className="primary" onClick={() => go(extrasPath, "All", "", x.projectId, { q: "new." + x.id })}>
                {t("Make the item")}
              </button>
            )}
            {may && !x.item && (
              <button type="button" onClick={decide}>
                {t("What it leads to")}
              </button>
            )}
          </div>
        </DeskSection>
      </section>
      <section className="siteCard">
        <DeskSection title={t("Questions")} icon={MessageSquare}>
          <RecordThread actor={actor} entityType={entity} entityId={x.id} projectId={x.projectId} changed={undefined} />
        </DeskSection>
      </section>
    </div>
  );
}
function RecordForm({ actor, projects, names, today, close, done, t }) {
  const [project, choose] = useState(projects[0]),
    [channel, set] = useState("SITE_ORDER_BOOK"),
    [files, change] = useState([]),
    [drawings, pick] = useState({ refs: [], removed: [] }),
    { busy, save, error } = useEntry(actor, t),
    // Without the document the server refuses it. The phone says so at once, also without signal.
    [refused, refuse] = useState(false),
    made = useRef(crypto.randomUUID());
  return (
    <Overlay title={t("Record instruction")} close={close} t={t}>
      <form
        className="siteForm qaForm qaWide"
        onSubmit={(e) => {
          e.preventDefault();
          refuse(channel === spoken || !files.length);
          if (channel === spoken || !files.length) return;
          const v = Object.fromEntries(new FormData(e.currentTarget));
          save(
            {
              path: api,
              method: "POST",
              record: "instruction/" + made.current,
              name: t("Client instruction") + " · " + String(v.description).slice(0, 40),
              projectId: project,
              photos: files.map((f) => f.photo),
              body: {
                projectId: project,
                channel,
                givenOn: v.givenOn,
                givenBy: v.givenBy,
                level: v.level || undefined,
                firm: v.firm || undefined,
                documentRef: v.documentRef || undefined,
                description: v.description,
                leadsTo: v.leadsTo || undefined,
                ...(channel === "DRAWING" && drawings.refs.length > 0 && { drawingRefs: [{ revisionId: drawings.refs.at(-1).revisionId }] }),
              },
            },
            done,
          );
        }}
      >
        {projects.length > 1 && (
          <label>
            {t("Project")}
            <select value={project} onChange={(e) => choose(e.target.value)}>
              {projects.map((p) => (
                <option key={p} value={p}>
                  {names[p]}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          {t("How did the client say it?")}
          <select name="channel" value={channel} onChange={(e) => set(e.target.value)}>
            {Object.entries({ ...channels, [spoken]: "On the phone or by word of mouth" }).map(([k, label]) => (
              <option key={k} value={k}>
                {t(label)}
              </option>
            ))}
          </select>
        </label>
        {channel === spoken && (
          <p className="siteWarn" data-spoken>
            {t(inWriting)}
          </p>
        )}
        {channel === "DRAWING" && <DrawingRefPicker actor={actor} projectId={project} refs={drawings.refs} removed={drawings.removed} change={(next) => pick({ ...drawings, ...next })} />}
        <div className="sitePair">
          <label>
            {t("Given on")}
            <input name="givenOn" type="date" required max={today} defaultValue={today} />
          </label>
          <label>
            {t("Page or number of the document")}
            <input name="documentRef" maxLength={80} />
          </label>
        </div>
        <div className="sitePair">
          <label>
            {t("Given by")}
            <input name="givenBy" required maxLength={120} />
          </label>
          <label>
            {t("Designation")}
            <input name="level" maxLength={80} />
          </label>
        </div>
        <label>
          {t("Firm")}
          <input name="firm" maxLength={120} />
        </label>
        <label>
          {t("What the client asks")}
          <textarea name="description" rows={3} required maxLength={1000} />
        </label>
        <LeadsTo t={t} />
        <FilePick {...{ actor, files, change, t }} projectId={project} label="Document, or a photo of the page" many={false} />
        {refused ? <p role="alert">{t(inWriting)}</p> : error}
        <div className="siteActs">
          <button type="button" onClick={close}>
            {t("Close")}
          </button>
          <button className="primary" disabled={busy}>
            {t("Save")}
          </button>
        </div>
      </form>
    </Overlay>
  );
}
