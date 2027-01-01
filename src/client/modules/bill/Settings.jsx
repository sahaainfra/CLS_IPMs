import { Lock, SlidersHorizontal } from "lucide-react";
import { useState } from "react";
import { settingsPath } from "../../../shared/bill";
import {
  checkLevels,
  invoiceMoments,
  optionGroups,
} from "../../../shared/billOptions";
import { fullDate } from "../../../shared/longDate";
import { say } from "../../../shared/words/say";
import { ApiState } from "../../platform/workdesk/ApiState";
import { DeskSection, DeskTabs } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { Overlay } from "../../platform/shell/ShellParts";
import { useServerData } from "../../platform/shell/useNavigation";
import { useSend } from "../proc/parts";
import "./bill.css";
import "../../../shared/words/billHome";
// The options of Client billing: the value of the company, and under it what
// holds in each project, with its own value or the one of its client contract.
// The server says what holds, where it comes from and who may change it.
const home = "/bill/home",
  tabs = { "": "Options", always: "Always on", changes: "Changes" };
function inWords(o, value, t) {
  if (value === null || value === undefined)
    return t(o.unit === "CHECK_SHARE" ? "Not in the contract" : "Per contract");
  if (o.unit === "HOLD") return t(value ? "Hold" : "Show only");
  if (o.unit === "DAYS") return value + " " + t("days");
  if (o.unit === "INVOICE") return t(invoiceMoments[value]);
  if (o.unit === "CHECK_SHARE")
    return Object.keys(checkLevels)
      .map((k) => k + " " + value[k] + " %")
      .join(" · ");
  return t(value ? "On" : "Off");
}
const told = (v) => [v.changedBy, fullDate(v.changedAt), v.reason].join(" · ");
export default function Settings({ actor, route, go, scope, hasPath }) {
  const t = (key) => say(actor.language, key),
    [version, refresh] = useState(0),
    [asking, ask] = useState(null),
    { data, error } = useServerData(
      true,
      "bill/settings",
      "",
      { projectId: scope || "all" },
      String(version),
      true,
    ),
    view = Object.hasOwn(tabs, route.q ?? "") ? (route.q ?? "") : "";
  return (
    <div className="billPage">
      <PageHeader
        title={t("Billing settings")}
        parent={t("Client billing")}
        t={t}
        glyph={<SlidersHorizontal />}
        back={() => go(hasPath(home) ? home : "/home", "All", "", scope)}
      />
      {!data ? (
        error ? (
          <ApiState error={error} t={t} />
        ) : (
          <p role="status">{t("Loading…")}</p>
        )
      ) : (
        <>
          <DeskTabs label={t("Billing settings")}>
            {Object.entries(tabs).map(([q, label]) => (
              <button
                key={q}
                type="button"
                aria-pressed={view === q}
                onClick={() => go(settingsPath, "All", "", scope, { q })}
              >
                {t(label)}
              </button>
            ))}
          </DeskTabs>
          {view === "always" ? (
            <AlwaysOn rows={data.alwaysOn} t={t} />
          ) : view === "changes" ? (
            <Changes data={data} t={t} />
          ) : (
            <Options {...{ data, ask, t }} />
          )}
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
function Options({ data, ask, t }) {
  const [group, choose] = useState(""),
    phone = usePhone();
  return (
    <>
      <label className="billFilter">
        <span>{t("Show")}</span>
        <select value={group} onChange={(e) => choose(e.target.value)}>
          <option value="">
            {t("All options")} ({data.options.length})
          </option>
          {Object.entries(optionGroups).map(([key, name]) => (
            <option key={key} value={key}>
              {t(name)} ({data.options.filter((o) => o.group === key).length})
            </option>
          ))}
        </select>
      </label>
      {Object.entries(optionGroups)
        .filter(([key]) => !group || group === key)
        .map(([key, name]) => (
          <section key={key} className="billGroup" data-group={key}>
            <h2>{t(name)}</h2>
            <div className="billGrid">
              {data.options
                .filter((o) => o.group === key)
                .map((o) => (
                  <Option
                    key={o.key}
                    {...{ option: o, data, phone, t }}
                    ask={(projectId) => ask({ key: o.key, projectId })}
                  />
                ))}
            </div>
          </section>
        ))}
    </>
  );
}
// Where the value of a project comes from.
function origin(p, t) {
  const own = { CONTRACT: p.contract, PROJECT: p.project }[p.from];
  return own
    ? t(p.from === "CONTRACT" ? "Own value of the contract" : "Own value") +
        " · " +
        told(own)
    : t(p.from === "TERMS" ? "From the terms of the contract" : "Same as company");
}
function Option({ option: o, data, phone, ask, t }) {
  // What holds in the projects: "Off / On" when they differ.
  const line = [
    ...new Set(o.projects.map((p) => inWords(o, p.value, t))),
  ].join(" / ");
  return (
    <section className="billCard" data-option={o.key}>
      <DeskSection
        title={t(o.label)}
        icon={SlidersHorizontal}
        summary={phone && line ? line : null}
        initial={!phone}
      >
        <p className="billWords">{t(o.help)}</p>
        <ul className="billValues">
          <Value
            id="company"
            name={t("Company")}
            detail={
              o.company.own
                ? told(o.company)
                : o.standard === null
                  ? t("Each contract decides")
                  : t("First value")
            }
            value={o.company.value}
            change={data.canChangeCompany && (() => ask(null))}
            {...{ option: o, t }}
          />
          {data.projects.map((p) => {
            const v = o.projects.find((x) => x.projectId === p.code);
            return (
              <Value
                key={p.code}
                id={p.code}
                name={p.name}
                detail={origin(v, t)}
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
const Value = ({ id, name, detail, value, change, option, t }) => (
  <li data-level={id}>
    <span>
      <b>{name}</b>
      <small>{detail}</small>
    </span>
    <span className="billState" data-tone={value === true ? "good" : undefined}>
      {inWords(option, value, t)}
    </span>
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
const AlwaysOn = ({ rows, t }) => (
  <section className="billCard">
    <DeskSection title={t("Always on")} icon={Lock} count={rows.length}>
      <p className="billWords">
        {t("These rules hold for every contract. Nobody can switch them off.")}
      </p>
      <ul className="billLocked">
        {rows.map((r) => (
          <li key={r}>
            <Lock size={16} aria-hidden="true" />
            <span>{t(r)}</span>
          </li>
        ))}
      </ul>
    </DeskSection>
  </section>
);
function Changes({ data, t }) {
  const names = new Map(data.projects.map((p) => [p.code, p]));
  if (!data.changes.length)
    return <p className="billEmpty">{t("No option has been changed yet.")}</p>;
  return (
    <ul className="billCard billValues billChanges">
      {data.changes.map((c) => {
        const o = data.options.find((x) => x.key === c.key),
          p = names.get(c.projectId);
        return (
          <li key={c.id}>
            <span>
              <b>{t(o.label)}</b>
              <small>
                {!p ? t("Company") : p.name}
                {c.contractId && " · " + p.contractNo}
              </small>
              <small>
                {[c.person, fullDate(c.at), c.reason].join(" · ")}
              </small>
            </span>
            <span className="billState">
              {c.before !== null && inWords(o, c.before, t) + " → "}
              {c.value === null
                ? t("No own value")
                : inWords(o, c.value, t)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
function Change({ option: o, project, projects, close, done, t }) {
  const { busy, send, error } = useSend("bill/", t),
    [level, choose] = useState("PROJECT"),
    own = project && o.projects.find((x) => x.projectId === project.code),
    contract = project && level === "CONTRACT",
    // The value that stands at this level, and what holds without one.
    saved = !project ? (o.company.own ? o.company : null) : contract ? own.contract : own.project,
    now = saved?.value ?? (project ? own.value : o.company.value);
  // `follow` gives up the own value of this level.
  const save = (form, follow = false) => {
    const f = Object.fromEntries(new FormData(form)),
      value = follow
        ? null
        : ["SWITCH", "HOLD"].includes(o.unit)
          ? f.value === "on"
          : o.unit === "DAYS"
            ? Number(f.value)
            : o.unit === "CHECK_SHARE"
              ? Object.fromEntries(
                  Object.keys(checkLevels).map((k) => [k, Number(f[k])]),
                )
              : f.value;
    return send(
      "settings",
      "PUT",
      {
        key: o.key,
        projectId: project?.code ?? null,
        contractId: contract ? project.contractId : null,
        value,
        reason: f.reason,
      },
      done,
    );
  };
  return (
    <Overlay title={o.label} close={close} t={t}>
      <form
        className="billForm"
        onSubmit={(e) => {
          e.preventDefault();
          save(e.currentTarget);
        }}
      >
        <p>{t(o.help)}</p>
        {project?.contractId ? (
          <label>
            {t("Counts for")}
            <select value={level} onChange={(e) => choose(e.target.value)}>
              <option value="PROJECT">{project.name}</option>
              <option value="CONTRACT">
                {t("Client contract")} {project.contractNo}
              </option>
            </select>
          </label>
        ) : (
          <ul className="billReach" aria-label={t("Counts for")}>
            {(project ? [project] : projects).map((p) => (
              <li key={p.code}>
                <span>{p.name}</span>
                <b>
                  {t(
                    !project &&
                      ["CONTRACT", "PROJECT"].includes(
                        o.projects.find((x) => x.projectId === p.code).from,
                      )
                      ? "Keeps its own value"
                      : "Changes",
                  )}
                </b>
              </li>
            ))}
          </ul>
        )}
        <Field key={level} {...{ o, now, t }} />
        <label>
          {t("Reason")}
          <textarea name="reason" rows={3} required minLength={5} maxLength={300} />
        </label>
        <p className="billStep">
          {t(
            "The Project Manager decides for a project, the Project Director for the company. The change counts at once and stays in the list of changes with your name.",
          )}
        </p>
        {error}
        <div className="billActs">
          {saved ? (
            <button
              type="button"
              disabled={busy}
              onClick={(e) => {
                const { form } = e.currentTarget;
                if (form.reportValidity()) save(form, true);
              }}
            >
              {t("Remove own value")}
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
function Field({ o, now, t }) {
  const choices =
    o.unit === "INVOICE"
      ? Object.entries(invoiceMoments)
      : o.unit === "HOLD"
        ? [
            ["on", "Hold"],
            ["off", "Show only"],
          ]
        : [
            ["on", "On"],
            ["off", "Off"],
          ];
  if (o.unit === "DAYS")
    return (
      <label>
        {t("Days")}
        <input
          name="value"
          type="number"
          inputMode="numeric"
          min="1"
          max="365"
          step="1"
          required
          defaultValue={now}
        />
      </label>
    );
  if (o.unit === "CHECK_SHARE")
    return (
      <div className="billPairs">
        {Object.entries(checkLevels).map(([key, name]) => (
          <label key={key}>
            {t(name)} (%)
            <input
              name={key}
              type="number"
              inputMode="numeric"
              min="0"
              max="100"
              step="1"
              required
              defaultValue={now?.[key] ?? 0}
            />
          </label>
        ))}
      </div>
    );
  return (
    <label>
      {t("Value")}
      <select
        name="value"
        defaultValue={o.unit === "INVOICE" ? now : now ? "on" : "off"}
      >
        {choices.map(([value, name]) => (
          <option key={value} value={value}>
            {t(name)}
          </option>
        ))}
      </select>
    </label>
  );
}
