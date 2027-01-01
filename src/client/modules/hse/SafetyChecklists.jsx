// The check lines of permits and inspections for a site: on or off with a reason, the
// locked ones, own lines, what waits for its approval, and the versions.
import { useEffect, useState } from "react";
import { ClipboardList, History, Hourglass, ListChecks, Lock, Plus } from "lucide-react";
import { changeActions, checklistsPath, howOften, lineKinds, lineSources } from "../../../shared/hseChecks";
import { fullDate } from "../../../shared/longDate";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { EntryForm } from "../qa/testParts";
import { Reason } from "../qa/testForms";
import { lineText } from "../qa/words";
import { limitWords, milliOf, sitesPath } from "./checkParts";
import { useSite, useTop, Wait } from "./workerParts";
import { hseText } from "./words";
import "../qa/checklists.css";
const isType = (id) => /^[A-Z][A-Z0-9_]*$/.test(id);
export default function SafetyChecklists({ actor, go, route, scope }) {
  const t = hseText(actor.language),
    phone = usePhone(699),
    site = useSite(scope, t, sitesPath),
    { project } = site,
    [version, bump] = useState(0),
    [doing, act] = useState(null),
    asked = route.id ?? "",
    { data: d, error } = useServerData(
      !!project,
      "hse/checklist-settings",
      "",
      { projectId: project, ...(asked && (isType(asked) ? { type: asked } : { change: asked })) },
      String(version),
      true,
    ),
    // On a phone a list is a page of its own; a change opens the page of its list.
    lone = phone && !!asked && !!d,
    open = (code) => go(checklistsPath, "All", code, project),
    props = {
      t,
      close: () => act(null),
      done: () => {
        act(null);
        bump((n) => n + 1);
      },
    },
    add = d?.can.ask && d.type && (!phone || lone) && (
      <button type="button" className={phone ? "primary" : "siteView"} onClick={() => act({ k: "add" })}>
        <Plus size={16} aria-hidden="true" />
        {t("Add own line")}
      </button>
    );
  useTop(phone ? asked : "");
  useEffect(() => act(null), [project]);
  const waiting = d && <Waiting {...{ d, act, t }} />;
  return (
    <div className="sitePage hseChecks qaLists">
      <PageHeader
        title={t("Safety checklists")}
        parent={t("Safety")}
        glyph={<ListChecks />}
        t={t}
        back={() => (lone ? go(checklistsPath, "All", "", scope) : go("/home", "All", "", scope))}
        project={lone ? null : site.select}
        primary={phone ? null : add || null}
      />
      {!d ? (
        <Wait error={error ?? site.error} t={t} />
      ) : lone ? (
        <div className="siteList siteScroll">
          <OneList {...{ d, act, t }} phone />
          {waiting}
          <Versions d={d} t={t} />
        </div>
      ) : (
        <div className={"siteSplit siteScroll " + (phone ? "siteLone" : "lineSplit")}>
          <div className="siteList">
            {phone && waiting}
            <Lists d={d} chosen={phone ? "" : d.type} open={open} t={t} />
          </div>
          {!phone && d.type && (
            <div className="siteList">
              <OneList {...{ d, act, t }} />
              {waiting}
              <Versions d={d} t={t} />
            </div>
          )}
        </div>
      )}
      {phone && add && <PhoneActionBar t={t}>{add}</PhoneActionBar>}
      {doing?.k === "add" && <AddForm d={d} {...props} />}
      {doing?.k === "switch" && <SwitchForm d={d} l={doing.l} {...props} />}
      {["approve", "return"].includes(doing?.k) && <DecideForm x={doing.x} way={doing.k} {...props} />}
    </div>
  );
}
function Lists({ d, chosen, open, t }) {
  return Object.entries({ INSPECTION: "Inspections", PERMIT: "Permits to work" }).map(([kind, label]) => {
    const own = d.lists.filter((x) => x.kind === kind);
    return (
      <section key={kind} className="siteCard" data-kind={kind}>
        <DeskSection title={t(label)} icon={ClipboardList} count={own.length}>
          {!own.length && <p className="siteNote">{t("Nothing is set up yet")}</p>}
          <ul className="siteRows">
            {own.map((x) => (
              <li key={x.code}>
                <button type="button" className="workRow sitePick deskRow" data-row={x.code} aria-current={x.code === chosen ? "true" : undefined} onClick={() => open(x.code)}>
                  <span>
                    <b>{t(x.title)}</b>
                    <small>
                      {[x.every && t(howOften[x.every]), `${x.on}/${x.all} ${t("on")}`].filter(Boolean).join(" · ")}
                    </small>
                  </span>
                  {x.waiting > 0 && (
                    <span className="siteState">
                      {t("Waiting")} {x.waiting}
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </DeskSection>
      </section>
    );
  });
}
const about = (l, t) =>
  [
    l.kind !== "YES_NO" && t(lineKinds[l.kind]),
    l.kind === "VALUE" && limitWords(l, t),
    l.source !== "STANDARD" && t(lineSources[l.source]) + (l.addedBy ? " · " + l.addedBy : ""),
  ]
    .filter(Boolean)
    .join(" · ");
const Stops = ({ l, t }) =>
  l.stop && (
    <span className="siteState" data-tone="bad" data-stops="">
      {t("Stops the permit")}
    </span>
  );
const Locked = ({ l, t }) =>
  l.locked && (
    <span className="lineLock" role="img" aria-label={t("Locked")} title={t("Locked")}>
      <Lock size={16} aria-hidden="true" />
    </span>
  );
function Switch({ l, d, act, t }) {
  const word = t(l.off ? "Off" : "On");
  return (
    <button
      type="button"
      role="switch"
      className="lineSwitch"
      aria-checked={!l.off}
      aria-label={lineText(l, t) + ": " + word}
      disabled={!d.can.ask || l.locked || !!l.asked}
      onClick={() => act({ k: "switch", l })}
    >
      <span>{word}</span>
    </button>
  );
}
const Words = ({ l, t }) => (
  <>
    {about(l, t) && <small>{about(l, t)}</small>}
    {l.asked && <small data-asked={l.asked}>{t(changeActions[l.asked])}: {t("waits for approval")}</small>}
  </>
);
function OneList({ d, phone = false, act, t }) {
  // A line that waits stands at the end, as it will stand when it is approved.
  const coming = d.waiting.filter((x) => x.type === d.type && x.action === "ADD");
  return (
    <section className="siteCard" data-list={d.type} data-version={d.version}>
      <DeskSection title={t(d.title)} icon={ListChecks} summary={t("Version") + " " + d.version}>
        {phone ? (
          <ul className="siteLevels lineRows">
            {d.lines.map((l) => (
              <li key={l.key} data-line={l.key}>
                <span>
                  <b>{lineText(l, t)}</b>
                  <Words l={l} t={t} />
                  <Stops l={l} t={t} />
                </span>
                <Locked l={l} t={t} />
                <Switch {...{ l, d, act, t }} />
              </li>
            ))}
            {coming.map((x) => (
              <li key={x.id} data-coming={x.id}>
                <span>
                  <b>{lineText(x, t)}</b>
                  <small>{t("Own line") + " · " + x.by}</small>
                </span>
                <span className="siteState">{t("Waiting")}</span>
              </li>
            ))}
          </ul>
        ) : (
          <table className="lineTable">
            <thead>
              <tr>
                <th>{t("Line")}</th>
                <th>{t("Switch")}</th>
                <th className="lineMid">{t("Lock")}</th>
                <th>{t("With a No")}</th>
              </tr>
            </thead>
            <tbody>
              {d.lines.map((l) => (
                <tr key={l.key} data-line={l.key}>
                  <th scope="row">
                    {lineText(l, t)}
                    <Words l={l} t={t} />
                  </th>
                  <td>
                    <Switch {...{ l, d, act, t }} />
                  </td>
                  <td className="lineMid">
                    <Locked l={l} t={t} />
                  </td>
                  <td>
                    <Stops l={l} t={t} />
                  </td>
                </tr>
              ))}
              {coming.map((x) => (
                <tr key={x.id} data-coming={x.id}>
                  <th scope="row">
                    {lineText(x, t)}
                    <small>{t("Own line") + " · " + x.by}</small>
                  </th>
                  <td>
                    <span className="siteState">{t("Waiting")}</span>
                  </td>
                  <td />
                  <td />
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="siteNote">{t("A locked line can never be switched off.")}</p>
        {!d.open && <p className="siteNote">{t("Own lines of safety checks are switched off")}</p>}
      </DeskSection>
    </section>
  );
}
function Waiting({ d, act, t }) {
  const rows = [...d.waiting, ...d.refused];
  if (!rows.length) return null;
  return (
    <section className="siteCard" data-waiting={d.waiting.length}>
      <DeskSection title={t("Waiting for approval")} icon={Hourglass} count={d.waiting.length}>
        <ul className="siteLevels">
          {rows.map((x) => (
            <li key={x.id} data-change={x.state}>
              <span>
                <b>
                  {t(changeActions[x.action])}: {lineText(x, t)}
                </b>
                <small>{[t(x.title), x.companyWide && t("Company standard")].filter(Boolean).join(" · ")}</small>
                <small>{[x.by, fullDate(x.on), x.reason].join(" · ")}</small>
                <small>
                  {x.state === "REFUSED"
                    ? [t("Sent back"), x.sentBack].filter(Boolean).join(" · ")
                    : x.with.length > 0
                      ? t("With") + " " + x.with.join(", ")
                      : t("Waiting")}
                </small>
              </span>
              {x.canDecide && (
                <div className="lineActs">
                  <button type="button" className="primary" onClick={() => act({ k: "approve", x })}>
                    {t("Approve")}
                  </button>
                  <button type="button" onClick={() => act({ k: "return", x })}>
                    {t("Send back")}
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      </DeskSection>
    </section>
  );
}
function Versions({ d, t }) {
  if (!d.versions.length) return null;
  return (
    <section className="siteCard" data-versions={d.versions.length}>
      <DeskSection title={t("Versions")} icon={History} count={d.versions.length + 1} initial={false}>
        <ul className="siteLevels">
          {d.versions.map((v) => (
            <li key={v.version}>
              <span>
                <b>
                  {t("Version")} {v.version} · {t(changeActions[v.action])}: {lineText(v, t)}
                </b>
                <small>{v.reason}</small>
                <small>
                  {[fullDate(v.on), t("Asked by") + " " + v.askedBy, t("Approved by") + " " + v.by, v.companyWide && t("Company standard")].filter(Boolean).join(" · ")}
                </small>
              </span>
            </li>
          ))}
          <li>
            <span>
              <b>{t("Version")} 1</b>
              <small>{t("The standard lines")}</small>
            </span>
          </li>
        </ul>
      </DeskSection>
    </section>
  );
}
const Company = ({ t }) => (
  <label className="qaCheck">
    <input type="checkbox" name="company" />
    {t("Company standard, for every project")}
  </label>
);
const Way = ({ t }) => (
  <p className="siteNote">
    {t("The Safety Manager approves it first, a company standard the Project Director too. What has begun keeps its lines.")}
  </p>
);
const change = (d, v, more) => ({ projectId: d.projectId, type: d.type, reason: v.reason, company: v.company === "on", ...more });
function SwitchForm({ d, l, ...props }) {
  const { t } = props;
  return (
    <EntryForm
      {...props}
      title={t(l.off ? "Switch on" : "Switch off")}
      press="Send for approval"
      save={(v, send) => send("hse/checklist-changes", change(d, v, { action: l.off ? "ON" : "OFF", lineKey: l.key }))}
    >
      <p>
        <b>{lineText(l, t)}</b>
      </p>
      <Reason t={t} least={5} />
      <Company t={t} />
      <Way t={t} />
    </EntryForm>
  );
}
function AddForm({ d, ...props }) {
  const { t } = props,
    [kind, setKind] = useState("YES_NO");
  return (
    <EntryForm
      {...props}
      title={t("Add own line")}
      press="Send for approval"
      save={(v, send) =>
        send(
          "hse/checklist-changes",
          change(d, v, {
            action: "ADD",
            line: {
              text: v.text,
              te: v.te || null,
              kind,
              stop: v.stop === "on",
              ...(kind === "VALUE" && { unit: v.unit, least: v.least ? milliOf(v.least) : null, most: v.most ? milliOf(v.most) : null }),
            },
          }),
        )
      }
    >
      <p>
        <b>{t(d.title)}</b>
      </p>
      <label>
        {t("Line")}
        <input name="text" required maxLength={200} />
      </label>
      <label>
        {t("In Telugu, if you have it")}
        <input name="te" maxLength={200} lang="te" />
      </label>
      <label>
        {t("What is entered")}
        <select name="kind" value={kind} onChange={(e) => setKind(e.target.value)}>
          {Object.entries(lineKinds).map(([k, word]) => (
            <option key={k} value={k}>
              {t(word)}
            </option>
          ))}
        </select>
      </label>
      {kind === "VALUE" && (
        <div className="qaThree">
          <label>
            {t("Unit")}
            <input name="unit" maxLength={20} required />
          </label>
          <label>
            {t("At least")}
            <input name="least" type="number" step="0.001" inputMode="decimal" />
          </label>
          <label>
            {t("At most")}
            <input name="most" type="number" step="0.001" inputMode="decimal" />
          </label>
        </div>
      )}
      <label className="qaCheck">
        <input type="checkbox" name="stop" />
        {t("A No stops the permit")}
      </label>
      <Reason t={t} least={5} />
      <Company t={t} />
      <Way t={t} />
    </EntryForm>
  );
}
function DecideForm({ x, way, ...props }) {
  const { t } = props;
  return (
    <EntryForm
      {...props}
      title={t(way === "approve" ? "Approve" : "Send back")}
      press={way === "approve" ? "Approve" : "Send back"}
      save={(v, send) => send(`hse/checklist-changes/${x.id}/decide`, { action: way, ...(v.reason && { comment: v.reason }) })}
    >
      <p>
        <b>
          {t(changeActions[x.action])}: {lineText(x, t)}
        </b>
      </p>
      <p className="siteNote">
        {x.by} · {x.reason}
      </p>
      {way === "return" && <Reason t={t} />}
    </EntryForm>
  );
}
