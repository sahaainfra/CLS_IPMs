// A permit is asked for from the work: the server picks the type and says why, the crew
// of the daily labour stands there with a word for each worker, and the supervisor sets the
// times. Without signal the request waits on this phone and goes out later.
// ?q=w~<work item>~<type>~<day>, or a~<activity>, or m~<machine> with the work to choose.
import { useEffect, useMemo, useState } from "react";
import { ClipboardList, Clock3, HardHat, Images, Route, ShieldAlert, TrafficCone } from "lucide-react";
import { permitCodes } from "../../../shared/hse";
import { permitsPath, requestOf, requestPath } from "../../../shared/hsePermits";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { DrawingRefChips } from "../../platform/workdesk/DrawingRefPicker";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { isoOf, localNow } from "../qa/contractParts";
import { Facts, PhotoPick, shortDay, SiteQueue, useEntry } from "../site/deskParts";
import { keptWords } from "./checkParts";
import { whyWords } from "./PermitNeeds";
import { nameLine, useOnline } from "./permitParts";
import { TypeChips } from "./riskParts";
import { useTop, Wait } from "./workerParts";
import { hseText } from "./words";
import "./hseRisk.css";
import "./hsePermits.css";
export default function PermitRequest({ actor, go, route, scope }) {
  const t = hseText(actor.language),
    [kind, id, type = "", day = "", machineId = ""] = (route.q || "").split("~").map(decodeURIComponent),
    open = kind === "w" || kind === "a",
    site = scope && scope !== "all" ? scope : "",
    [kept, keep] = useState(""),
    { data, error } = useServerData(
      open && !!site,
      "hse/permits/draft",
      "",
      { projectId: site, ...(kind === "w" ? { workItemId: id } : { activityId: id }), ...(type && { type }), ...(day && { day }), ...(machineId && { machineId }) },
      "",
      true,
    );
  useTop(route.q);
  return (
    <div className="sitePage hseRisk hsePermits">
      <PageHeader
        title={t("Request permit")}
        parent={t("Permits to work")}
        glyph={<ClipboardList />}
        t={t}
        phoneAction
        back={() => (route.q && !(kind === "m") ? history.back() : go(permitsPath, "All", "", scope))}
      />
      <SiteQueue actor={actor} project={site || "all"} />
      {open && kept === route.q ? (
        // Without signal no other page may be there to open, so the word stands here.
        <p className="siteCard siteNote" role="status">
          {t(keptWords)}
        </p>
      ) : open && site ? (
        data ? (
          <Form key={route.q} {...{ actor, go, t }} waits={() => keep(route.q)} d={data} asked={type} />
        ) : (
          <Wait error={error} t={t} />
        )
      ) : (
        <PickWork
          scope={site || "all"}
          pick={(w) => go(requestPath, "All", "", w.projectId, { q: [requestOf("w", w.id, kind === "m" ? "LFT" : "", day), ...(kind === "m" ? [encodeURIComponent(id)] : [])].join("~") })}
          t={t}
        />
      )}
    </div>
  );
}
function PickWork({ scope, pick, t }) {
  const [search, find] = useState(""),
    { data, error } = useServerData(true, "hse/permit-work", "", { projectId: scope, search }, "", true);
  return (
    <div className="siteScroll siteList">
      <div className="kitToolbar">
        <input type="search" aria-label={t("Search the work")} placeholder={t("Search the work")} value={search} onChange={(e) => find(e.target.value)} />
      </div>
      {!data ? (
        <Wait error={error} t={t} />
      ) : (
        <section className="siteCard" data-work={data.rows.length}>
          <DeskSection title={t("For which work")} icon={Route} count={data.rows.length}>
            {!data.rows.length && (
              <p className="siteNote" role="status">
                {t("No open work with a WBS code")}
              </p>
            )}
            <ul className="siteRows">
              {data.rows.map((w) => (
                <li key={w.id}>
                  <button type="button" className="workRow sitePick deskRow" data-item={w.reference} onClick={() => pick(w)}>
                    <span>
                      <small>{[data.projects.length > 1 && w.projectId, w.reference, w.location, shortDay(w.dueOn)].filter(Boolean).join(" · ")}</small>
                      <b>{w.title}</b>
                      {w.permit && (
                        <small>
                          {w.permit.reference} · {t(w.permit.stateWord)}
                        </small>
                      )}
                    </span>
                    <span className="siteState" data-tone={w.hira ? undefined : "bad"}>
                      {w.types.join(", ") || t(w.hira ? "No permit needed" : "HIRA missing")}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </DeskSection>
        </section>
      )}
    </div>
  );
}
const flip = (set, id, on) => {
  const next = new Set(set);
  if (on) next.add(id);
  else next.delete(id);
  return next;
};
function Form({ actor, go, d, asked, waits, t }) {
  const phone = usePhone(),
    online = useOnline(),
    first = [asked, d.types.find((code) => code !== d.onWay?.type), d.types[0], "GEN", d.allTypes[0]?.code].find((code) => d.allTypes.some((x) => x.code === code)),
    [code, choose] = useState(first),
    type = d.allTypes.find((x) => x.code === code),
    [times, set] = useState({ from: localNow(type.from), to: localNow(type.to) }),
    [crew, name] = useState(() => new Set(d.crew.filter((w) => w.picked).map((w) => w.id))),
    [everyone, show] = useState(!d.crew.some((w) => w.picked)),
    [search, find] = useState(""),
    [machines, lift] = useState(() => new Set(d.machines.filter((m) => m.picked).map((m) => m.id))),
    [scaffolds, stand] = useState(() => new Set(d.scaffolds.filter((s) => s.picked && !s.words.length).map((s) => s.tag))),
    [title, write] = useState(d.title ?? ""),
    [location, put] = useState(d.location ?? ""),
    [issuer, give] = useState(d.issuers[0]?.id ?? ""),
    [urgent, hurry] = useState(""),
    [photos, take] = useState([]),
    { busy, save, error } = useEntry(actor, t),
    // The clock of the server, also when the phone lost the signal since.
    drift = useMemo(() => Date.parse(d.now) - Date.now(), [d.now]),
    [now, tick] = useState(Date.parse(d.now)),
    short = !!times.from && Date.parse(isoOf(times.from)) < now + d.noticeHours * 3600000,
    words = search.trim().toLowerCase(),
    people = d.crew.filter((w) => (everyone || w.picked || crew.has(w.id)) && nameLine(w).toLowerCase().includes(words)),
    refused = d.crew.filter((w) => crew.has(w.id) && w.words[code].length).length,
    why = type.why ? `${t("Type picked by the server")}: ${t(permitCodes[code])} (${whyWords(type.why, t)})` : null,
    id = "permit-request";
  useEffect(() => {
    const clock = setInterval(() => tick(Date.now() + drift), 30000);
    return () => clearInterval(clock);
  }, [drift]);
  const pickType = (next) => {
    const x = d.allTypes.find((y) => y.code === next);
    choose(next);
    set({ from: localNow(x.from), to: localNow(x.to) });
  };
  const submit = (e) => {
    e.preventDefault();
    save(
      {
        path: permitsPath.slice(1),
        method: "POST",
        record: ["permit", d.projectId, d.workItemId ?? d.activityId, code, times.from].join("/"),
        name: `${t("Request permit")} · ${t(permitCodes[code])} · ${location}`,
        projectId: d.projectId,
        photos,
        body: {
          projectId: d.projectId,
          ...(d.workItemId ? { workItemId: d.workItemId } : { activityId: d.activityId }),
          type: code,
          title,
          location,
          from: isoOf(times.from),
          to: isoOf(times.to),
          ...(short && { urgentReason: urgent }),
          workerIds: [...crew],
          machineIds: [...machines],
          scaffoldTags: [...scaffolds],
          ...(issuer && { issuerId: issuer }),
        },
      },
      ({ queued, result }) => {
        if (queued) return waits();
        go(permitsPath, "All", result?.id ?? "", d.projectId);
      },
    );
  };
  const press = (
    <button key="send" form={id} className="primary" disabled={busy || !crew.size}>
      {t("Send for issue")}
    </button>
  );
  return (
    <>
      <form id={id} className="siteScroll siteList permitForm" onSubmit={submit} data-type={code}>
        {why && (
          <p className="permitBar" data-tone="plain" data-why={type.why.by}>
            <b>{why}</b>
          </p>
        )}
        {d.onWay && (
          <p className="siteWarn" role="note">
            <b>{d.onWay.reference}</b> · {t(permitCodes[d.onWay.type])} · {t(d.onWay.stateWord)}
          </p>
        )}
        {type.stops.length > 0 && (
          <section className="siteCard" data-stops={type.stops.length}>
            <DeskSection title={t("The server would refuse it now")} icon={ShieldAlert} count={type.stops.length}>
              <ul className="siteRows">
                {type.stops.map((x) => (
                  <li key={x} className="hseRow siteGap">
                    {t(x)}
                  </li>
                ))}
              </ul>
            </DeskSection>
          </section>
        )}
        <div className="permitTwo">
          <div className="siteList">
            <section className="siteCard">
              <DeskSection title={t("Work")} icon={Route} summary={d.workItem ?? d.activity?.code}>
                <div className="siteForm">
                  <label>
                    {t("Work")}
                    <input name="title" required maxLength={200} value={title} onChange={(e) => write(e.target.value)} />
                  </label>
                  {!d.workItemId && (
                    <label>
                      {t("Place")}
                      <input name="location" required maxLength={200} value={location} onChange={(e) => put(e.target.value)} />
                    </label>
                  )}
                  <label>
                    {t("Permit type")}
                    <select name="type" value={code} onChange={(e) => pickType(e.target.value)}>
                      {d.allTypes.map((x) => (
                        <option key={x.code} value={x.code}>
                          {t(permitCodes[x.code])}
                          {x.needed ? " · " + t("Needed") : ""}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                {d.drawings.length > 0 && <DrawingRefChips refs={d.drawings} actor={actor} />}
                <Facts
                  rows={[
                    [t("Place"), d.workItemId ? d.location : null],
                    [t("WBS code"), [d.wbsCode, d.activity?.title].filter(Boolean).join(" · ") || null],
                    [t("Work order"), [d.workOrder, d.party].filter(Boolean).join(" · ") || null],
                    ["HIRA", d.hira ?? <span className="siteState" data-tone="bad">{t("HIRA missing")}</span>],
                    ["JSA", d.jsa ?? <span className="siteState" data-tone="bad">{t("No released JSA")}</span>],
                    [t("Permits needed"), <TypeChips key="t" types={d.types} t={t} />],
                  ]}
                />
              </DeskSection>
            </section>
            <section className="siteCard">
              <DeskSection title={t("Times")} icon={Clock3} summary={type.maxHours ? `${t("At most")} ${type.maxHours} ${t("hours")}` : null}>
                <div className="siteForm">
                  <div className="sitePair">
                    <label>
                      {t("From")}
                      <input name="from" type="datetime-local" required value={times.from} onChange={(e) => set({ ...times, from: e.target.value })} />
                    </label>
                    <label>
                      {t("To")}
                      <input name="to" type="datetime-local" required min={times.from} value={times.to} onChange={(e) => set({ ...times, to: e.target.value })} />
                    </label>
                  </div>
                  {short && (
                    <label>
                      {t("Why it is urgent")}
                      <input name="urgent" required minLength={5} maxLength={300} value={urgent} onChange={(e) => hurry(e.target.value)} />
                      <small>
                        {t("A permit is asked for before the work by")} {d.noticeHours} {t("hours")}
                      </small>
                    </label>
                  )}
                  {d.issuers.length > 0 && (
                    <label>
                      {t("Who issues it")}
                      <select name="issuer" value={issuer} onChange={(e) => give(e.target.value)}>
                        {d.issuers.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>
              </DeskSection>
            </section>
            <section className="siteCard" data-machines={machines.size} data-scaffolds={scaffolds.size}>
              <DeskSection title={t("Cranes and scaffolds")} icon={TrafficCone} count={machines.size + scaffolds.size}>
                {!d.machines.length && !d.scaffolds.length && <p className="siteNote">{t("None at this site")}</p>}
                {d.machines.map((m) => (
                  <Pick key={m.id} on={machines.has(m.id)} change={(on) => lift(flip(machines, m.id, on))} title={`${m.tag} · ${t(m.name)}`} bad={m.words[0]} good="Papers in force" t={t} />
                ))}
                {d.scaffolds.map((s) => (
                  <Pick key={s.tag} on={scaffolds.has(s.tag)} change={(on) => stand(flip(scaffolds, s.tag, on))} title={s.tag} note={s.location} bad={s.words[0]} good="Green tag" t={t} />
                ))}
              </DeskSection>
            </section>
          </div>
          <div className="siteList">
            <section className="siteCard" data-crew={crew.size} data-refused={refused}>
              <DeskSection title={t("Crew")} icon={HardHat} count={crew.size} summary={refused ? `${refused} ${t("refused")}` : null}>
                {d.labour.length > 0 && (
                  <p className="siteNote">
                    {t("Daily labour")} {shortDay(d.labour[0].day)}: {d.labour.map((x) => `${t(x.trade)} ${x.count}`).join(", ")}
                  </p>
                )}
                {refused > 0 && <p className="siteNote">{t("A refused worker is taken off the permit, with the reason")}</p>}
                {everyone && d.crew.length > 8 && (
                  <div className="kitToolbar">
                    <input type="search" aria-label={t("Search a worker")} placeholder={t("Search a worker")} value={search} onChange={(e) => find(e.target.value)} />
                  </div>
                )}
                {!d.crew.length && <p className="siteNote">{t("No worker of this party is in the register yet")}</p>}
                {people.map((w) => (
                  <Pick
                    key={w.id}
                    worker={w.code}
                    on={crew.has(w.id)}
                    change={(on) => name(flip(crew, w.id, on))}
                    title={nameLine(w)}
                    note={t(w.trade)}
                    bad={w.words[code][0]}
                    badWord="Refused"
                    good="Ready"
                    t={t}
                  />
                ))}
                {!everyone && d.crew.length > people.length && (
                  <div className="siteButtons">
                    <button type="button" onClick={() => show(true)}>
                      {t("All workers of this party")} · {d.crew.length}
                    </button>
                  </div>
                )}
              </DeskSection>
            </section>
            <section className="siteCard">
              <DeskSection title={t("Photos")} icon={Images} count={photos.length}>
                <PhotoPick {...{ actor, photos, t }} projectId={d.projectId} change={take} />
              </DeskSection>
            </section>
          </div>
        </div>
        {!online && (
          <p className="siteNote" role="note">
            {t("No signal: it is sent when there is signal")}
          </p>
        )}
        {error && <div className="siteCard">{error}</div>}
        {!phone && <div className="siteButtons permitActs">{press}</div>}
      </form>
      {phone && <PhoneActionBar t={t}>{press}</PhoneActionBar>}
    </>
  );
}
// One worker, crane or scaffold with its word: ready, or why not.
const Pick = ({ on, change, title, note = null, bad, badWord = null, good, worker = undefined, t }) => (
  <label className="permitPick" data-worker={worker} data-bad={bad ? "" : undefined}>
    <input type="checkbox" checked={on} onChange={(e) => change(e.target.checked)} />
    <span>
      <b>{title}</b>
      {(note || (bad && badWord)) && <small>{bad && badWord ? t(bad) : note}</small>}
    </span>
    <span className="siteState" data-tone={bad ? "bad" : "good"}>
      {t(bad ? (badWord ?? bad) : good)}
    </span>
  </label>
);
