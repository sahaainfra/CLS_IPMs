// The safety plan of a project: who is called, the hospital and its way, where people
// gather, first aid, fire and the permits in use. The approved revision is in force.
import { useState } from "react";
import { Flame, LifeBuoy, MapPin, ShieldCheck } from "lucide-react";
import { plansPath } from "../../../shared/hseRisk";
import { fullDate } from "../../../shared/longDate";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { ProjectPick } from "../qa/contractParts";
import { EntryForm, FilePick, uploadAll, whole } from "../qa/testParts";
import { Facts } from "../site/deskParts";
import { figure, milliOf } from "./checkParts";
import { keyed, MoreRows, PaperPage, PaperWord, PermitPicks, stepFacts, TypeChips } from "./riskParts";
const way = (h, t) =>
  [h?.metres !== null && h?.metres !== undefined && figure(h.metres) + " km", h?.minutes && `${h.minutes} ${t("minutes")}`, h?.phone].filter(Boolean).join(" · ");
const Row = ({ x, t }) => (
  <span>
    <small>{`${x.projectId} · ${x.reference} Rev ${x.revision}`}</small>
    <b>{x.title}</b>
    <small>{[x.emergency.hospital?.name, x.permitTypes.join(", ")].filter(Boolean).join(" · ")}</small>
  </span>
);
const Tools = ({ list, t }) =>
  list.length > 0 && (
    <ul className="siteRows">
      {list.map((x) => (
        <li key={x.tag} className="hseRow">
          <span>
            <b>{x.tag}</b>
            <small>{x.location}</small>
          </span>
          {x.validTo && (
            <span className="siteState" data-tone={x.over ? "bad" : "good"}>
              {t(x.over ? "ended" : "Valid until")} {fullDate(x.validTo)}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
function Paper({ d, buttons, t }) {
  const e = d.emergency;
  return (
    <>
      <section className="siteCard">
        <DeskSection title={`${d.reference} Rev ${d.revision}`} icon={ShieldCheck} summary={d.projectId}>
          <div className="siteHead">
            <h3>{d.title}</h3>
            <PaperWord x={d} t={t} />
          </div>
          <Facts rows={[[t("Permits in use"), <TypeChips key="p" types={d.permitTypes} t={t} />], ...stepFacts(d, t)]} />
          {d.sentBack && d.state === "DRAFT" && (
            <p className="siteWarn" role="note">
              <b>{t("Sent back")}</b> · {d.sentBack}
            </p>
          )}
          {buttons}
        </DeskSection>
      </section>
      <section className="siteCard" data-emergency={e.contacts.length}>
        <DeskSection title={t("In an emergency")} icon={LifeBuoy}>
          <ul className="siteRows">
            {e.contacts.map((c) => (
              <li key={c.name} className="hseRow">
                <span>
                  <b>{c.name}</b>
                  {c.role && <small>{c.role}</small>}
                </span>
                {c.phone ? <a href={"tel:" + c.phone.replace(/[^0-9+]/g, "")}>{c.phone}</a> : <span>—</span>}
              </li>
            ))}
          </ul>
          <Facts
            rows={[
              [t("Nearest hospital"), e.hospital.name],
              [t("Distance and time"), way(e.hospital, t)],
              [t("First aiders"), e.aiders.map((a) => [a.name, a.phone].filter(Boolean).join(" ")).join(", ")],
              [t("First aid"), e.firstAid],
            ]}
          />
          <Tools list={d.boxes} t={t} />
        </DeskSection>
      </section>
      <section className="siteCard" data-assembly={e.assembly.length}>
        <DeskSection title={t("Assembly points")} icon={MapPin} count={e.assembly.length}>
          <ul className="riskPlaces">
            {e.assembly.map((a) => (
              <li key={a.place}>
                <b>{a.place}</b>
                {a.photo ? (
                  <a href={a.photo.url} target="_blank" rel="noreferrer">
                    <img src={a.photo.preview ?? a.photo.url} alt={t("Map of") + " " + a.place} />
                  </a>
                ) : (
                  <small>{t("No map photo yet")}</small>
                )}
              </li>
            ))}
          </ul>
        </DeskSection>
      </section>
      <section className="siteCard">
        <DeskSection title={t("Fire")} icon={Flame} count={d.extinguishers.length}>
          {e.fire && <p className="siteNote">{e.fire}</p>}
          <Tools list={d.extinguishers} t={t} />
        </DeskSection>
      </section>
    </>
  );
}
const Words = ({ label, value, set, t, ...more }) => (
  <label>
    {t(label)}
    <input maxLength={200} {...more} value={value ?? ""} onChange={(e) => set(e.target.value)} />
  </label>
);
function Form({ projects, project, old = null, revises = false, ...props }) {
  const { t, actor } = props,
    e = old?.emergency,
    [code, choose] = useState(old?.projectId ?? (projects.some((p) => p.code === project) ? project : projects[0].code)),
    [types, permit] = useState(old?.permitTypes ?? []),
    [contacts, call] = useState(keyed(e?.contacts ?? [{ name: "" }])),
    [assembly, gather] = useState(keyed(e?.assembly ?? [{ place: "" }])),
    [aiders, aid] = useState(keyed(e?.aiders));
  return (
    <EntryForm
      {...props}
      wide
      title={t(old ? (revises ? "New revision" : "Change draft") : "New safety plan")}
      press="Save draft"
      save={async (v, send) => {
        const points = [];
        for (const { place, fileId, files } of assembly)
          points.push({
            place,
            fileId: files?.length
              ? (await uploadAll(actor, files.map((f) => ({ ...f, photo: { ...f.photo, facts: { ...f.photo.facts, projectId: code, purpose: "OTHER" } } }))))[0]
              : (fileId ?? null),
          });
        const body = {
          projectId: code,
          title: v.title,
          permitTypes: types,
          emergency: {
            contacts: contacts.map(({ name, role, phone }) => ({ name, role, phone })),
            hospital: { name: v.hospital, metres: milliOf(v.km), minutes: whole(v.minutes), phone: v.hospitalPhone },
            assembly: points,
            aiders: aiders.map(({ name, phone }) => ({ name, phone })),
            firstAid: v.firstAid,
            fire: v.fire,
          },
        };
        return old && !revises
          ? send("hse/plans/" + old.id, { ...body, version: old.version }, { method: "PUT" })
          : send("hse/plans", { ...body, ...(revises && { revisionOf: old.reference }) });
      }}
    >
      {!old && projects.length > 1 && <ProjectPick {...{ projects, t }} value={code} change={choose} />}
      <label>
        {t("Title")}
        <input name="title" required maxLength={200} defaultValue={old?.title ?? t("Site safety plan")} />
      </label>
      <MoreRows rows={contacts} change={call} empty={{ name: "" }} add="Add a contact" legend="Who is called" least={1} t={t}>
        {(c, set) => (
          <>
            <Words label="Name" required value={c.name} set={(name) => set({ name })} t={t} />
            <div className="sitePair">
              <Words label="Role" value={c.role} set={(role) => set({ role })} t={t} />
              <Words label="Phone" type="tel" value={c.phone} set={(phone) => set({ phone })} t={t} />
            </div>
          </>
        )}
      </MoreRows>
      <label>
        {t("Nearest hospital")}
        <input name="hospital" required maxLength={200} defaultValue={e?.hospital?.name ?? ""} />
      </label>
      <div className="sitePair">
        <label>
          {t("Distance, km")}
          <input name="km" inputMode="decimal" pattern="\d{1,3}(\.\d{1,3})?" defaultValue={e?.hospital?.metres ? e.hospital.metres / 1000 : ""} />
        </label>
        <label>
          {t("Minutes by car")}
          <input name="minutes" type="number" min="0" max="1000" defaultValue={e?.hospital?.minutes ?? ""} />
        </label>
      </div>
      <label>
        {t("Phone of the hospital")}
        <input name="hospitalPhone" type="tel" maxLength={30} defaultValue={e?.hospital?.phone ?? ""} />
      </label>
      <MoreRows rows={assembly} change={gather} empty={{ place: "" }} add="Add an assembly point" legend="Assembly points" least={1} t={t}>
        {(a, set) => (
          <>
            <Words label="Place" required value={a.place} set={(place) => set({ place })} t={t} />
            <FilePick actor={actor} projectId={code} files={a.files ?? []} change={(files) => set({ files })} t={t} label={a.photo ? "New map photo" : "Map photo"} many={false} />
          </>
        )}
      </MoreRows>
      <MoreRows rows={aiders} change={aid} empty={{ name: "" }} add="Add a first aider" legend="First aiders" t={t}>
        {(a, set) => (
          <div className="sitePair">
            <Words label="Name" required value={a.name} set={(name) => set({ name })} t={t} />
            <Words label="Phone" type="tel" value={a.phone} set={(phone) => set({ phone })} t={t} />
          </div>
        )}
      </MoreRows>
      <label>
        {t("First-aid boxes")}
        <textarea name="firstAid" rows={2} maxLength={500} defaultValue={e?.firstAid ?? ""} />
      </label>
      <label>
        {t("How a fire is fought")}
        <textarea name="fire" required rows={2} maxLength={500} defaultValue={e?.fire ?? ""} />
      </label>
      <PermitPicks picked={types} change={permit} t={t} />
    </EntryForm>
  );
}
export default function SafetyPlan(props) {
  return (
    <PaperPage
      {...props}
      path={plansPath}
      heading="Safety plan"
      one="Safety plan"
      newLabel="New safety plan"
      glyph={<ShieldCheck />}
      {...{ Row, Paper, Form }}
    />
  );
}
