// What the maker writes in a report: the weather and the remarks. With a report it
// stands inside its sections; without signal it is a page of its own, and the
// server fills the figures when the entry goes out.
import { useState } from "react";
import { CloudSun, FileText } from "lucide-react";
import { dprSections, weathers } from "../../../shared/siteDpr";
import { fullDate } from "../../../shared/longDate";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { shortDay, SiteQueue, useEntry } from "./deskParts";
import "./dpr.css";
/** The words of a report while they are written. `of` is what stands on the server. */
export function useWords(of) {
  const [mine, set] = useState(null),
    words = mine ?? {
      weather: of?.weather ?? "",
      temperature: of?.temperatureC ?? "",
      remarks: of?.remarks ?? {},
    };
  return {
    words,
    touched: mine !== null,
    reset: () => set(null),
    change: (more) => set({ ...words, ...more }),
    remark: (section, text) =>
      set({ ...words, remarks: { ...words.remarks, [section]: text } }),
    body: () => ({
      weather: words.weather || null,
      temperatureC:
        words.temperature === "" ? null : Math.round(Number(words.temperature)),
      remarks: words.remarks,
    }),
  };
}
export function Weather({ words, change, t }) {
  return (
    <div className="siteForm dprWeather">
      <label>
        {t("Weather")}
        <select
          value={words.weather}
          onChange={(e) => change({ weather: e.target.value })}
        >
          <option value="">{t("Choose")}</option>
          {Object.entries(weathers).map(([k, label]) => (
            <option key={k} value={k}>
              {t(label)}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t("Temperature °C")}
        <input
          type="number"
          inputMode="numeric"
          min="-30"
          max="60"
          step="1"
          value={words.temperature}
          onChange={(e) => change({ temperature: e.target.value })}
        />
      </label>
    </div>
  );
}
export function Remark({ section, words, remark, t }) {
  return (
    <div className="siteForm dprRemark">
      <label>
        {t("Remarks")}
        <textarea
          rows={2}
          maxLength={1000}
          aria-label={t("Remarks") + " · " + t(dprSections[section])}
          value={words.remarks[section] ?? ""}
          onChange={(e) => remark(section, e.target.value)}
        />
      </label>
    </div>
  );
}
export function DprWords({ actor, t, projectId, day, open, back }) {
  const phone = usePhone(699),
    { words, change, remark, body } = useWords(null),
    { busy, save, error } = useEntry(actor, t),
    store = (send) =>
      save(
        {
          path: "site/dprs",
          method: "POST",
          record: ["dpr", projectId, day].join("/"),
          name: t("Daily progress report") + " · " + shortDay(day),
          projectId,
          body: { projectId, day, ...body(), ...(send && { send: true }) },
        },
        (r) => (r.queued || r.conflict ? back() : open(r.result.id, projectId)),
      ),
    buttons = [
      <button
        key="send"
        type="button"
        className="primary"
        disabled={busy}
        onClick={() => store(true)}
      >
        {t("Send to CM")}
      </button>,
      <button
        key="save"
        type="button"
        disabled={busy}
        onClick={() => store(false)}
      >
        {t("Save")}
      </button>,
    ];
  return (
    <div className="sitePage">
      <PageHeader
        title={t("Daily progress report")}
        parent={t("Daily progress report")}
        glyph={<FileText />}
        t={t}
        back={back}
      />
      <SiteQueue actor={actor} project={projectId} />
      <section className="siteCard siteScroll" data-write={day}>
        <DeskSection title={fullDate(day)} icon={CloudSun}>
          <p className="siteNote">
            {t(
              "The figures come from the records of the day when the signal is back. Write only what happened.",
            )}
          </p>
          <Weather {...{ words, change, t }} />
          <Remark section="GENERAL" {...{ words, remark, t }} />
          {error}
          {!phone && <div className="siteButtons">{buttons}</div>}
        </DeskSection>
      </section>
      {phone && <PhoneActionBar t={t}>{buttons}</PhoneActionBar>}
    </div>
  );
}
