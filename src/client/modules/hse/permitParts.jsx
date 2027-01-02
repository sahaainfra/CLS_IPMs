// What the pages of the permits share: the word of a permit, its line in a list, its
// times, and the photos of a form that is decided online.
import { useEffect, useState } from "react";
import { WifiOff } from "lucide-react";
import { permitCodes } from "../../../shared/hse";
import { shortDay } from "../site/deskParts";
import { hour, indiaDay } from "./workerParts";
import "./hseRisk.css";
import "./hsePermits.css";
const tones = { ACTIVE: "good", EXPIRED: "bad", REFUSED: "bad", SUSPENDED: "bad" };
export const PermitWord = ({ x, t }) => (
  <span className="siteState" data-tone={x.handbackLate ? "bad" : tones[x.state]} data-state={x.state}>
    {t(x.stateWord)}
  </span>
);
// "08:00 – 18:00", with the days where they are not one day.
export function spanWords(from, to, today = "") {
  const a = indiaDay(from),
    b = indiaDay(to);
  return a === b ? `${a === today ? "" : shortDay(a) + ", "}${hour(from)} – ${hour(to)}` : `${shortDay(a)}, ${hour(from)} – ${shortDay(b)}, ${hour(to)}`;
}
export const leftWords = (minutes, t) =>
  [minutes >= 60 && `${Math.floor(minutes / 60)} ${t("h")}`, (minutes % 60 > 0 || minutes < 60) && `${minutes % 60} ${t("min")}`].filter(Boolean).join(" ");
export const nameLine = (w) => [w.name, w.code].filter(Boolean).join(" · ");
/** One permit in a list. @param {any} props */
export const PermitRow = ({ x, open, many = false, today = "", word = null, t }) => (
  <button type="button" className="workRow sitePick deskRow" data-permit={x.reference} onClick={() => open(x)}>
    <span>
      <small>{[many && x.projectId, x.reference, t(permitCodes[x.type])].filter(Boolean).join(" · ")}</small>
      <b>{x.title}</b>
      <small>{[x.location, spanWords(x.from, x.to, today)].filter(Boolean).join(" · ")}</small>
      {x.waitingWith.length > 0 && (
        <small>
          {t("With")} {x.waitingWith.join(", ")}
        </small>
      )}
      {x.refusedReason && <small className="siteGap">{x.refusedReason}</small>}
      {x.handbackLate && <small className="siteGap">{t("The time to hand it back is over")}</small>}
    </span>
    {word ?? <PermitWord x={x} t={t} />}
  </button>
);
// Decisions are made online only; without signal the page says so instead of failing.
export function useOnline() {
  const [on, set] = useState(navigator.onLine);
  useEffect(() => {
    const now = () => set(navigator.onLine);
    window.addEventListener("online", now);
    window.addEventListener("offline", now);
    return () => {
      window.removeEventListener("online", now);
      window.removeEventListener("offline", now);
    };
  }, []);
  return on;
}
export const OfflineNote = ({ t }) => (
  <p className="siteWarn" role="note">
    <WifiOff size={15} aria-hidden="true" /> {t("No signal. A permit is decided online only.")}
  </p>
);
export function Pictures({ list, label, t }) {
  return (
    list.length > 0 && (
      <div className="permitPhotos" data-photos={list.length}>
        {label && <b>{t(label)}</b>}
        <div>
          {list.map((f, n) => (
            <a key={f.id} href={f.url} target="_blank" rel="noreferrer" aria-label={`${t("Photo")} ${n + 1}`}>
              {f.preview ? <img src={f.preview} alt="" /> : f.name}
            </a>
          ))}
        </div>
      </div>
    )
  );
}
