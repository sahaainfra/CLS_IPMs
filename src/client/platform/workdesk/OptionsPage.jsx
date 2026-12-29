import {
  ArrowUpRight,
  CalendarCheck,
  ChevronRight,
  History,
  SlidersHorizontal,
} from "lucide-react";
import { useState } from "react";
import { fullDate } from "../../../shared/longDate";
import { inWords, isOn } from "../../../shared/optionKinds";
import { useSend } from "../../modules/proc/parts";
import { Overlay } from "../shell/ShellParts";
import { useServerData } from "../shell/useNavigation";
import { ApiState } from "./ApiState";
import { DeskSection, DeskTabs } from "./DeskParts";
import { OptionField } from "./OptionField";
import { PageHeader, usePhone } from "./PageHeader";
// The options of a module: what is on, for the company and for each project, who
// changed it and why. An option opens beside the list, or as a sheet on a phone.
// The module gives what is its own (`own`): title, parent, home and path of its
// pages, api, the options and groups of its shared list with an icon each, and
// what it shows under the list (after). The styles are siteOptions.css.
// What holds in the projects of the page: one word, or two when they differ.
const inForce = (option, t) =>
  [...new Set(option.projects.map((p) => inWords(option, p.value, t)))].join(
    " / ",
  );
const told = (v) => [v.changedBy, fullDate(v.changedAt), v.reason].join(" · ");
export function OptionsPage({ actor, go, route, scope, hasPath, t, own }) {
  const phone = usePhone(699),
    [version, refresh] = useState(0),
    [picked, pick] = useState(null),
    [asking, ask] = useState(null),
    answer = useServerData(
      true,
      own.api,
      "",
      { projectId: scope || "all" },
      String(version),
      true,
    ),
    { error } = answer,
    // The rule and the words of an option are in the shared list of the module.
    data = answer.data && {
      ...answer.data,
      options: answer.data.options.map((o) => ({
        ...own.options.find((x) => x.key === o.key),
        ...o,
      })),
    },
    view = ["scope", "changes"].includes(route.q) ? route.q : "",
    tab = (q) => go(own.path, "All", "", scope, q ? { q } : {}),
    open =
      data &&
      (data.options.find((o) => o.key === picked) ??
        (phone ? null : data.options[0])),
    change = (projectId) => ask({ key: open.key, projectId });
  return (
    <div className="sitePage">
      <PageHeader
        title={t(own.title)}
        parent={t(own.parent)}
        t={t}
        glyph={<SlidersHorizontal />}
        back={() => go(hasPath(own.home) ? own.home : "/home", "All", "", scope)}
        primary={
          // On a phone the title needs the place, and the tab below does the same.
          !phone &&
          data &&
          view !== "scope" && (
            <button
              type="button"
              className="siteView"
              onClick={() => tab("scope")}
            >
              <ArrowUpRight size={16} aria-hidden="true" />
              {t("View options")}
            </button>
          )
        }
      />
      {!data ? (
        error ? (
          <ApiState error={error} t={t} />
        ) : (
          <p role="status">{t("Loading")}</p>
        )
      ) : (
        <>
          <DeskTabs label={t(own.title)}>
            {[
              ["", "Options"],
              ["scope", "Where it counts"],
              ["changes", "Changes"],
            ].map(([q, label]) => (
              <button
                key={q}
                type="button"
                aria-pressed={view === q}
                onClick={() => tab(q)}
              >
                {t(label)}
              </button>
            ))}
          </DeskTabs>
          {view === "scope" ? (
            <Scope data={data} t={t} />
          ) : view === "changes" ? (
            <Changes data={data} t={t} />
          ) : (
            <>
            <div className="siteSplit">
              <div className="siteList">
                {Object.entries(own.groups).map(([group, title]) => (
                  <Group
                    key={group}
                    title={t(title)}
                    icon={own.icons[group]}
                    rows={data.options.filter((o) => o.group === group)}
                    open={open}
                    pick={pick}
                    phone={phone}
                    t={t}
                  />
                ))}
              </div>
              {!phone && open && (
                <section className="siteCard siteDetail">
                  <DeskSection title={t(open.label)} icon={own.icons[open.group]}>
                    <Detail option={open} data={data} change={change} t={t} />
                  </DeskSection>
                </section>
              )}
            </div>
            {own.after?.(data)}
            </>
          )}
          {phone && open && !asking && !view && (
            <Overlay title={open.label} close={() => pick(null)} t={t}>
              <Detail option={open} data={data} change={change} t={t} />
            </Overlay>
          )}
          {asking && (
            <Change
              option={data.options.find((o) => o.key === asking.key)}
              project={data.projects.find((p) => p.code === asking.projectId)}
              projects={data.projects}
              api={own.api}
              step={own.step}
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
const State = ({ option, value, t }) => (
  <span
    className="siteState"
    data-tone={
      { true: "good", false: "off" }[String(isOn(option, value))]
    }
  >
    {inWords(option, value, t)}
  </span>
);
function Group({ title, icon: Icon, rows, open, pick, phone, t }) {
  return (
    <section className="siteCard">
      <DeskSection title={title} icon={Icon} count={rows.length}>
        <ul className="siteRows">
          {rows.map((o) => (
            <li key={o.key}>
              <button
                type="button"
                className="workRow sitePick"
                data-option={o.key}
                aria-current={
                  !phone && open?.key === o.key ? "true" : undefined
                }
                aria-haspopup={phone ? "dialog" : undefined}
                onClick={() => pick(o.key)}
              >
                <i className="siteTile">
                  <Icon size={17} aria-hidden="true" />
                </i>
                <b>{t(o.label)}</b>
                <span
                  className="siteState"
                  data-tone={
                    isOn(o, o.company.value) === null
                      ? undefined
                      : o.projects.some((p) => !isOn(o, p.value))
                        ? "off"
                        : "good"
                  }
                >
                  {inForce(o, t)}
                </span>
                <ChevronRight size={16} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      </DeskSection>
    </section>
  );
}
function Detail({ option: o, data, change, t }) {
  const last = data.changes.filter((c) => c.key === o.key).slice(0, 3);
  return (
    <div className="siteAbout" data-detail={o.key}>
      <p>{t(o.help)}</p>
      {o.waits && (
        <p className="siteWaits">
          <CalendarCheck size={16} aria-hidden="true" />
          {t("It works when its page is built.")}
        </p>
      )}
      <ul className="siteLevels">
        <Level
          id="company"
          name={t("Company")}
          detail={o.company.saved ? told(o.company) : t("First value")}
          value={o.company.value}
          change={data.canChangeCompany && (() => change(null))}
          option={o}
          t={t}
        />
        {data.projects.map((p) => {
          const v = o.projects.find((x) => x.projectId === p.code);
          return (
            <Level
              key={p.code}
              id={p.code}
              name={p.name}
              detail={
                v.own === null
                  ? t("Same as company")
                  : t("Own value") + " · " + told(v)
              }
              value={v.value}
              change={p.canChange && (() => change(p.code))}
              option={o}
              t={t}
            />
          );
        })}
      </ul>
      {last.length > 0 && (
        <>
          <h3>{t("Last changes")}</h3>
          <ChangeRows rows={last} data={data} named={false} t={t} />
        </>
      )}
    </div>
  );
}
function Level({ id, name, detail, value, change, option, t }) {
  return (
    <li data-level={id}>
      <span>
        <b>{name}</b>
        <small>{detail}</small>
      </span>
      <State option={option} value={value} t={t} />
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
// The value in force everywhere: the company, and each project. A project's own
// value is marked with a word.
function Scope({ data, t }) {
  return (
    <section className="siteCard">
      <DeskSection title={t("Values in force")} icon={SlidersHorizontal}>
        <p className="siteNote">
          {t(
            "The company value holds for every project that has no value of its own.",
          )}{" "}
          {t(
            "The Project Manager changes the values of a project, the Project Director those of the company.",
          )}
        </p>
        <div className="siteTable">
          <table>
            <thead>
              <tr>
                <th>{t("Option")}</th>
                <th className="num">{t("Company")}</th>
                {data.projects.map((p) => (
                  <th className="num" key={p.code}>
                    {p.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.options.map((o) => (
                <tr key={o.key} data-scope={o.key}>
                  <th scope="row">{t(o.label)}</th>
                  <td className="num" data-name={t("Company")}>
                    {inWords(o, o.company.value, t)}
                  </td>
                  {o.projects.map((v) => (
                    <td
                      className="num"
                      key={v.projectId}
                      data-name={
                        data.projects.find((p) => p.code === v.projectId).name
                      }
                    >
                      {v.own === null ? (
                        inWords(o, v.value, t)
                      ) : (
                        <span>
                          <b>{inWords(o, v.value, t)}</b>
                          <small>{t("Own value")}</small>
                        </span>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </DeskSection>
    </section>
  );
}
function Changes({ data, t }) {
  return (
    <section className="siteCard">
      <DeskSection
        title={t("Changes")}
        icon={History}
        count={data.changes.length}
      >
        {data.changes.length ? (
          <ChangeRows rows={data.changes} data={data} t={t} />
        ) : (
          <p className="siteNote">{t("No changes yet")}</p>
        )}
      </DeskSection>
    </section>
  );
}
function ChangeRows({ rows, data, named = true, t }) {
  return (
    <ul className="siteChanges">
      {rows.map((c) => {
        const o = data.options.find((x) => x.key === c.key),
          place = c.projectId
            ? (data.projects.find((p) => p.code === c.projectId)?.name ??
              c.projectId)
            : t("Company"),
          base = c.projectId
            ? t("Same as company") + " (" + inWords(o, c.company, t) + ")"
            : inWords(o, o.standard, t),
          word = (v) => (v === null ? base : inWords(o, v, t));
        return (
          <li key={c.id}>
            <span>
              <b>{named ? t(o.label) : place}</b>
              <small>
                {named && place + " · "}
                {[c.by, fullDate(c.at), c.reason].filter(Boolean).join(" · ")}
              </small>
            </span>
            {c.refused ? (
              <span className="siteState" data-tone="bad">
                {t("Refused")}
              </span>
            ) : (
              <span className="siteMove">
                {word(c.from)} → <b>{word(c.to)}</b>
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
function Change({ option: o, project, projects, api, step, close, done, t }) {
  const [folder, name] = api.split("/"),
    { busy, send, error } = useSend(folder + "/", t),
    own = project && o.projects.find((x) => x.projectId === project.code),
    [value, set] = useState(project ? own.value : o.company.value);
  // `follow` gives up the value of the project.
  const save = (form, follow = false) =>
    send(
      name,
      "PUT",
      {
        key: o.key,
        projectId: project?.code ?? null,
        value: follow ? null : value,
        reason: form.elements.reason.value,
      },
      done,
    );
  return (
    <Overlay title={o.label} close={close} t={t}>
      <form
        className="siteForm"
        onSubmit={(e) => {
          e.preventDefault();
          save(e.currentTarget);
        }}
      >
        <p>{t(o.help)}</p>
        <ul className="siteReach" aria-label={t("Where it counts")}>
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
        <OptionField option={o} value={value} set={set} t={t} />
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
        {step && <p className="siteNote">{t(step[project ? 0 : 1])}</p>}
        {error}
        <div className="siteActs">
          {own && own.own !== null ? (
            <button
              type="button"
              disabled={busy}
              onClick={(e) => {
                const { form } = e.currentTarget;
                // The value of the form does not count here, only the reason.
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
