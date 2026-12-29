import { SlidersHorizontal } from "lucide-react";
import { useState } from "react";
import { modelsPath } from "../../../shared/bim.js";
import { api } from "../../platform/api/client";
import { Overlay } from "../../platform/shell/ShellParts";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { PageHeader } from "../../platform/workdesk/PageHeader";
import { Failed, indianDay, useSend, useWords, Waiting } from "./parts";
function shown(o, projects, t) {
  if (o.unit === "SWITCH") return t(o.value ? "On" : "Off");
  if (o.unit === "MB") return o.value + " MB";
  return (
    projects
      .filter((p) => o.value.includes(p.code))
      .map((p) => p.name)
      .join(", ") || t("No project")
  );
}
function Change({ option: o, projects, close, done, t }) {
  const { busy, error, send } = useSend();
  return (
    <Overlay title={o.label} close={close} t={t}>
      <form
        className="enggForm"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget),
            value =
              o.unit === "SWITCH"
                ? f.get("value") === "on"
                : o.unit === "MB"
                  ? Number(f.get("value"))
                  : f.getAll("project");
          send(
            (key) =>
              api("bim/settings", {
                method: "PUT",
                key,
                body: { key: o.key, value, reason: String(f.get("reason")).trim() },
              }),
            done,
          );
        }}
      >
        <p>{t(o.help)}</p>
        {o.unit === "PROJECTS" &&
          projects.map((p) => (
            <label key={p.code} className="bimTick">
              <input
                type="checkbox"
                name="project"
                value={p.code}
                defaultChecked={o.value.includes(p.code)}
              />
              <span>{p.name}</span>
            </label>
          ))}
        {o.unit === "SWITCH" && (
          <label>
            {t("Value")}
            <select name="value" defaultValue={o.value ? "on" : "off"}>
              <option value="on">{t("On")}</option>
              <option value="off">{t("Off")}</option>
            </select>
          </label>
        )}
        {o.unit === "MB" && (
          <label>
            {t("Size in MB")}
            <input
              name="value"
              type="number"
              inputMode="numeric"
              min="1"
              max="2000"
              step="1"
              required
              defaultValue={o.value}
            />
          </label>
        )}
        <label>
          {t("Reason")}
          <textarea name="reason" rows={2} required minLength={5} maxLength={300} />
        </label>
        <Failed words={error} t={t} />
        <div className="enggActs">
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
export default function BimSettings({ actor, go, scope, hasPath }) {
  const { t, dates } = useWords(actor),
    [rev, bump] = useState(0),
    [asked, ask] = useState(null),
    { data: d, error } = useServerData(true, "bim/settings", "", undefined, String(rev), true);
  return (
    <div className="enggPage bimPage">
      <PageHeader
        title={t("BIM settings")}
        t={t}
        glyph={<SlidersHorizontal />}
        back={() => go(hasPath(modelsPath) ? modelsPath : "/home", "All", "", scope)}
      />
      {!d ? (
        <Waiting error={error} t={t} />
      ) : (
        <>
          <p className="enggNote">{t("These options hold for the whole company.")}</p>
          <div className="enggGrid">
            {d.options.map((o) => (
              <section key={o.key} className="enggCard" data-option={o.key}>
                <DeskSection title={t(o.label)} icon={SlidersHorizontal}>
                  <p className="enggWords">{t(o.help)}</p>
                  <ul className="enggValues">
                    <li>
                      <span>
                        <b>{shown(o, d.projects, t)}</b>
                        <small>
                          {o.changed
                            ? [o.changed.by, dates(indianDay(o.changed.at)), o.changed.reason].join(" · ")
                            : t("First value")}
                        </small>
                      </span>
                      <button
                        type="button"
                        aria-label={t("Change") + ": " + t(o.label)}
                        onClick={() => ask(o)}
                      >
                        {t("Change")}
                      </button>
                    </li>
                  </ul>
                </DeskSection>
              </section>
            ))}
          </div>
        </>
      )}
      {asked && (
        <Change
          option={asked}
          projects={d.projects}
          t={t}
          close={() => ask(null)}
          done={() => {
            ask(null);
            bump((n) => n + 1);
          }}
        />
      )}
    </div>
  );
}
