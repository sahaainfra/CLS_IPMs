import { Clock, SlidersHorizontal } from "lucide-react";
import { useState } from "react";
import { dayParts } from "../../../shared/engg";
import { fullDate } from "../../../shared/longDate";
import { ApiState } from "../../platform/workdesk/ApiState";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { Overlay } from "../../platform/shell/ShellParts";
import { useServerData } from "../../platform/shell/useNavigation";
import { useSend } from "../proc/parts";
import { enggText } from "./words";
import "./engg.css";
// The options of Drawings: the value of the company, and under it the value of
// each project. The server says who may change which one.
const home = "/engg/home";
function shown(option, value, t) {
  if (option.unit === "SWITCH") return t(value ? "On" : "Off");
  if (option.unit === "HOURS") return value + " " + t("hours");
  return null;
}
const perPart = (parts, value, t) =>
  Object.entries(parts)
    .map(([key, word]) => t(word) + " " + value[key])
    .join(" · ") +
  " " +
  t("days");
const changed = (v) =>
  [v.changedBy, fullDate(v.changedAt), v.reason].join(" · ");
export default function Settings({ actor, go, scope, hasPath }) {
  const t = enggText(actor.language),
    phone = usePhone(),
    [version, refresh] = useState(0),
    [asking, ask] = useState(null),
    { data, error } = useServerData(
      true,
      "engg/settings",
      "",
      { projectId: scope || "all" },
      String(version),
      true,
    ),
    mayChange =
      data && (data.canChangeCompany || data.projects.some((p) => p.canChange));
  return (
    <div className="enggPage">
      <PageHeader
        title={t("Drawings settings")}
        parent={t("Drawings")}
        t={t}
        glyph={<SlidersHorizontal />}
        back={() => go(hasPath(home) ? home : "/home", "All", "", scope)}
      />
      {!data ? (
        error ? (
          <ApiState error={error} t={t} />
        ) : (
          <p role="status">{t("Loading")}</p>
        )
      ) : (
        <>
          <p className="enggNote">
            {t(
              "The company value holds for every project that has no value of its own.",
            )}
            {!mayChange &&
              " " +
                t(
                  "The Project Manager changes the values of a project, the Project Director those of the company.",
                )}
          </p>
          <div className="enggGrid">
            {data.options.map((o) => (
              <Option
                key={o.key}
                {...{ option: o, data, phone, t }}
                ask={(projectId) => ask({ key: o.key, projectId })}
              />
            ))}
          </div>
          {asking && (
            <Change
              option={data.options.find((o) => o.key === asking.key)}
              project={data.projects.find((p) => p.code === asking.projectId)}
              projects={data.projects}
              close={() => ask(null)}
              done={() => {
                ask(null);
                refresh((n) => n + 1);
              }}
              t={t}
            />
          )}
        </>
      )}
    </div>
  );
}
function Option({ option: o, data, phone, ask, t }) {
  const { company } = o,
    // What holds in the projects: "Off / On" when they differ.
    line = [...new Set(o.projects.map((p) => shown(o, p.value, t)))].join(" / ");
  return (
    <section className="enggCard" data-option={o.key}>
      <DeskSection
        title={t(o.label)}
        icon={o.unit === "SWITCH" ? SlidersHorizontal : Clock}
        summary={phone && line ? line : null}
        initial={!phone}
      >
        <p className="enggWords">{t(o.help)}</p>
        <ul className="enggValues">
          <Value
            id="company"
            name={t("Company")}
            detail={
              company.saved
                ? changed(company)
                : o.needs
                  ? t("On where design submittals are on")
                  : t("First value")
            }
            value={company.value}
            change={data.canChangeCompany && (() => ask(null))}
            {...{ option: o, t }}
          />
          {data.projects.map((p) => {
            const v = o.projects.find((x) => x.projectId === p.code),
              own = v.own !== null;
            return (
              <Value
                key={p.code}
                id={p.code}
                name={p.name}
                detail={
                  own
                    ? t("Own value") + " · " + changed(v)
                    : t("Same as company")
                }
                value={v.value}
                change={p.canChange && (() => ask(p.code))}
                {...{ option: o, t }}
              />
            );
          })}
        </ul>
      </DeskSection>
    </section>
  );
}
function Value({ id, name, detail, value, change, option, t }) {
  const word = shown(option, value, t);
  return (
    <li data-level={id}>
      <span>
        <b>{name}</b>
        {!word && <small>{perPart(dayParts[option.unit], value, t)}</small>}
        <small>{detail}</small>
      </span>
      {word && (
        <span
          className="enggState"
          data-tone={value === true ? "good" : undefined}
        >
          {word}
        </span>
      )}
      {change && (
        <button
          type="button"
          aria-label={t("Change") + ": " + t(option.label) + ", " + name}
          onClick={change}
        >
          {t("Change")}
        </button>
      )}
    </li>
  );
}
function Change({ option: o, project, projects, close, done, t }) {
  const { busy, send, error } = useSend("engg/", t),
    own = project && o.projects.find((x) => x.projectId === project.code),
    now = project ? own.value : o.company.value;
  // `follow` gives up the value of the project.
  const save = (form, follow = false) => {
    const f = Object.fromEntries(new FormData(form));
    const value = follow
      ? null
      : o.unit === "SWITCH"
        ? f.value === "on"
        : o.unit === "HOURS"
          ? Number(f.value)
          : Object.fromEntries(
              Object.keys(dayParts[o.unit]).map((p) => [p, Number(f[p])]),
            );
    return send(
      "settings",
      "PUT",
      { key: o.key, projectId: project?.code ?? null, value, reason: f.reason },
      done,
    );
  };
  return (
    <Overlay title={o.label} close={close} t={t}>
      <form
        className="enggForm"
        onSubmit={(e) => {
          e.preventDefault();
          save(e.currentTarget);
        }}
      >
        <p>{t(o.help)}</p>
        <ul className="enggReach" aria-label={t("Where it counts")}>
          {(project ? [project] : projects).map((p) => {
            const keeps =
              !project &&
              o.projects.find((x) => x.projectId === p.code).own !== null;
            return (
              <li key={p.code}>
                <span>{p.name}</span>
                <b>{t(keeps ? "Keeps its own value" : "Changes")}</b>
              </li>
            );
          })}
        </ul>
        {o.unit === "SWITCH" && (
          <label>
            {t("Value")}
            <select name="value" defaultValue={now ? "on" : "off"}>
              <option value="on">{t("On")}</option>
              <option value="off">{t("Off")}</option>
            </select>
          </label>
        )}
        {o.unit === "HOURS" && (
          <label>
            {t("Hours")}
            <input
              name="value"
              type="number"
              inputMode="numeric"
              min="1"
              max="720"
              step="1"
              required
              defaultValue={now}
            />
          </label>
        )}
        {dayParts[o.unit] && (
          <div className="enggPairs">
            {Object.entries(dayParts[o.unit]).map(([key, word]) => (
              <label key={key}>
                {t(word)} ({t("days")})
                <input
                  name={key}
                  type="number"
                  inputMode="numeric"
                  min="1"
                  max="365"
                  step="1"
                  required
                  defaultValue={now[key]}
                />
              </label>
            ))}
          </div>
        )}
        <label>
          {t("Reason")}
          <textarea
            name="reason"
            rows={3}
            required
            minLength={5}
            maxLength={300}
          />
        </label>
        {error}
        <div className="enggActs">
          {own && own.own !== null ? (
            <button
              type="button"
              disabled={busy}
              onClick={(e) => {
                const { form } = e.currentTarget;
                if (form.reportValidity()) save(form, true);
              }}
            >
              {t("Same as company")}
            </button>
          ) : (
            <button type="button" onClick={close}>
              {t("Close")}
            </button>
          )}
          <button className="primary" disabled={busy}>
            {t("Save")}
          </button>
        </div>
      </form>
    </Overlay>
  );
}
