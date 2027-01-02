// The crew is briefed on the phone: each step is read and ticked, then each worker shows
// the own card or signs. Without signal the entries wait on this phone.
import { useEffect, useState } from "react";
import { Check, HardHat, ListOrdered, PenLine } from "lucide-react";
import { briefWays, jsaPath } from "../../../shared/hseRisk";
import { cardCode } from "./gateList";
import { Overlay } from "../../platform/shell/ShellParts";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { PageHeader } from "../../platform/workdesk/PageHeader";
import { Pad } from "../core/MySignature";
import { SiteQueue, useEntry } from "../site/deskParts";
import { CardField, pictureFile, useTop, Wait } from "./workerParts";
import { hseText } from "./words";
import "./hseRisk.css";
export default function JsaBrief({ actor, go, route, scope }) {
  const t = hseText(actor.language),
    [version, bump] = useState(0),
    { data: d, error } = useServerData(true, "hse/jsa/" + route.id, "", undefined, String(version), true),
    back = () => go(jsaPath, "All", route.id, scope);
  useTop(route.id);
  useEffect(() => {
    const again = () => bump((n) => n + 1);
    window.addEventListener("cls-files-synced", again);
    return () => window.removeEventListener("cls-files-synced", again);
  }, []);
  return (
    <div className="sitePage hseRisk">
      <PageHeader title={t("Brief the crew")} parent={d?.reference ?? "JSA"} glyph={<HardHat />} t={t} back={back} />
      {d && <SiteQueue actor={actor} project={d.projectId} />}
      {d ? <Brief key={d.id} {...{ actor, d, t }} refresh={() => bump((n) => n + 1)} /> : <Wait error={error} t={t} />}
    </div>
  );
}
function Brief({ actor, d, refresh, t }) {
  const [told, tick] = useState(new Set(d.briefed)),
    [kept, keep] = useState(new Map()),
    [signing, sign] = useState(null),
    [picture, draw] = useState(""),
    [words, say] = useState(""),
    { busy, save, error } = useEntry(actor, t),
    all = told.size === d.steps.length,
    how = (w) => w.how ?? kept.get(w.code),
    signed = d.crew.filter(how).length;
  const confirm = (code, way, signature = "") =>
    save(
      {
        path: `hse/jsa/${d.id}/brief`,
        method: "POST",
        // Each worker is an entry of its own: none takes the place of another.
        record: `jsa/${d.id}/${code}`,
        name: `${d.reference} · ${t("Briefed")} · ${code}`,
        projectId: d.projectId,
        photos: signature ? [{ file: pictureFile(signature), facts: { projectId: d.projectId, purpose: "OTHER" } }] : [],
        body: { steps: [...told], crew: [{ code, how: way, ...(signature && { signature: 0 }) }] },
      },
      (answer) => {
        sign(null);
        draw("");
        if (answer.conflict) return refresh();
        keep((now) => new Map(now).set(code, way));
        say(answer.queued ? "Saved on this phone. It goes when there is signal." : "");
        if (!answer.queued) refresh();
      },
    );
  const card = (text) => {
    const code = cardCode(text),
      w = d.crew.find((x) => x.code === code);
    if (w && how(w)) return say("This worker is briefed already");
    say("");
    confirm(code, "CARD");
  };
  return (
    <div className="siteList siteScroll hseTwo">
      <section className="siteCard" data-told={told.size}>
        <DeskSection title={t("Read and tick each step")} icon={ListOrdered} count={`${told.size}/${d.steps.length}`}>
          <p className="siteNote">
            <b>{d.title}</b> · {d.location}
          </p>
          <ul className="riskTicks">
            {d.steps.map((s, n) => (
              <li key={n}>
                <button
                  type="button"
                  className="workRow"
                  aria-pressed={told.has(n)}
                  disabled={d.briefed.includes(n)}
                  onClick={() =>
                    tick((now) => {
                      const next = new Set(now);
                      if (next.has(n)) next.delete(n);
                      else next.add(n);
                      return next;
                    })
                  }
                >
                  <span className="riskTick" aria-hidden="true">
                    {told.has(n) && <Check size={18} />}
                  </span>
                  <span>
                    <b>
                      {n + 1}. {s.step}
                    </b>
                    <small>{s.controls}</small>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </DeskSection>
      </section>
      <section className="siteCard" data-crew={d.crew.length} data-signed={signed}>
        <DeskSection title={t("Crew")} icon={HardHat} count={`${signed}/${d.crew.length}`}>
          {!all && <p className="siteNote">{t("After the last step each worker shows the card or signs")}</p>}
          {words && (
            <p className="siteNote" role="status">
              {t(words)}
            </p>
          )}
          {error}
          {all && <CardField receive={card} busy={busy} press="Briefed" t={t} />}
          <ul className="siteRows">
            {d.crew.map((w) => (
              <li key={w.id} className="hseRow" data-worker={w.code}>
                <span>
                  <b>{[w.code, w.name].filter(Boolean).join(" · ")}</b>
                  <small>{t(w.trade)}</small>
                </span>
                {how(w) ? (
                  <span className="siteState" data-tone="good">
                    {t(briefWays[how(w)])}
                  </span>
                ) : (
                  <button type="button" disabled={!all || busy} onClick={() => sign(w)}>
                    <PenLine size={15} aria-hidden="true" />
                    {t("Sign")}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </DeskSection>
      </section>
      {signing && (
        <Overlay title={t("Signature or thumb mark") + " · " + signing.code} close={() => sign(null)} t={t}>
          <div className="siteForm hseSign">
            <p>{t("The steps were explained to me and I work by them")}</p>
            <Pad t={t} change={draw} />
            {error}
            <div className="siteActs">
              <button type="button" onClick={() => sign(null)}>
                {t("Close")}
              </button>
              <button type="button" className="primary" disabled={!picture || busy} onClick={() => confirm(signing.code, "SIGN", picture)}>
                {t("Save")}
              </button>
            </div>
          </div>
        </Overlay>
      )}
    </div>
  );
}
