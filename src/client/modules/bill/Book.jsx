// The client's measurement book: the entries of a month with the state of every gate,
// the approved site measurements that no entry has yet, and one entry with the rows of
// the site behind it. The server adds up; this page only picks.
import { useEffect, useState } from "react";
import { BookOpen, Camera, CheckCheck, FileText, History, Image, ListChecks, Plus, Ruler, Scale } from "lucide-react";
import { measurePath, measureType } from "../../../shared/bill";
import { allLevels, entryStates, gateLabels, gateWords } from "../../../shared/billBook";
import { fullDate } from "../../../shared/longDate";
import { api } from "../../platform/api/client";
import { Overlay } from "../../platform/shell/ShellParts";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { DeskSection, DeskTabs } from "../../platform/workdesk/DeskParts";
import { DrawingRefChips } from "../../platform/workdesk/DrawingRefPicker";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { Facts, PhotoPick, shortDay, SiteQueue, useEntry } from "../site/deskParts";
import { LinkButton, Photos, useLargePhoto } from "../qa/rfiParts";
import {
  BookTabs,
  CheckForm,
  CheckLine,
  EntryState,
  GateStrip,
  HeldBy,
  heldWords,
  LineWord,
  milliOf,
  money,
  Month,
  much,
} from "./bookParts";
import { bookText } from "./bookWords";
const thisMonth = () => new Date(Date.now() + 19800000).toISOString().slice(0, 7),
  root = measurePath.slice(1);
const Wait = ({ error, t }) =>
  error ? <ApiState error={error} t={t} /> : <p role="status">{t("Loading")}</p>;
export default function Book({ actor, go, route, scope }) {
  const t = bookText(actor.language),
    project = scope && scope !== "all" ? scope : "",
    [view, month] = /^site(?:\.|$)/.test(route.q ?? "")
      ? ["site", route.q.slice(5)]
      : ["", route.q ?? ""],
    period = /^\d{4}-\d{2}$/.test(month) ? month : thisMonth(),
    [version, bump] = useState(0),
    refresh = () => bump((n) => n + 1),
    change = (m) => go(measurePath, "All", "", project, { q: (view ? view + "." : "") + m }),
    props = { actor, go, project, period, version, refresh, change, t };
  useEffect(() => {
    window.addEventListener("cls-files-synced", refresh);
    return () => window.removeEventListener("cls-files-synced", refresh);
  }, []);
  useEffect(() => {
    scrollTo(0, 0);
  }, [route.id, view]);
  return (
    <div className="sitePage bookPage">
      <PageHeader
        title={t(route.id ? "MB entry" : "Client measurement book")}
        parent={t(route.id ? "Client measurement book" : "Client billing")}
        glyph={<BookOpen />}
        t={t}
        back={() => (route.id ? go(measurePath, "All", "", project, { q: month }) : go("/home", "All", "", scope))}
      />
      <SiteQueue actor={actor} project={project || "all"} />
      {route.id ? (
        <Entry key={route.id} {...props} id={route.id} />
      ) : !project ? (
        <p className="siteCard siteNote" role="status">
          {t("Choose one project")}
        </p>
      ) : (
        <>
          <BookTabs tab={view} {...{ go, project, period, t }} />
          {view ? <FromSite key={project + period} {...props} /> : <Entries key={project + period} {...props} />}
        </>
      )}
    </div>
  );
}
// ---------- the entries ----------
function Entries({ actor, go, project, period, version, refresh, change, t }) {
  const phone = usePhone(),
    [state, pick] = useState(""),
    [page, turn] = useState(1),
    [adding, add] = useState(false),
    [told, tell] = useState(""),
    { data, error } = useServerData(
      true,
      root,
      "",
      { projectId: project, period, ...(state && { state }), ...(page > 1 && { page }) },
      String(version),
      true,
    ),
    open = (r) => go(measurePath, "All", r.id, project),
    all = data ? Object.entries(data.counts).reduce((n, [k, v]) => n + (k === "WITHDRAWN" ? 0 : v), 0) : "",
    fresh = data?.can.make && (
      <button type="button" className={phone ? "primary" : "siteView"} onClick={() => add(true)}>
        <Plus size={16} aria-hidden="true" />
        {t("New entry")}
      </button>
    );
  return (
    <>
      <div className="siteScroll siteList">
        <Month {...{ period, change, t }} language={actor.language} />
        <DeskTabs label={t("Filters")}>
          {["", ...Object.keys(entryStates)].map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={state === k}
              data-state-filter={k || "ALL"}
              onClick={() => {
                turn(1);
                pick(k);
              }}
            >
              {t(k ? entryStates[k] : "All")} {k ? (data?.counts[k] ?? 0) : all}
            </button>
          ))}
        </DeskTabs>
        {told && (
          <p className="siteNote" role="status">
            {t(told)}
          </p>
        )}
        {!data ? (
          <Wait error={error} t={t} />
        ) : (
          <section className="siteCard">
            {!data.rows.length ? (
              <p className="siteNote" role="status">
                {t("No entry in this month")}
              </p>
            ) : phone ? (
              <ul className="siteRows">
                {data.rows.map((r) => (
                  <li key={r.id}>
                    <button type="button" className="workRow sitePick deskRow" data-entry={r.reference} onClick={() => open(r)}>
                      <span>
                        <small>{[r.reference, r.itemCode, shortDay(r.measuredOn)].filter(Boolean).join(" · ")}</small>
                        <b>{r.description}</b>
                        <small>{r.place}</small>
                        <b>
                          {much(r.quantityMilli, r.unit)} · {money(r.amountPaise)}
                        </b>
                        <GateStrip gates={r.gates} t={t} />
                        <HeldBy gates={r.gates} t={t} />
                      </span>
                      <span className="bookEnd">
                        <LineWord gates={r.gates} t={t} />
                        <EntryState row={r} t={t} />
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <EntryTable {...{ data, open, t }} />
            )}
            {data.total > data.size && (
              <div className="siteActs">
                <button type="button" disabled={page === 1} onClick={() => turn(page - 1)}>
                  {t("Previous")}
                </button>
                <button type="button" disabled={page * data.size >= data.total} onClick={() => turn(page + 1)}>
                  {t("Next")}
                </button>
              </div>
            )}
          </section>
        )}
        {!phone && fresh && <div className="siteButtons">{fresh}</div>}
      </div>
      {phone && fresh && <PhoneActionBar t={t}>{fresh}</PhoneActionBar>}
      {adding && (
        <NewEntry
          {...{ actor, project, t }}
          close={() => add(false)}
          done={(answer) => {
            add(false);
            tell(answer.queued ? "Saved on this phone. It goes when there is signal." : "Saved");
            refresh();
          }}
        />
      )}
    </>
  );
}
const EntryTable = ({ data, open, t }) => (
  <div className="rfiTable bookTable">
    <table>
      <thead>
        <tr>
          <th>{t("Entry")}</th>
          <th>{t("Item and place")}</th>
          <th className="bookNumber">{t("Quantity")}</th>
          <th className="bookNumber">{t("Amount")}</th>
          <th>{t("Eligibility")}</th>
          <th>{t("Status")}</th>
        </tr>
      </thead>
      <tbody>
        {data.rows.map((r) => (
          <tr key={r.id} data-entry={r.reference}>
            <th scope="row">
              <button type="button" className="rfiOpen" onClick={() => open(r)}>
                {r.reference}
              </button>
              <small className="rfiLine">{shortDay(r.measuredOn)}</small>
            </th>
            <td>
              {[r.itemCode, r.description].filter(Boolean).join(" · ")}
              <small>{r.place}</small>
            </td>
            <td className="bookNumber">{much(r.quantityMilli, r.unit)}</td>
            <td className="bookNumber">{money(r.amountPaise)}</td>
            <td>
              <LineWord gates={r.gates} t={t} />
              <GateStrip gates={r.gates} t={t} />
              <HeldBy gates={r.gates} t={t} />
            </td>
            <td className="rfiLine">
              <EntryState row={r} t={t} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);
// ---------- from the site ----------
function FromSite({ actor, go, project, period, version, refresh, change, t }) {
  const phone = usePhone(),
    { data, error } = useServerData(true, root + "/from-site", "", { projectId: project, period }, String(version), true),
    [off, leave] = useState([]),
    [asked, ask] = useState(null),
    [recording, record] = useState(null),
    { look, large } = useLargePhoto(t),
    ready = (data?.rows ?? []).filter((r) => !r.stop),
    chosen = ready.filter((r) => !off.includes(r.key)),
    make = data?.can.make && ready.length > 0 && (
      <button
        type="button"
        className="primary"
        disabled={!chosen.length}
        onClick={() => ask({ rows: chosen, key: crypto.randomUUID() })}
      >
        {t(making)}
      </button>
    );
  return (
    <>
      <div className="siteScroll siteList">
        <Month {...{ period, change, t }} language={actor.language} />
        {!data ? (
          <Wait error={error} t={t} />
        ) : (
          <>
            <section className="siteCard">
              <DeskSection title={t("By BOQ item and place")} icon={Ruler} count={data.rows.length}>
                {!data.rows.length && (
                  <p className="siteNote" role="status">
                    {t("Every approved site measurement of this month is in the book")}
                  </p>
                )}
                <ul className="bookSite">
                  {data.rows.map((r) => (
                    <SiteLine
                      key={r.key}
                      {...{ r, actor, look, t }}
                      on={!off.includes(r.key)}
                      pick={
                        data.can.make && !r.stop
                          ? () => leave(off.includes(r.key) ? off.filter((k) => k !== r.key) : [...off, r.key])
                          : null
                      }
                    />
                  ))}
                </ul>
                {ready.length > 0 && (
                  <p className="bookSum" data-total={chosen.reduce((n, r) => n + r.amountPaise, 0)}>
                    <span>
                      {t("Chosen")}: {chosen.length} / {ready.length}
                    </span>
                    <span>{money(chosen.reduce((n, r) => n + r.amountPaise, 0))}</span>
                  </p>
                )}
                {!phone && make && <div className="siteButtons">{make}</div>}
              </DeskSection>
            </section>
            {data.stages.length > 0 && (
              <section className="siteCard">
                <DeskSection
                  title={t("Stages without a record")}
                  icon={ListChecks}
                  count={data.stages.length < 40 ? data.stages.length : "40 +"}
                  initial={data.stages.length < 7}
                >
                  <ul className="bookDays">
                    {data.stages.map((x) => (
                      <li key={x.id} data-stage={x.code}>
                        <span>
                          <b>{x.name}</b>
                          <small>
                            {[x.code, money(x.amountPaise), x.achievedOn ? shortDay(x.achievedOn) : x.targetOn && t("Planned") + " " + shortDay(x.targetOn)]
                              .filter(Boolean)
                              .join(" · ")}
                          </small>
                        </span>
                        <span className="bookFigure">
                          {x.achievedBp ? (
                            data.can.make ? (
                              <button type="button" className="siteView" onClick={() => record(x)}>
                                <Camera size={15} aria-hidden="true" />
                                {t("Record the stage")}
                              </button>
                            ) : (
                              <span className="siteState">{t("No record yet")}</span>
                            )
                          ) : (
                            <span className="siteState" data-tone="bad">
                              {t("Not achieved")}
                            </span>
                          )}
                        </span>
                      </li>
                    ))}
                  </ul>
                </DeskSection>
              </section>
            )}
          </>
        )}
      </div>
      {phone && make && <PhoneActionBar t={t}>{make}</PhoneActionBar>}
      {asked && (
        <Proposal
          {...{ asked, project, t }}
          close={() => ask(null)}
          done={() => {
            ask(null);
            go(measurePath, "All", "", project, { q: period });
          }}
          stale={refresh}
        />
      )}
      {recording && (
        <NewEntry
          {...{ actor, project, t }}
          stage={recording}
          close={() => record(null)}
          done={() => {
            record(null);
            refresh();
          }}
        />
      )}
      {large}
    </>
  );
}
function SiteLine({ r, on, pick, actor, look, t }) {
  const [open, show] = useState(false),
    head = (
      <span>
        <b>{[r.itemCode, r.description].filter(Boolean).join(" · ")}</b>
        <small>{r.place}</small>
        <small>
          {[
            r.from === r.to ? shortDay(r.from) : shortDay(r.from) + " – " + shortDay(r.to),
            r.parties.map(t).join(", "),
            t("Photos") + " " + r.photoIds.length,
          ].join(" · ")}
        </small>
      </span>
    ),
    figure = (
      <span className="bookFigure">
        <b>{much(r.quantityMilli, r.unit)}</b>
        <span>{money(r.amountPaise)}</span>
      </span>
    );
  return (
    <li data-site={r.itemCode} data-place={r.place} data-stop={r.stop ? "true" : undefined}>
      {pick ? (
        <label className="bookPick">
          <input type="checkbox" checked={on} onChange={pick} />
          {head}
          {figure}
        </label>
      ) : (
        <div className="bookPick">
          {head}
          {figure}
        </div>
      )}
      <DrawingRefChips refs={r.drawings} actor={actor} />
      {r.stop ? (
        <p className="siteWarn" role="note">
          {t(r.stop)}
          {r.contractUnit && r.contractUnit !== r.unit && ": " + r.unit + " / " + r.contractUnit}
        </p>
      ) : (
        <GateStrip gates={r.gates} t={t} />
      )}
      <HeldBy gates={r.gates} t={t} />
      <Photos ids={r.photoIds} photos={r.photos} look={look} t={t} />
      <div className="siteButtons">
        <button type="button" className="siteView" aria-expanded={open} onClick={() => show(!open)}>
          {t("Site rows")} {r.rows.length}
        </button>
      </div>
      {open && <Days rows={r.rows} t={t} />}
    </li>
  );
}
// Where a quantity comes from: every approved row, its sheet, its elements and the
// revision that the site measured on.
const Days = ({ rows, t }) => (
  <ul className="bookDays">
    {rows.map((x) => (
      <li key={x.id} data-day={x.day}>
        <span>
          <b>{fullDate(x.day)}</b>
          <small>{[x.sheetNo, t(x.party), x.activity].filter(Boolean).join(" · ")}</small>
          {x.elements.length > 0 && (
            <small>
              {t("Elements")}:{" "}
              {x.elements.map((e) => [e.code, e.revision && "Rev " + e.revision].filter(Boolean).join(" ")).join(", ")}
            </small>
          )}
          {x.drawings.length > 0 && <small>{x.drawings.join(", ")}</small>}
        </span>
        <span className="bookFigure">
          <b>{much(x.quantityMilli, x.unit)}</b>
          <small>
            {t("Photos")} {x.photoIds.length}
          </small>
        </span>
      </li>
    ))}
  </ul>
);
// The proposed entries, before anything is written.
const making = "Make MB entries";
function Proposal({ asked, project, close, done, stale, t }) {
  const [busy, lock] = useState(false),
    [error, fail] = useState(""),
    total = asked.rows.reduce((n, r) => n + r.amountPaise, 0);
  async function send() {
    lock(true);
    fail("");
    try {
      await api(root + "/from-site", {
        method: "POST",
        key: asked.key,
        body: { projectId: project, rowIds: asked.rows.flatMap((r) => r.rowIds) },
      });
      done();
    } catch (e) {
      fail(e.message);
      stale();
      lock(false);
    }
  }
  return (
    <Overlay title={making} close={close} t={t}>
      <div className="siteForm bookForm" data-proposal={asked.rows.length}>
        <p className="siteNote">{t("One entry for each BOQ item, place and drawing. They are drafts until you send them.")}</p>
        <ul className="bookDays">
          {asked.rows.map((r) => (
            <li key={r.key}>
              <span>
                <b>{[r.itemCode, r.description].filter(Boolean).join(" · ")}</b>
                <small>{r.place}</small>
                <small>{r.drawings.map((d) => d.drawingNo + " Rev " + d.revision).join(", ")}</small>
              </span>
              <span className="bookFigure">
                <b>{much(r.quantityMilli, r.unit)}</b>
                <span>{money(r.amountPaise)}</span>
              </span>
            </li>
          ))}
        </ul>
        <p className="bookSum" data-sum={total}>
          <span>{t("Total")}</span>
          <span>{money(total)}</span>
        </p>
        {error && <p role="alert">{t(error)}</p>}
        <div className="siteActs">
          <button type="button" onClick={close}>
            {t("Close")}
          </button>
          <button type="button" className="primary" disabled={busy} onClick={send}>
            {t("Make drafts")}
          </button>
        </div>
      </div>
    </Overlay>
  );
}
// ---------- an entry that the site did not measure, and the record of a stage ----------
const sides = { number: "Number", length: "Length (m)", breadth: "Breadth (m)", depth: "Depth (m)" };
function NewEntry({ actor, project, stage = null, close, done, t }) {
  const { data, error: missing } = useServerData(!stage, root + "/form", "", { projectId: project }),
    [kind, choose] = useState(stage ? "STAGE" : "BOQ"),
    [f, set] = useState({ item: stage?.id ?? "", place: "", day: "", how: "QTY", quantity: stage ? String(stage.achievedBp / 100) : "" }),
    [photos, take] = useState([]),
    { busy, save, error } = useEntry(actor, t),
    put = (k) => (e) => set({ ...f, [k]: e.target.value }),
    today = new Date(Date.now() + 19800000).toISOString().slice(0, 10),
    list = kind === "STAGE" ? (stage ? [{ id: stage.id, code: stage.code, title: stage.name }] : (data?.stages ?? [])) : (data?.items ?? []),
    item = list.find((x) => x.id === f.item),
    dims = kind === "BOQ" && f.how === "DIM";
  function send(e) {
    e.preventDefault();
    save(
      {
        path: root,
        method: "POST",
        record: "mb/new/" + crypto.randomUUID(),
        name: t("MB entry") + " · " + (item?.code ?? "") + " " + f.place,
        projectId: project,
        photos,
        body: {
          projectId: project,
          ...(kind === "STAGE" ? { stageId: f.item } : { boqLineId: f.item }),
          place: f.place,
          measuredOn: f.day || today,
          capturedAt: new Date().toISOString(),
          template: dims ? "DIM" : "QTY",
          ...(dims
            ? Object.fromEntries(Object.keys(sides).flatMap((k) => (f[k] ? [[k + "Milli", milliOf(f[k])]] : [])))
            : { quantityMilli: milliOf(f.quantity) }),
        },
      },
      done,
    );
  }
  return (
    <Overlay title={stage ? "Record the stage" : "New entry"} close={close} t={t}>
      {!stage && !data ? (
        <Wait error={missing} t={t} />
      ) : (
        <form className="siteForm bookForm" onSubmit={send}>
          {!stage && data.stages.length > 0 && (
            <label>
              {t("What is measured")}
              <select
                value={kind}
                onChange={(e) => {
                  choose(e.target.value);
                  set({ ...f, item: "" });
                }}
              >
                <option value="BOQ">{t("BOQ item")}</option>
                <option value="STAGE">{t("Stage")}</option>
              </select>
            </label>
          )}
          <label>
            {t(kind === "STAGE" ? "Stage" : "BOQ item")}
            <select required disabled={!!stage} value={f.item} onChange={put("item")}>
              <option value="" disabled>
                {t("Choose")}
              </option>
              {list.map((x) => (
                <option key={x.id} value={x.id}>
                  {[x.code, x.title].filter(Boolean).join(" · ")}
                </option>
              ))}
            </select>
          </label>
          <div className="sitePair">
            <label>
              {t("Place")}
              <input required maxLength={200} value={f.place} onChange={put("place")} />
            </label>
            <label>
              {t("Measured on")}
              <input type="date" required max={today} value={f.day || today} onChange={put("day")} />
            </label>
          </div>
          {kind === "BOQ" && (
            <label>
              {t("How it is measured")}
              <select value={f.how} onChange={put("how")}>
                <option value="QTY">{t("Quantity")}</option>
                <option value="DIM">{t("Dimensions")}</option>
              </select>
            </label>
          )}
          {dims ? (
            <div className="sitePair">
              {Object.entries(sides).map(([k, label]) => (
                <label key={k}>
                  {t(label)}
                  <input inputMode="decimal" value={f[k] ?? ""} onChange={put(k)} />
                </label>
              ))}
            </div>
          ) : (
            <label>
              {t(kind === "STAGE" ? "Achieved (%)" : "Quantity")} {item?.unit && "(" + item.unit + ")"}
              <input inputMode="decimal" required value={f.quantity} aria-invalid={!!f.quantity && milliOf(f.quantity) === null} onChange={put("quantity")} />
            </label>
          )}
          <PhotoPick {...{ actor, photos, t }} projectId={project} change={take} />
          {kind === "STAGE" && <p className="siteNote">{t("The photos are the proof of the stage")}</p>}
          {error}
          <div className="siteActs">
            <button type="button" onClick={close}>
              {t("Close")}
            </button>
            <button className="primary" disabled={busy || !f.item || (!dims && milliOf(f.quantity) === null) || (kind === "STAGE" && !photos.length)}>
              {t("Save")}
            </button>
          </div>
        </form>
      )}
    </Overlay>
  );
}
// ---------- one entry ----------
const sources = {
  SITE: "From the site measurements",
  EARLIER: "From the paper book",
  OWN: "Measured by the Quantity Surveyor",
};
function Entry({ actor, id, go, version, refresh, t }) {
  const phone = usePhone(),
    { data: d, error } = useServerData(true, root + "/" + id, "", undefined, String(version), true),
    { look, large } = useLargePhoto(t),
    [checking, check] = useState(false),
    [busy, lock] = useState(false),
    [failed, fail] = useState("");
  if (!d) return <Wait error={error} t={t} />;
  const act = (path, body) => async () => {
      lock(true);
      fail("");
      try {
        await api(root + "/" + id + "/" + path, { method: "POST", body });
        if (path === "withdraw") go(measurePath, "All", "", d.projectId, { q: d.measuredOn.slice(0, 7) });
        else refresh();
      } catch (e) {
        fail(e.message);
      }
      lock(false);
    },
    buttons = [
      d.can.submit && (
        <button key="send" type="button" className="primary" disabled={busy} onClick={act("submit", {})}>
          {t("Send for approval")}
        </button>
      ),
      d.can.withdraw && (
        <button key="back" type="button" disabled={busy} onClick={act("withdraw", { version: d.version })}>
          {t("Take back")}
        </button>
      ),
      d.can.check && Object.keys(allLevels).some((l) => !d.checks.some((c) => c.level === l && !c.can)) && (
        <button key="check" type="button" className="primary" onClick={() => check(true)}>
          <CheckCheck size={15} aria-hidden="true" />
          {t("Record client check")}
        </button>
      ),
    ].filter(Boolean);
  return (
    <>
      <div className="siteScroll rfiGrid" data-mb={d.reference}>
        <div className="siteList">
          <section className="siteCard">
            <DeskSection title={d.reference} icon={BookOpen} summary={fullDate(d.measuredOn)}>
              <div className="siteHead">
                <h3>
                  {[d.itemCode, d.description].filter(Boolean).join(" · ")}
                  <small>{d.place}</small>
                </h3>
                <EntryState row={d} t={t} />
              </div>
              <Facts
                rows={[
                  [t("Quantity"), much(d.quantityMilli, d.unit)],
                  [t("Rate"), d.ratePaise ? money(d.ratePaise) + " / " + d.unit : null],
                  [t("Amount"), money(d.amountPaise)],
                  [t("Where it comes from"), t(sources[d.source])],
                  [t("WBS code"), d.wbsCode],
                  [t("Made by"), d.maker],
                  [t("Bill"), d.bill?.reference],
                  [t("Paper book"), d.book && [d.book, d.pageNo && t("page") + " " + d.pageNo, d.lineNo && t("line") + " " + d.lineNo].filter(Boolean).join(", ")],
                  [t("Sent back"), d.sentBack],
                ]}
              />
              {failed && <p role="alert">{t(failed)}</p>}
              {!phone && buttons.length > 0 && <div className="siteButtons">{buttons}</div>}
            </DeskSection>
          </section>
          <section className="siteCard">
            <DeskSection title={t("May it go in a bill")} icon={Scale}>
              <ul className="bookGates" data-line={d.word}>
                {d.gates.map((x) => (
                  <li key={x.gate} data-gate={x.gate} data-word={x.word}>
                    <span>
                      <b>{t(gateLabels[x.gate])}</b>
                      <small>{heldWords(x, t)}</small>
                      {x.link && x.no && (
                        <LinkButton onClick={() => go("/qa/inspection-requests", "All", x.id, d.projectId)}>{x.no}</LinkButton>
                      )}
                    </span>
                    <span className="siteState" data-tone={{ ELIGIBLE: "good", HELD: "bad" }[x.word]}>
                      {t(gateWords[x.word])}
                    </span>
                  </li>
                ))}
              </ul>
            </DeskSection>
          </section>
          {d.sources.length > 0 && (
            <section className="siteCard" data-sources={d.sources.length}>
              <DeskSection title={t("Site rows")} icon={Ruler} count={d.sources.length}>
                <Days rows={d.sources} t={t} />
                <p className="bookSum">
                  <span>{t("Total")}</span>
                  <span>{much(d.sourcesMilli, d.unit)}</span>
                </p>
              </DeskSection>
            </section>
          )}
        </div>
        <div className="siteList">
          <section className="siteCard" data-checks={d.checks.length}>
            <DeskSection title={t("Client check")} icon={CheckCheck} count={d.checks.length}>
              {d.checks.length ? (
                <ul className="bookChecks">
                  {d.checks.map((c) => (
                    <CheckLine key={c.id} {...{ c, look, t }} unit={d.unit} />
                  ))}
                </ul>
              ) : (
                <p className="siteNote">{t("The client has not checked this entry")}</p>
              )}
            </DeskSection>
          </section>
          <section className="siteCard">
            <DeskSection title={t("Drawings")} icon={FileText} count={d.drawings.length}>
              {d.drawings.length ? (
                <DrawingRefChips refs={d.drawings} actor={actor} />
              ) : (
                <p className="siteNote">{d.drawingRef ?? t("No drawing")}</p>
              )}
            </DeskSection>
          </section>
          <section className="siteCard">
            <DeskSection title={t("Photos")} icon={Image} count={d.photoIds.length}>
              {d.photoIds.length ? (
                <Photos ids={d.photoIds} photos={d.photos} look={look} t={t} />
              ) : (
                <p className="siteNote">{t("No photo")}</p>
              )}
            </DeskSection>
          </section>
          {d.source === "SITE" && d.can.submit && <PaperBook key={d.version} {...{ d, refresh, t }} />}
          {!["DRAFT", "WITHDRAWN"].includes(d.state) && d.source !== "EARLIER" && (
            <section className="siteCard">
              <DeskSection title={t("Approval")} icon={History}>
                <ApprovalProtocol docType={measureType} docId={d.id} language={actor.language} onChange={refresh} />
              </DeskSection>
            </section>
          )}
        </div>
      </div>
      {phone && buttons.length > 0 && <PhoneActionBar t={t}>{buttons}</PhoneActionBar>}
      {checking && (
        <CheckForm
          {...{ actor, t }}
          row={d}
          projectId={d.projectId}
          today={d.today}
          close={() => check(false)}
          done={() => {
            check(false);
            refresh();
          }}
        />
      )}
      {large}
    </>
  );
}
// Where the entry stands in the book on paper. The quantity stays that of the site.
function PaperBook({ d, refresh, t }) {
  const [f, set] = useState({ book: d.book ?? "", pageNo: d.pageNo ?? "", lineNo: d.lineNo ?? "" }),
    [error, fail] = useState(""),
    put = (k) => (e) => set({ ...f, [k]: e.target.value });
  return (
    <section className="siteCard">
      <DeskSection title={t("Paper book")} icon={BookOpen} initial={false}>
        <form
          className="siteForm"
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              await api(root + "/" + d.id, {
                method: "PUT",
                body: { version: d.version, book: f.book, pageNo: Number(f.pageNo) || undefined, lineNo: Number(f.lineNo) || undefined },
              });
              refresh();
            } catch (x) {
              fail(x.message);
            }
          }}
        >
          <label>
            {t("Book")}
            <input maxLength={40} value={f.book} onChange={put("book")} />
          </label>
          <div className="sitePair">
            <label>
              {t("Page")}
              <input inputMode="numeric" value={f.pageNo} onChange={put("pageNo")} />
            </label>
            <label>
              {t("Line")}
              <input inputMode="numeric" value={f.lineNo} onChange={put("lineNo")} />
            </label>
          </div>
          {error && <p role="alert">{t(error)}</p>}
          <div className="siteActs">
            <button>{t("Save")}</button>
          </div>
        </form>
      </DeskSection>
    </section>
  );
}
