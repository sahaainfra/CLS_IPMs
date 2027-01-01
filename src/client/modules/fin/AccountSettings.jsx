import {
  BookOpen,
  CalendarCheck,
  ChevronRight,
  HardHat,
  History,
  Landmark,
  Receipt,
  ShieldCheck,
  SlidersHorizontal,
  Users,
  Wallet,
} from "lucide-react";
import { useState } from "react";
import {
  accountWords,
  advisers,
  invoiceMoments,
  optionFields,
  optionGroups,
  portalModes,
  settingsPath,
} from "../../../shared/finOptions";
import { changeStates } from "../../../shared/finance";
import { cash } from "../../../shared/rupees";
import { say } from "../../../shared/words/say";
import { Overlay } from "../../platform/shell/ShellParts";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { DeskSection, DeskTabs } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { useSend } from "../proc/parts";
import { ChangeApproval } from "./ChangeApproval";
import { finText, fullDate } from "./words";
import "./accountSettings.css";
// The options of Accounts and the health of its five rules. An option opens
// beside the list, or as a sheet on a phone, where the page is read only. A
// change is a finance change request; the value stays until it is approved.
const home = "/finance/setup";
const icons = {
  BOOKS: BookOpen,
  PAYABLE: Users,
  CLIENT: Receipt,
  CASH: Wallet,
  TAX: Landmark,
  COST: HardHat,
};
const words = {
  SWITCH: (v, f, t) => t(v ? "On" : "Off"),
  CHOICE: (v, f, t) => t(f.choices[v]),
  SHARE: (v) => (v / 100).toFixed(2) + " %",
  MONEY: (v) => cash(v),
  DAYS: (v) => String(v),
};
const fieldWord = (name, v, t) =>
  words[optionFields[name].type](v, optionFields[name], t);
// The unit of a label stands beside its figure already.
const nameOf = (k, t) => t(optionFields[k].label).replace(/ \([%₹]\)$/, "");
// The short word of a value for a row, and all of it for the open option.
export function valueWord(value, t, full = false) {
  if (!value || value.follow) return t("Same as company");
  if (value.moment) return t(invoiceMoments[value.moment]);
  const names = Object.keys(value).filter((k) => Object.hasOwn(optionFields, k)),
    modes = names.every((k) => optionFields[k].choices === portalModes);
  if (modes)
    return new Set(names.map((k) => value[k])).size === 1
      ? fieldWord(names[0], value[names[0]], t)
      : names
          .map((k) => nameOf(k, t) + ": " + fieldWord(k, value[k], t))
          .join(" · ");
  const [first, ...rest] = names,
    word = fieldWord(first, value[first], t);
  return full && value.on !== false && rest.length
    ? [
        word,
        ...rest.map(
          (k) => nameOf(k, t) + ": " + fieldWord(k, value[k], t),
        ),
      ].join(" · ")
    : word;
}
const toneOf = (value) =>
  value?.on === undefined ? undefined : value.on ? "good" : "off";
const told = (c) => [c.by, fullDate(c.at), c.reason].join(" · ");
const lastOf = (data, key, place) =>
  data.changes.find(
    (c) => c.key === key && c.place === place && c.state === "APPROVED",
  );
const waitingOf = (data, key, place) =>
  data.changes.find((c) => c.key === key && c.place === place && c.open);
const placeName = (data, c, t) =>
  !c.place
    ? t("Company")
    : c.level === "GSTIN"
      ? c.place
      : (data.projects.find((p) => p.code === c.place)?.name ?? c.place);
const State = ({ tone = undefined, children }) => (
  <span className="accState" data-tone={tone}>
    {children}
  </span>
);
export default function AccountSettings({ actor, go, route, scope, hasPath }) {
  const t = finText(actor.language),
    phone = usePhone(699),
    [version, refresh] = useState(0),
    [picked, pick] = useState(null),
    [asking, ask] = useState(null),
    [reading, read] = useState(null),
    { data, error } = useServerData(
      true,
      "fin/settings/accounts",
      "",
      { projectId: scope || "all" },
      String(version),
      true,
    ),
    { data: health, error: ill } = useServerData(
      true,
      "fin/rules/health",
      "",
      {},
      String(version),
      true,
    ),
    view = ["scope", "changes", "words"].includes(route.q) ? route.q : "",
    tab = (q) => go(settingsPath, "All", "", scope, q ? { q } : {}),
    open =
      data &&
      (data.options.find((o) => o.key === picked) ??
        (phone ? null : data.options[0])),
    asked = asking && data?.options.find((o) => o.key === asking.key),
    request = reading && data?.changes.find((c) => c.requestId === reading),
    detail = open && (
      <Detail
        {...{ option: open, data, phone, hasPath, go, t }}
        change={(place) => ask({ key: open.key, place })}
        show={(c) => {
          pick(null);
          read(c.requestId);
        }}
      />
    ),
    rules = <Health {...{ health, error: ill, go, hasPath, t }} lang={actor.language} />;
  return (
    <div className="accPage">
      <PageHeader
        title={t("Accounts settings")}
        parent={t("Finance set-up")}
        t={t}
        glyph={<Wallet />}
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
          <DeskTabs label={t("Accounts settings")}>
            {[
              ["", "Options"],
              ["scope", "Where it counts"],
              ["changes", "Changes"],
              ["words", "Words"],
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
            <Changes data={data} read={read} t={t} />
          ) : view === "words" ? (
            <Words t={t} />
          ) : (
            <div className="accSplit">
              {phone && rules}
              <div className="accList">
                {Object.entries(optionGroups).map(([group, title]) => (
                  <Group
                    key={group}
                    {...{ data, open, pick, phone, t }}
                    title={t(title)}
                    icon={icons[group]}
                    rows={data.options.filter((o) => o.group === group)}
                  />
                ))}
              </div>
              {!phone && (
                <div className="accList">
                  {rules}
                  <section className="accCard accDetail">
                    <DeskSection title={t(open.label)} icon={icons[open.group]}>
                      {detail}
                    </DeskSection>
                  </section>
                </div>
              )}
            </div>
          )}
          {phone && open && !view && (
            <Overlay title={t(open.label)} close={() => pick(null)} t={t}>
              {detail}
            </Overlay>
          )}
          {asked && (
            <Propose
              {...{ option: asked, place: asking.place, data, t }}
              close={() => ask(null)}
              done={() => {
                ask(null);
                refresh((n) => n + 1);
              }}
            />
          )}
          {request && (
            <Overlay
              title={request.reference}
              close={() => read(null)}
              t={t}
            >
              <Request
                {...{ request, data, t }}
                language={actor.language}
                reload={() => refresh((n) => n + 1)}
              />
            </Overlay>
          )}
        </>
      )}
    </div>
  );
}
const ruleTones = { PASSING: "good", FAILING: "bad", NOT_CHECKED: "off" };
function Health({ health, error, go, hasPath, lang, t }) {
  return (
    <section className="accCard accHealth">
      <DeskSection title={t("Health of the rules")} icon={ShieldCheck}>
        {!health ? (
          error ? (
            <ApiState error={error} t={t} />
          ) : (
            <p className="accNote" role="status">
              {t("Loading")}
            </p>
          )
        ) : (
          <ul className="accRules">
            {health.rules.map((r) => (
              <li key={r.key} data-rule={r.key}>
                <span>
                  <b>{t(r.label)}</b>
                  {r.lines.map((l, i) => (
                    <small key={i}>
                      {say(lang, l.text, { n: l.n })}
                      {l.name && " · " + l.name + " · " + cash(l.differencePaise)}
                    </small>
                  ))}
                  {r.state === "FAILING" && r.path && hasPath(r.path) && (
                    <button
                      type="button"
                      className="accLink"
                      aria-label={say(lang, "Open|button") + ": " + t(r.label)}
                      onClick={() => go(r.path)}
                    >
                      {say(lang, "Open|button")}
                      <ChevronRight size={14} aria-hidden="true" />
                    </button>
                  )}
                </span>
                <State tone={ruleTones[r.state]}>
                  {r.state === "FAILING"
                    ? say(lang, "To look at: {n}", { n: r.count })
                    : t(r.state === "PASSING" ? "Passing" : "Not checked")}
                </State>
              </li>
            ))}
          </ul>
        )}
      </DeskSection>
    </section>
  );
}
function Group({ title, icon: Icon, rows, data, open, pick, phone, t }) {
  return (
    <section className="accCard">
      <DeskSection title={title} icon={Icon} count={rows.length}>
        <ul className="accRows">
          {rows.map((o) => {
            const waits = data.changes.some((c) => c.key === o.key && c.open),
              other = o.places.some((p) => p.own);
            return (
              <li key={o.key}>
                <button
                  type="button"
                  className="workRow accPick"
                  data-option={o.key}
                  aria-current={
                    !phone && open?.key === o.key ? "true" : undefined
                  }
                  aria-haspopup={phone ? "dialog" : undefined}
                  onClick={() => pick(o.key)}
                >
                  <i className="accTile">
                    <Icon size={17} aria-hidden="true" />
                  </i>
                  <span>
                    <b>{t(o.label)}</b>
                    {(waits || other) && (
                      <small>
                        {[
                          waits && t("Waiting for approval"),
                          other && t("Some have their own value"),
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </small>
                    )}
                  </span>
                  <State tone={toneOf(o.value)}>{valueWord(o.value, t)}</State>
                  <ChevronRight size={16} aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      </DeskSection>
    </section>
  );
}
function Detail({ option: o, data, phone, change, show, go, hasPath, t }) {
  const last = lastOf(data, o.key, null),
    elsewhere = o.from?.startsWith("bill.");
  return (
    <div className="accAbout" data-detail={o.key}>
      <p>{t(o.help)}</p>
      {o.adviser && <p>{t(advisers[o.adviser])}</p>}
      {o.waits && (
        <p className="accWaits">
          <CalendarCheck size={16} aria-hidden="true" />
          {t("It works when its page is built.")}
        </p>
      )}
      <ul className="accLevels">
        <Level
          {...{ option: o, data, show, t }}
          id="company"
          place={null}
          name={t("Company")}
          value={o.value}
          detail={last ? told(last) : t("First value")}
          change={!phone && o.canChange && change}
        />
        {o.places.map((p) => {
          const own = p.own && lastOf(data, o.key, p.code);
          return (
            <Level
              key={p.code}
              {...{ option: o, data, show, t }}
              id={p.code}
              place={p.code}
              name={placeName(data, { place: p.code, level: p.level }, t)}
              value={p.value}
              detail={
                own
                  ? t("Own value") + " · " + told(own)
                  : t("Same as company")
              }
              change={!phone && p.canChange && change}
            />
          );
        })}
      </ul>
      {last && (
        <p>
          {t("First value")}: {valueWord(o.standard, t, true)}
        </p>
      )}
      {o.from &&
        (elsewhere ? (
          <p>
            {t("This option belongs to Client billing and is changed there.")}
            {!phone && hasPath("/bill/settings") && (
              <button
                type="button"
                className="accLink"
                onClick={() => go("/bill/settings")}
              >
                {t("Billing settings")}
                <ChevronRight size={14} aria-hidden="true" />
              </button>
            )}
          </p>
        ) : (
          <p>{t("It is on for every module. Nobody can switch it off yet.")}</p>
        ))}
    </div>
  );
}
function Level({ option, data, id, place, name, detail, value, change, show, t }) {
  const waits = waitingOf(data, option.key, place);
  return (
    <li data-level={id}>
      <span>
        <b>{name}</b>
        <small>{detail}</small>
      </span>
      <State tone={toneOf(value)}>{valueWord(value, t, true)}</State>
      {waits ? (
        <button
          type="button"
          aria-label={t("Waiting for approval") + ": " + waits.reference}
          onClick={() => show(waits)}
        >
          {waits.reference}
        </button>
      ) : (
        change && (
          <button
            type="button"
            aria-label={t("Change") + ": " + t(option.label) + ", " + name}
            onClick={() => change(place)}
          >
            {t("Change")}
          </button>
        )
      )}
    </li>
  );
}
// The value in force everywhere. A value of its own is marked with a word.
function Scope({ data, t }) {
  const places = [
    ...data.projects.map((p) => [p.code, p.name]),
    ...data.registrations.map((r) => [r.code, r.code, r.name]),
  ];
  return (
    <section className="accCard">
      <DeskSection title={t("Values in force")} icon={SlidersHorizontal}>
        <p className="accNote">
          {t(
            "The company value holds for every project and GST registration that has no value of its own.",
          )}
        </p>
        <div className="accTable">
          <table>
            <thead>
              <tr>
                <th>{t("Option")}</th>
                <th>{t("Company")}</th>
                {places.map(([code, name, state]) => (
                  <th key={code}>
                    {name}
                    {state && <small>{state}</small>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.options.map((o) => (
                <tr key={o.key} data-scope={o.key}>
                  <th scope="row">{t(o.label)}</th>
                  <td data-name={t("Company")}>{valueWord(o.value, t)}</td>
                  {places.map(([code, name]) => {
                    const p = o.places.find((x) => x.code === code);
                    return (
                      <td key={code} data-name={name} data-none={!p || undefined}>
                        {!p ? (
                          "—"
                        ) : p.own ? (
                          <span>
                            <b>{valueWord(p.value, t)}</b>
                            <small>{t("Own value")}</small>
                          </span>
                        ) : (
                          valueWord(p.value, t)
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </DeskSection>
    </section>
  );
}
const changeTones = {
  APPROVED: "good",
  REJECTED: "bad",
  RETURNED: "bad",
  WITHDRAWN: "off",
};
function Changes({ data, read, t }) {
  return (
    <section className="accCard">
      <DeskSection
        title={t("Changes")}
        icon={History}
        count={data.changes.length}
      >
        {data.changes.length ? (
          <ul className="accRows">
            {data.changes.map((c) => {
              const o = data.options.find((x) => x.key === c.key);
              return (
                <li key={c.id}>
                  <button
                    type="button"
                    className="workRow accPick accChange"
                    data-change={c.reference}
                    aria-haspopup="dialog"
                    onClick={() => read(c.requestId)}
                  >
                    <span>
                      <b>{t(o.label)}</b>
                      <small>
                        {placeName(data, c, t)} · {valueWord(c.before, t, true)} →{" "}
                        <b>{valueWord(c.after, t, true)}</b>
                      </small>
                      <small>{[c.reference, told(c)].join(" · ")}</small>
                    </span>
                    <State tone={changeTones[c.state]}>
                      {t(changeStates[c.state])}
                    </State>
                    <ChevronRight size={16} aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="accNote">{t("No option has been changed yet.")}</p>
        )}
      </DeskSection>
    </section>
  );
}
const Words = ({ t }) => (
  <section className="accCard">
    <DeskSection
      title={t("Words of the books")}
      icon={BookOpen}
      count={accountWords.length}
    >
      <dl className="accWords">
        {accountWords.map(([word, help]) => (
          <div key={word}>
            <dt>{t(word)}</dt>
            <dd>{t(help)}</dd>
          </div>
        ))}
      </dl>
    </DeskSection>
  </section>
);
function Request({ request: c, data, language, reload, t }) {
  const o = data.options.find((x) => x.key === c.key);
  return (
    <div className="accAbout">
      <p>
        <b>{t(o.label)}</b> · {placeName(data, c, t)}
      </p>
      <p>
        {valueWord(c.before, t, true)} → <b>{valueWord(c.after, t, true)}</b>
      </p>
      <p>{told(c)}</p>
      <ChangeApproval
        key={c.requestId + c.state}
        {...{ id: c.requestId, t, language, reload }}
        editor={{
          fields: (item) => (
            <Fields values={item.values.follow ? o.value : item.values} t={t} />
          ),
          read: (form, item) => ({
            ...(item.values.follow === undefined ? {} : { follow: false }),
            ...readFields(o.standard, form),
          }),
        }}
      />
    </div>
  );
}
const inputs = {
  SWITCH: [
    ["on", "On"],
    ["off", "Off"],
  ],
};
// One input for each field of a value.
function Fields({ values, t }) {
  return Object.keys(values)
    .filter((name) => Object.hasOwn(optionFields, name))
    .map((name) => {
      const f = optionFields[name],
        v = values[name];
      return (
        <label key={name}>
          {f.type === "SWITCH" ? t("Value") : t(f.label)}
          {["SWITCH", "CHOICE"].includes(f.type) ? (
            <select
              name={name}
              defaultValue={f.type === "SWITCH" ? (v ? "on" : "off") : v}
            >
              {(inputs[f.type] ?? Object.entries(f.choices)).map(
                ([key, label]) => (
                  <option
                    key={key}
                    value={key}
                    disabled={f.choices === portalModes && key === "LIVE"}
                  >
                    {t(label)}
                  </option>
                ),
              )}
            </select>
          ) : (
            <input
              name={name}
              type="number"
              inputMode="decimal"
              min="0"
              max={{ SHARE: 100, DAYS: 3650 }[f.type] ?? 10000000}
              step={f.type === "DAYS" ? "1" : "0.01"}
              required
              defaultValue={f.type === "DAYS" ? v : (v / 100).toFixed(2)}
            />
          )}
        </label>
      );
    });
}
const readFields = (standard, form) =>
  Object.fromEntries(
    Object.keys(standard).map((name) => {
      const { type } = optionFields[name],
        v = form.get(name);
      return [
        name,
        type === "SWITCH"
          ? v === "on"
          : type === "CHOICE"
            ? v
            : Math.round(Number(v) * (type === "DAYS" ? 1 : 100)),
      ];
    }),
  );
function Propose({ option: o, place, data, close, done, t }) {
  const { busy, send, error } = useSend("fin/settings/accounts/", t),
    own = o.places.find((p) => p.code === place);
  // `follow` gives up the own value of a project or a GST registration.
  const save = (form, follow = false) => {
    const f = new FormData(form);
    return send(
      o.key,
      "PUT",
      {
        place,
        values: follow ? { follow: true } : readFields(o.standard, f),
        reason: String(f.get("reason")).trim(),
      },
      done,
    );
  };
  return (
    <Overlay title={t(o.label)} close={close} t={t}>
      <form
        className="accForm"
        onSubmit={(e) => {
          e.preventDefault();
          save(e.currentTarget);
        }}
      >
        <p>{t(o.help)}</p>
        {o.adviser && <p>{t(advisers[o.adviser])}</p>}
        <p>
          {t("Counts for")}:{" "}
          <b>
            {placeName(data, { place, level: own?.level }, t)}
          </b>
        </p>
        <Fields values={own ? own.value : o.value} t={t} />
        <label>
          {t("Reason")}
          <textarea name="reason" rows={3} required maxLength={500} />
        </label>
        <p className="accNote">
          {t("Finance checks the change and the CFO approves it.")}
        </p>
        {error}
        <div className="accActs">
          {own?.own ? (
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
            {t("Send for approval")}
          </button>
        </div>
      </form>
    </Overlay>
  );
}
