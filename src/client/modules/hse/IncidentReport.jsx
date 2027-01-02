// The two-minute report of an incident or a near miss: what it was, a photo, where, what
// happened and who. It starts without signal too and goes out later; then the page says who
// was told.
import { useEffect, useState } from "react";
import { CircleCheckBig, Flame, HeartPulse, Leaf, MapPin, Package, Siren, TriangleAlert, WifiOff } from "lucide-react";
import { harmWords, incidentsPath, reportPath, reportTypes } from "../../../shared/hseIncidents";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { isoOf, localNow } from "../qa/contractParts";
import { PhotoPick, SiteQueue, useEntry } from "../site/deskParts";
import { Voice } from "../updates/Voice";
import { keptWords, place, useCheckForm } from "./checkParts";
import { useOnline } from "./permitParts";
import { useSite, useTop } from "./workerParts";
import { hseText } from "./words";
import "./hseIncidents.css";
const icons = { INJURY: HeartPulse, NEAR_MISS: TriangleAlert, DAMAGE: Package, FIRE: Flame, ENVIRONMENT: Leaf };
export default function IncidentReport({ actor, go, scope }) {
  const t = hseText(actor.language),
    site = useSite(scope, t, "hse/incident-sites"),
    { project } = site,
    { form } = useCheckForm(actor, "hse/incidents/form", project, !!project),
    [sent, tell] = useState(null),
    [round, again] = useState(0);
  useTop(sent ? "sent" : "form");
  return (
    <div className="sitePage hseIncidents">
      <PageHeader title={t("Report an incident")} parent={t("Safety")} glyph={<Siren />} t={t} back={() => go("/home", "All", "", scope)} project={sent ? null : site.select} phoneAction />
      <SiteQueue actor={actor} project={project || "all"} />
      {sent ? (
        <Sent
          {...{ sent, t }}
          see={sent.result?.can.see ? () => go(incidentsPath, "All", sent.result.id, sent.projectId) : null}
          more={() => {
            tell(null);
            again(round + 1);
            go(reportPath, "All", "", scope);
          }}
        />
      ) : (
        <Form key={project + round} {...{ actor, project, t }} form={form} done={(x) => tell({ ...x, projectId: project })} />
      )}
    </div>
  );
}
// "Reported to Anil R and Ramya D", or kept on the phone.
function Sent({ sent, see, more, t }) {
  const { result, queued } = sent,
    phone = usePhone(),
    buttons = [
      see && (
        <button key="see" type="button" className="primary" onClick={see}>
          {t("Open the incident")}
        </button>
      ),
      <button key="more" type="button" className={see ? undefined : "primary"} onClick={more}>
        {t("Report another one")}
      </button>,
    ].filter(Boolean);
  return (
    <>
      <div className="siteScroll siteList">
        <section className="siteCard incSent" role="status" data-sent={result?.reference ?? (queued ? "kept" : "")}>
          {result ? <CircleCheckBig size={28} aria-hidden="true" /> : <WifiOff size={28} aria-hidden="true" />}
          <h3>{result ? `${result.reference} · ${t(result.kindWord)}` : t(keptWords)}</h3>
          {result?.told.length > 0 && (
            <p>
              {t("Reported to")}: <b>{result.told.join(", ")}</b>
            </p>
          )}
          {result?.stopped && (
            <p className="siteGap">
              {t("The work at this place stands still")}
              {result.permitsStopped.length > 0 && `: ${result.permitsStopped.map((p) => p.reference).join(", ")}`}
            </p>
          )}
        </section>
        {!phone && <div className="siteButtons">{buttons}</div>}
      </div>
      {phone && <PhoneActionBar t={t}>{buttons}</PhoneActionBar>}
    </>
  );
}
function Form({ actor, project, form, done, t }) {
  const phone = usePhone(),
    online = useOnline(),
    { busy, save, error } = useEntry(actor, t),
    [type, pick] = useState("NEAR_MISS"),
    [harm, hurt] = useState("FIRST_AID"),
    [photos, change] = useState([]),
    [voice, record] = useState(null),
    [at, set] = useState(() => localNow()),
    [v, write] = useState({ location: "", words: "", people: "", firstAid: "", workOrderId: "" }),
    put = (key) => (e) => write({ ...v, [key]: e.target.value }),
    id = "incident-report";
  // Another site has other parties.
  useEffect(() => {
    write((now) => ({ ...now, workOrderId: "" }));
  }, [project]);
  async function submit(e) {
    e.preventDefault();
    const now = new Date(),
      when = new Date(isoOf(at)),
      here = await place();
    save(
      {
        path: incidentsPath.slice(1),
        method: "POST",
        record: "incident/" + project + "/" + now.toISOString(),
        name: `${t("Incident")} · ${t(reportTypes[type].label)} · ${v.location}`,
        projectId: project,
        photos: voice ? [...photos, voice] : photos,
        body: {
          projectId: project,
          type,
          ...(type === "INJURY" && { kind: harm }),
          // The minute of the field is not later than now.
          happenedAt: (when > now ? now : when).toISOString(),
          location: v.location,
          words: v.words,
          ...(v.people && { people: v.people }),
          ...(v.firstAid && { firstAid: v.firstAid }),
          ...(v.workOrderId && { workOrderId: v.workOrderId }),
          ...(here && { place: here }),
        },
      },
      done,
    );
  }
  const press = (
    <button key="send" form={id} className="primary" disabled={busy || !project}>
      {t("Send")}
    </button>
  );
  return (
    <>
      <form id={id} className="siteScroll siteList hseTwo" onSubmit={submit} data-type={type}>
        <div className="siteList">
          <section className="siteCard">
            <DeskSection title={t("What was it")} icon={Siren}>
              <div className="incTypes" role="group" aria-label={t("What was it")}>
                {Object.entries(reportTypes).map(([k, x]) => {
                  const Icon = icons[k];
                  return (
                    <button key={k} type="button" data-kind={k} aria-pressed={type === k} onClick={() => pick(k)}>
                      <Icon size={20} aria-hidden="true" />
                      {t(x.label)}
                    </button>
                  );
                })}
              </div>
              {type === "INJURY" && (
                <div className="siteForm">
                  <label>
                    {t("How bad is it")}
                    <select name="harm" value={harm} onChange={(e) => hurt(e.target.value)}>
                      {Object.entries(harmWords).map(([k, words]) => (
                        <option key={k} value={k}>
                          {t(words)}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              )}
            </DeskSection>
          </section>
          <section className="siteCard" data-photos={photos.length} data-voice={voice ? 1 : 0}>
            <DeskSection title={t("Photo and voice")} icon={MapPin} count={photos.length + (voice ? 1 : 0)}>
              <PhotoPick {...{ actor, photos, change, t }} projectId={project} />
              <div className="siteForm incVoice">
                <Voice receive={record} context={{ projectId: project, purpose: "VOICE_NOTE" }} language={actor.language} />
                {voice && <p className="siteNote">{t("The voice note is added")}</p>}
              </div>
              <p className="siteNote">
                <MapPin size={15} aria-hidden="true" /> {t("The place of the phone is saved with the entry")}
              </p>
            </DeskSection>
          </section>
        </div>
        <section className="siteCard">
          <DeskSection title={t("Where, what and who")} icon={TriangleAlert}>
            <div className="siteForm">
              <label>
                {t("Place")}
                <input name="location" required maxLength={200} list="incident-places" value={v.location} onChange={put("location")} />
              </label>
              <datalist id="incident-places">
                {(form?.places ?? []).map((x) => (
                  <option key={x} value={x} />
                ))}
              </datalist>
              <label>
                {t("What happened")}
                <textarea name="words" required rows={3} maxLength={1000} value={v.words} onChange={put("words")} />
              </label>
              <label>
                {t("When")}
                <input name="at" type="datetime-local" required value={at} onChange={(e) => set(e.target.value)} />
              </label>
              <label>
                {t("Who was hurt or near: codes on the cards")}
                <input name="people" maxLength={300} value={v.people} onChange={put("people")} />
              </label>
              <label>
                {t("First aid given")}
                <input name="firstAid" maxLength={500} value={v.firstAid} onChange={put("firstAid")} />
              </label>
              {form?.parties.length > 0 && (
                <label>
                  {t("Party")}
                  <select name="workOrderId" value={v.workOrderId} onChange={put("workOrderId")}>
                    <option value="">{t("Not known")}</option>
                    {form.parties.map((p) => (
                      <option key={p.workOrderId} value={p.workOrderId}>
                        {p.name} ({p.reference})
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {!online && (
                <p className="siteNote" role="note">
                  {t("No signal: it is sent when there is signal")}
                </p>
              )}
              {error}
              {!phone && <div className="siteActs">{press}</div>}
            </div>
          </DeskSection>
        </section>
      </form>
      {phone && <PhoneActionBar t={t}>{press}</PhoneActionBar>}
    </>
  );
}
