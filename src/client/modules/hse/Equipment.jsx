// The safety equipment of a site with its end and its monthly check, and the papers of
// the cranes and lifting machines from Plant & Machinery.
import { useEffect, useState } from "react";
import { Flame, Plus, TowerControl } from "lucide-react";
import { equipmentKinds } from "../../../shared/hse";
import { inspectionsPath, observationsPath } from "../../../shared/hseChecks";
import { fullDate } from "../../../shared/longDate";
import { todayIST } from "../../../shared/today";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { EntryForm } from "../qa/testParts";
import { shortDay, SiteQueue } from "../site/deskParts";
import { sitesPath, useCheckForm } from "./checkParts";
import { useSite, Wait } from "./workerParts";
import { hseText } from "./words";
const paperNames = { LOAD_TEST: "Load test", THIRD_PARTY_INSPECTION: "Third-party inspection", OPERATOR_LICENCE: "Licence of the operator" };
export default function Equipment({ actor, go, route, scope }) {
  const t = hseText(actor.language),
    phone = usePhone(),
    site = useSite(scope, t, sitesPath),
    { project } = site,
    [version, bump] = useState(0),
    [doing, act] = useState(null),
    refresh = () => bump((n) => n + 1),
    { data, error } = useServerData(!!project, "hse/equipment", "", { projectId: project }, String(version), true),
    lifting = useServerData(!!project, "hse/lifting-machines", "", { projectId: project }, String(version), true).data,
    mine = useCheckForm(actor, "hse/inspections/form", project, !!data?.can.edit, version),
    today = todayIST(),
    typeOf = (x) => mine.form?.schedules.find((s) => s.subject === (x.kind === "EXTINGUISHER" ? "EXTINGUISHER" : "EQUIPMENT")),
    add = data?.can.edit && (
      <button type="button" className={phone ? "primary" : "siteView"} onClick={() => act("new")}>
        <Plus size={16} aria-hidden="true" />
        {t("Add equipment")}
      </button>
    ),
    close = () => act(null),
    done = () => {
      close();
      refresh();
    };
  useEffect(() => {
    window.addEventListener("cls-files-synced", refresh);
    return () => window.removeEventListener("cls-files-synced", refresh);
  }, []);
  return (
    <div className="sitePage hseChecks">
      <PageHeader
        title={t("Safety equipment")}
        parent={t("Safety")}
        glyph={<Flame />}
        t={t}
        back={() => go("/home", "All", "", scope)}
        project={site.select}
        primary={phone ? null : add || null}
      />
      <SiteQueue actor={actor} project={project} />
      {!data ? (
        <Wait error={error ?? site.error} t={t} />
      ) : (
        <div className="siteScroll hseStack">
          <section className="siteCard" data-total={data.rows.length}>
            <DeskSection title={t("Fire extinguishers, first aid and spill kits")} icon={Flame} count={data.rows.length}>
              {!data.rows.length && <p className="siteNote">{t("No equipment is written down yet")}</p>}
              <ul className="siteRows checkGrid">
                {data.rows.map((x) => (
                  <li key={x.id} className="checkItem" data-equipment={x.tag} data-opened={x.id === route.id || undefined}>
                    <div className="hseRow">
                      <span>
                        <b>{x.tag}</b>
                        <small>{[t(equipmentKinds[x.kind]), x.location, x.party].filter(Boolean).join(" · ")}</small>
                        <small>
                          {[x.checkedOn && t("Checked") + " " + shortDay(x.checkedOn), t("next check") + " " + shortDay(x.checkDue)].filter(Boolean).join(" · ")}
                        </small>
                      </span>
                      <span className="siteState" data-tone={x.over ? "bad" : "good"}>
                        {t(x.over ? "Expired" : "Valid to")} {shortDay(x.expiresOn)}
                      </span>
                    </div>
                    {data.can.edit && (
                      <div className="siteButtons">
                        <button
                          type="button"
                          disabled={!typeOf(x)}
                          onClick={() => go(inspectionsPath, "All", "", project, { q: typeOf(x).code + "~" + encodeURIComponent(x.id) })}
                        >
                          {t("Check")}
                        </button>
                        <button type="button" onClick={() => act(x)}>
                          {t("New date")}
                        </button>
                        {x.over && (
                          <button type="button" onClick={() => go(observationsPath, "All", "new", project, { q: "equipment~" + x.id })}>
                            {t("Raise observation")}
                          </button>
                        )}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </DeskSection>
          </section>
          {lifting && (
            <section className="siteCard" data-lifting={lifting.rows.length}>
              <DeskSection title={t("Cranes and lifting machines")} icon={TowerControl} count={lifting.rows.length}>
                <p className="siteNote">
                  {t(
                    lifting.on
                      ? "The papers come from Plant & Machinery. A machine whose paper is over cannot be named on a lifting permit."
                      : "The papers come from Plant & Machinery. They are not asked for on a lifting permit at this site.",
                  )}
                </p>
                <ul className="siteRows checkGrid">
                  {lifting.rows.map((m) => (
                    <li key={m.id} className="checkItem" data-machine={m.tag}>
                      <div className="hseRow">
                        <span>
                          <b>{m.tag}</b>
                          <small>{[t(m.name), m.operator].filter(Boolean).join(" · ")}</small>
                        </span>
                      </div>
                      <p className="hseChips checkPapers">
                        {m.papers.map((p) => (
                          <span key={p.type} className="siteState" data-paper={p.type} data-tone={["OVER", "MISSING"].includes(p.alert) ? "bad" : p.alert ? undefined : "good"}>
                            {t(paperNames[p.type])} · {p.validTo ? `${t(p.alert === "OVER" ? "ended" : "valid to")} ${fullDate(p.validTo)}` : t("missing")}
                          </span>
                        ))}
                      </p>
                    </li>
                  ))}
                </ul>
              </DeskSection>
            </section>
          )}
        </div>
      )}
      {phone && add && <PhoneActionBar t={t}>{add}</PhoneActionBar>}
      {doing === "new" && (
        <EntryForm
          {...{ close, done, t }}
          title={t("Add equipment")}
          save={(v, send) =>
            send("hse/equipment", { projectId: project, tag: v.tag, kind: v.kind, location: v.location, expiresOn: v.expiresOn, subcontractorId: v.subcontractorId || undefined })
          }
        >
          <label>
            {t("Tag")}
            <input name="tag" required maxLength={30} autoCapitalize="characters" />
          </label>
          <label>
            {t("Kind")}
            <select name="kind">
              {Object.entries(equipmentKinds).map(([k, word]) => (
                <option key={k} value={k}>
                  {t(word)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("Place")}
            <input name="location" required maxLength={200} />
          </label>
          <label>
            {t("Party of this place")}
            <select name="subcontractorId">
              <option value="">{t("Our own people")}</option>
              {[...new Map((mine.form?.parties ?? []).map((p) => [p.subcontractorId, p.name]))].map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("Valid until")}
            <input name="expiresOn" type="date" required />
          </label>
        </EntryForm>
      )}
      {doing && doing !== "new" && (
        <EntryForm {...{ close, done, t }} title={t("New date") + " · " + doing.tag} save={(v, send) => send(`hse/equipment/${doing.id}/renew`, { expiresOn: v.expiresOn })}>
          <p className="siteNote">{t("After it is filled again or replaced")}</p>
          <label>
            {t("Valid until")}
            <input name="expiresOn" type="date" required min={today > doing.expiresOn ? today : doing.expiresOn} />
          </label>
        </EntryForm>
      )}
    </div>
  );
}
