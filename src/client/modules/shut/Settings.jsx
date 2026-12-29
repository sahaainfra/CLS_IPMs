import { useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { homePath } from "../../../shared/shuttering";
import { fullDate } from "../../../shared/longDate";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { useServerData } from "../../platform/shell/useNavigation";
import { useSend } from "../proc/parts";
import { Form } from "./Forms";
import { Page, State } from "./parts";
import { shutText } from "./words";
// The two switches of Shuttering: the value of the company, and under it the
// value of each project.
export default function Settings({ actor, go, scope }) {
  const t = shutText(actor.language),
    [version, refresh] = useState(0),
    [asking, ask] = useState(null),
    { data, error } = useServerData(
      true,
      "shut/settings",
      "",
      { projectId: scope || "all" },
      String(version),
      true,
    );
  return (
    <Page
      title={t("Shuttering settings")}
      parent={t("Shuttering")}
      glyph={<SlidersHorizontal />}
      back={() => go(homePath, "All", "", scope)}
      {...{ t, data, error }}
    >
      {data && (
        <>
          <p className="enggNote">
            {t(
              "The company value holds for every project that has no value of its own.",
            )}
          </p>
          <div className="shutSides">
            {data.options.map((o) => (
              <section className="enggCard" key={o.key} data-option={o.key}>
                <DeskSection title={t(o.label)} icon={SlidersHorizontal}>
                  <p className="enggWords">{t(o.help)}</p>
                  <ul className="enggValues">
                    <Value
                      name={t("Company")}
                      value={o.company}
                      change={data.canChangeCompany && (() => ask({ o }))}
                      {...{ o, t }}
                    />
                    {data.projects.map((p) => {
                      const v = o.projects.find((x) => x.projectId === p.code);
                      return (
                        <Value
                          key={p.code}
                          name={p.name}
                          value={v}
                          own={v.own !== null}
                          change={p.canChange && (() => ask({ o, p, v }))}
                          {...{ o, t }}
                        />
                      );
                    })}
                  </ul>
                </DeskSection>
              </section>
            ))}
          </div>
          {asking && (
            <Change
              {...asking}
              t={t}
              close={() => ask(null)}
              done={() => {
                ask(null);
                refresh((n) => n + 1);
              }}
            />
          )}
        </>
      )}
    </Page>
  );
}
const Value = ({ name, value: v, own = undefined, change, o, t }) => (
  <li>
    <span>
      <b>{name}</b>
      <small>
        {v.changedBy
          ? [v.changedBy, fullDate(v.changedAt), v.reason].join(" · ")
          : t(own === undefined ? "First value" : "Same as company")}
      </small>
    </span>
    <State tone={v.value ? "good" : undefined}>{t(v.value ? "On" : "Off")}</State>
    {change && (
      <button
        type="button"
        aria-label={t("Change") + ": " + t(o.label) + ", " + name}
        onClick={change}
      >
        {t("Change")}
      </button>
    )}
  </li>
);
function Change({ o, p = null, v = null, t, close, done }) {
  const { busy, send, error } = useSend("shut/settings", t),
    now = p ? v.value : o.company.value;
  return (
    <Form
      title={o.label}
      {...{ t, close, busy, error }}
      submit={(f) =>
        send(
          "",
          "PUT",
          {
            key: o.key,
            projectId: p?.code ?? null,
            value: f.value === "company" ? null : f.value === "on",
            reason: f.reason,
          },
          done,
        )
      }
    >
      <p>
        {p ? p.name : t("Company")} · {t(o.help)}
      </p>
      <label>
        {t("Value")}
        <select name="value" defaultValue={now ? "off" : "on"}>
          <option value="on">{t("On")}</option>
          <option value="off">{t("Off")}</option>
          {v && v.own !== null && (
            <option value="company">{t("Same as company")}</option>
          )}
        </select>
      </label>
      <label>
        {t("Reason")}
        <textarea name="reason" rows={3} required minLength={5} maxLength={300} />
      </label>
    </Form>
  );
}
