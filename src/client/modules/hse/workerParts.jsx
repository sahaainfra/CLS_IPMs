// Small parts that the gate, the workers, the induction and the talks share.
import { useEffect, useId, useRef, useState } from "react";
import { Camera } from "lucide-react";
import { certificateKinds, fitness } from "../../../shared/hse";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { readCode } from "../../platform/workdesk/ScanPhotoSheet";
import { shortDay } from "../site/deskParts";
import "../site/siteOptions.css";
import "../site/workDesk.css";
import "../qa/qaTests.css";
import "./hseWorkers.css";
/** 24 hours, as on the notice board: 11:30. */
export const hour = (at) =>
  new Date(at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
export const indiaDay = (at) => new Date(at).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
/** "11:30", with its day where that is not today. */
export const momentWords = (at, today) => hour(at) + (indiaDay(at) === today ? "" : ", " + shortDay(indiaDay(at)));
export const Wait = ({ error, t }) =>
  error ? <ApiState error={error} t={t} /> : <p role="status">{t("Loading")}</p>;
// These pages are of one site. Under "Both projects" the header lets one choose.
export function useSite(scope, t, source = "hse/workers") {
  const every = scope === "all" || !scope,
    [chosen, choose] = useState(""),
    { data, error } = useServerData(every, source, "", { projectId: "all", size: 1 }),
    projects = data?.projects ?? [],
    project = every ? chosen || projects[0]?.code || "" : scope;
  return {
    project,
    error,
    select:
      every && projects.length > 1 ? (
        <select
          className="singleProject"
          aria-label={t("Project")}
          value={project}
          onChange={(e) => choose(e.target.value)}
        >
          {projects.map((p) => (
            <option key={p.code} value={p.code}>
              {p.name}
            </option>
          ))}
        </select>
      ) : null,
  };
}
// A record opens at its top. The effect returns nothing: scrollTo answers with a
// promise in newer browsers, and React would call it when the page changes.
export function useTop(id) {
  useEffect(() => {
    scrollTo(0, 0);
  }, [id]);
}
// Reads a card with the camera of the phone. The code goes to `receive`.
export function useCardCamera(receive) {
  const input = useRef(null),
    [error, fail] = useState(""),
    load = async (e) => {
      const file = e.target.files[0];
      e.target.value = "";
      if (!file) return;
      fail("");
      let code = "";
      try {
        code = await readCode(file);
      } catch {
        fail("No code is seen on the picture. Try again or type the code.");
      }
      if (code) receive(code);
    };
  return {
    open: () => input.current.click(),
    field: (
      <input ref={input} hidden type="file" accept="image/*" capture="environment" data-card onChange={load} />
    ),
    error,
  };
}
// The code of a card: read with the camera, or typed, or from a reader at a desk, or
// found by the name in the list `people`.
export function CardField({ receive, t, busy = false, press = "Use code", camera = true, people = null }) {
  const [code, type] = useState(""),
    names = useId(),
    card = useCardCamera(receive);
  return (
    <form
      className="hseCard"
      onSubmit={(e) => {
        e.preventDefault();
        if (!code.trim()) return;
        receive(code.trim());
        type("");
      }}
    >
      <input
        aria-label={t("Code on the card")}
        placeholder={t("Code on the card")}
        autoCapitalize="characters"
        autoComplete="off"
        list={people ? names : undefined}
        value={code}
        onChange={(e) => type(e.target.value)}
      />
      <button disabled={busy || !code.trim()}>{t(press)}</button>
      {camera && (
        <button type="button" aria-label={t("Scan the card")} onClick={card.open}>
          <Camera size={18} aria-hidden="true" />
        </button>
      )}
      {card.field}
      {people && (
        <datalist id={names}>
          {people.map(({ worker: w }) => (
            <option key={w.code} value={w.code}>
              {[w.name, w.trade].filter(Boolean).join(" · ")}
            </option>
          ))}
        </datalist>
      )}
      {card.error && <p role="alert">{t(card.error)}</p>}
    </form>
  );
}
export const medicalWords = (medical, t) =>
  medical ? t(fitness[medical.result]) : t("No medical check");
const endTone = (alert) => (alert === "OVER" || alert === "7" ? "bad" : alert ? undefined : "good");
// The certificates as chips: the kind, and its end where that is near or over.
export const CertificateChips = ({ list, t }) =>
  list.length > 0 && (
    <span className="hseChips">
      {list.map((c) => (
        <span key={c.kind} className="siteState" data-tone={endTone(c.alert)} data-certificate={c.kind}>
          {t(certificateKinds[c.kind])}
          {c.alert && ` · ${t(c.alert === "OVER" ? "ended" : "ends")} ${shortDay(c.validTo)}`}
        </span>
      ))}
    </span>
  );
export const Pages = ({ data, page, turn, t }) =>
  data.total > data.size && (
    <div className="siteActs">
      <button type="button" disabled={page === 1} onClick={() => turn(page - 1)}>
        {t("Previous")}
      </button>
      <button type="button" disabled={page * data.size >= data.total} onClick={() => turn(page + 1)}>
        {t("Next")}
      </button>
    </div>
  );
// The drawing of the signature pad as a file.
export function pictureFile(data) {
  const bytes = Uint8Array.from(atob(data.split(",")[1]), (c) => c.charCodeAt(0));
  return new File([bytes], "signature.jpg", { type: "image/jpeg" });
}
