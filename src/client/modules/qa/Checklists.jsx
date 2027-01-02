// Checklists and tests: every list of a project on the left, the lines of the chosen
// one on the right with their switches, what waits for approval, and the versions. On
// a phone a list is a page of its own.
import { useEffect, useState } from "react";
import { ClipboardCheck, ClipboardList, History, Hourglass, Lock, LockOpen, Plus } from "lucide-react";
import { fullDate } from "../../../shared/longDate";
import {
  changeType,
  checklistsPath,
  lineKinds,
  lineSources,
  listKinds,
} from "../../../shared/qaChecklists";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { PageHeader, Toolbar, usePhone } from "../../platform/workdesk/PageHeader";
import { amount } from "../site/deskParts";
import { AddLineForm, DecisionForm, LockForm, SendAgainForm, SwitchForm } from "./checklistForms";
import { often } from "./TestPlans";
import { lineText, qaText } from "./words";
import "../site/siteOptions.css";
import "../site/workDesk.css";
import "./qaTests.css";
import { ProtocolButton } from "./QaProtocol";
import "./checklists.css";
const Wait = ({ error, t }) =>
  error ? <ApiState error={error} t={t} /> : <p role="status">{t("Loading")}</p>;
const stepOf = (x, t) =>
  x.itp ? [x.itp, x.stepNo && t("Step") + " " + x.stepNo].filter(Boolean).join(" · ") : null;
const versionOf = (x, t) =>
  x.example ? t("Example") : t("version") + " " + x.revision;
const limits = (v, t) =>
  [
    v.least !== null && v.least !== undefined && t("At least") + " " + amount(v.least),
    v.most !== null && v.most !== undefined && t("At most") + " " + amount(v.most),
  ]
    .filter(Boolean)
    .join(" · ");
// What a line asks for: a tick, a value with its limit, or how often a test is made.
const asks = (l, d, t) =>
  d.kind === "TEST"
    ? [often(l, d.unit, t), ...l.values.filter((v) => limits(v, t)).map((v) => `${limits(v, t)} ${v.unit}`)].join(" · ")
    : l.kind === "VALUE"
      ? limits(l, t) + " " + l.unit
      : t(lineKinds[l.kind]);
const Source = ({ l, t }) => (
  <span className="siteState lineSource" data-source={l.source}>
    {t(lineSources[l.source])}
    {l.addedBy && l.source === "ADDED" && " · " + l.addedBy}
  </span>
);
const pending = (l, t) => l.asked && t(l.asked.action === "OFF" ? "Switch-off asked" : "Switch-on asked");
const Pending = ({ l, t }) => l.asked && <small data-asked="">{pending(l, t)}</small>;
function Switch({ l, d, act, t }) {
  const word = t(l.on ? "On" : "Off");
  return (
    <button
      type="button"
      role="switch"
      className="lineSwitch"
      aria-checked={l.on}
      aria-label={[lineText(l, t) + ": " + word, pending(l, t)].filter(Boolean).join(", ")}
      disabled={!d.can.ask || !!l.asked || (l.locked && l.on)}
      onClick={() => act({ k: "switch", l })}
    >
      <span>{word}</span>
    </button>
  );
}
function LockMark({ l, d, act, t }) {
  const Icon = l.locked ? Lock : LockOpen;
  if (!d.can.approve || !d.can.ask)
    return l.locked ? (
      <span className="lineLock" role="img" aria-label={t("Locked")} title={t("Locked")}>
        <Lock size={16} aria-hidden="true" />
      </span>
    ) : null;
  return (
    <button
      type="button"
      className="lineLock"
      data-locked={l.locked}
      title={t(l.locked ? "Unlock" : "Lock")}
      aria-label={t(l.locked ? "Unlock" : "Lock") + ": " + lineText(l, t)}
      onClick={() => act({ k: "lock", l })}
    >
      <Icon size={16} aria-hidden="true" />
    </button>
  );
}
const Others = ({ l, t }) =>
  l.others.length > 0 && (
    <small>
      {t(l.on ? "Off at" : "On at")} {l.others.map((o) => o.name).join(", ")}
    </small>
  );
function LineTable({ d, act, t }) {
  return (
    <table className="lineTable">
      <thead>
        <tr>
          <th>{t("Line")}</th>
          <th>{t("Switch")}</th>
          <th className="lineMid">{t("Lock")}</th>
          <th>{t("Photo")}</th>
          <th>{t("Source")}</th>
        </tr>
      </thead>
      <tbody>
        {d.lines.map((l) => (
          <tr key={l.key} data-line={l.key}>
            <th scope="row">
              {lineText(l, t)}
              <small>
                {[asks(l, d, t), l.hold && t("Hold line"), l.standard].filter(Boolean).join(" · ")}
              </small>
              <Others l={l} t={t} />
              <Pending l={l} t={t} />
            </th>
            <td>
              <Switch {...{ l, d, act, t }} />
            </td>
            <td className="lineMid">
              <LockMark {...{ l, d, act, t }} />
            </td>
            <td>{l.photo ? t("Yes") : ""}</td>
            <td>
              <Source l={l} t={t} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
const LineRows = ({ d, act, t }) => (
  <ul className="siteLevels lineRows">
    {d.lines.map((l) => (
      <li key={l.key} data-line={l.key}>
        <span>
          <b>{lineText(l, t)}</b>
          <small>
            {[
              asks(l, d, t),
              l.photo && t("Photo needed"),
              l.hold && t("Hold line"),
              t(lineSources[l.source]) + (l.addedBy && l.source === "ADDED" ? " " + l.addedBy : ""),
            ]
              .filter(Boolean)
              .join(" · ")}
          </small>
          <Others l={l} t={t} />
          <Pending l={l} t={t} />
        </span>
        <LockMark {...{ l, d, act, t }} />
        <Switch {...{ l, d, act, t }} />
      </li>
    ))}
  </ul>
);
// "Switch off: Plywood joints taped", where it counts, who asked and who has it.
const asked = { ON: "Switch on", OFF: "Switch off", ADD: "New line", LOCK: "Lock", UNLOCK: "Unlock" };
const placeWords = (x, t) =>
  x.companyWide
    ? t("Every project")
    : [t(x.listTitle), stepOf(x, t), x.elementName].filter(Boolean).join(" · ");
function Waiting({ rows, actor, act, t }) {
  if (!rows.length) return null;
  return (
    <section className="siteCard" data-waiting="">
      <DeskSection title={t("Waiting for approval")} icon={Hourglass} count={rows.length}>
        <ul className="siteLevels">
          {rows.map((x) => (
            <li key={x.id} data-change={x.reference ?? x.request}>
              <span>
                <b>
                  {t(asked[x.action])}: {lineText({ text: x.text, te: x.line?.te }, t)}
                </b>
                <small>{placeWords(x, t)}</small>
                <small>{[x.by, fullDate(x.on), x.reason].join(" · ")}</small>
                <small>
                  {x.state === "PROPOSED"
                    ? t("Extra line of an inspection") + " · " + x.request
                    : x.state === "RETURNED"
                      ? t("Sent back") + (x.sentBack ? " · " + x.sentBack : "")
                      : t("With") + " " + x.with.join(", ")}
                </small>
              </span>
              {x.canDecide && (
                <div className="lineActs">
                  <button type="button" className="primary" onClick={() => act({ k: "approve", x })}>
                    {t(x.state === "PROPOSED" ? "Add to the list" : "Approve")}
                  </button>
                  <button type="button" onClick={() => act({ k: "return", x })}>
                    {t(x.state === "PROPOSED" ? "Not needed" : "Send back")}
                  </button>
                </div>
              )}
              {x.state !== "PROPOSED" && (
                <div className="lineActs">
                  <ProtocolButton {...{ actor, t }} docType={changeType} docId={x.id} projectId={x.projectId} />
                </div>
              )}
              {x.canSend && (
                <div className="lineActs">
                  <button type="button" onClick={() => act({ k: "again", x })}>
                    {t("Send again")}
                  </button>
                  <button type="button" onClick={() => act({ k: "drop", x })}>
                    {t("Drop")}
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
function Versions({ d, version, t }) {
  const { data } = useServerData(
    true,
    "qa/checklists/" + d.id + "/history",
    "",
    { projectId: d.projectId },
    String(version),
    true,
  );
  if (!data?.versions.length) return null;
  return (
    <section className="siteCard" data-versions="">
      <DeskSection title={t("Versions")} icon={History} count={data.versions.length} initial={false}>
        <ul className="siteLevels">
          {data.versions.map((v) => (
            <li key={v.revision} data-version={v.revision}>
              <span>
                <b>
                  {t("version")} {v.revision}
                </b>
                <small>
                  {v.change
                    ? [
                        t(asked[v.change.action]) + ": " + lineText({ text: v.change.text, te: v.change.line?.te }, t),
                        v.change.elementName,
                      ]
                        .filter(Boolean)
                        .join(" · ")
                    : t("First version")}
                </small>
                {v.reason && <small>{v.reason}</small>}
                <small>
                  {[
                    fullDate(v.on),
                    v.askedBy && t("Asked by") + " " + v.askedBy,
                    t(v.change ? "Approved by" : "Made by") + " " + v.by,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </small>
              </span>
              {v.inForce && (
                <span className="siteState" data-tone="good">
                  {t("In force")}
                </span>
              )}
            </li>
          ))}
        </ul>
      </DeskSection>
    </section>
  );
}
function OneList({ d, phone, element, choose, act, t }) {
  return (
    <section className="siteCard" data-list={d.id}>
      <DeskSection title={t(d.title)} icon={ClipboardCheck} summary={versionOf(d, t)}>
        <p className="siteNote">
          {[stepOf(d, t), d.checklist, d.projectId].filter(Boolean).join(" · ")}
        </p>
        {d.example && (
          <p className="siteNote">
            {t("Not in force. The figures are to confirm.")}
          </p>
        )}
        {d.elements.length > 0 && (
          <label className="qaChoose">
            {t("Part of the work")}
            <select value={element} onChange={(e) => choose(e.target.value)}>
              <option value="">{t("The whole project")}</option>
              {d.elements.map((e) => (
                <option key={e.code} value={e.code}>
                  {e.code} · {e.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {phone ? <LineRows {...{ d, act, t }} /> : <LineTable {...{ d, act, t }} />}
        {!d.can.open && (
          <p className="siteNote">{t("Own check lines are switched off for this project")}</p>
        )}
      </DeskSection>
    </section>
  );
}
function Lists({ lists, id, open, t }) {
  return Object.entries(listKinds).map(([kind, label]) => {
    const own = lists.filter((l) => l.kind === kind);
    return (
      own.length > 0 && (
        <section key={kind} className="siteCard" data-kind={kind}>
          <DeskSection title={t(label)} icon={ClipboardList} count={own.length}>
            <ul className="siteRows">
              {own.map((l) => (
                <li key={l.id}>
                  <button
                    type="button"
                    className="workRow sitePick deskRow"
                    data-row={l.id}
                    aria-current={l.id === id ? "true" : undefined}
                    onClick={() => open(l.id)}
                  >
                    <span>
                      <b>{t(l.title)}</b>
                      <small>
                        {[stepOf(l, t), versionOf(l, t), `${l.on}/${l.all} ${t("on")}`]
                          .filter(Boolean)
                          .join(" · ")}
                      </small>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </DeskSection>
        </section>
      )
    );
  });
}
export default function Checklists({ actor, go, route, scope }) {
  const t = qaText(actor.language),
    phone = usePhone(699),
    [version, bump] = useState(0),
    [q, find] = useState(""),
    [chosen, choose] = useState(""),
    [own, setProject] = useState(""),
    [doing, act] = useState(null),
    asked = route.id ?? "",
    // A list has an underscore or is the pour card; anything else is a change to look at.
    isList = !asked || asked.includes("_") || asked === "POUR-CARD",
    project = scope && scope !== "all" ? scope : own || "all",
    page = useServerData(
      true,
      "qa/checklists",
      "",
      { projectId: project, ...(!isList && { change: asked }) },
      String(version),
      true,
    ),
    all = page.data?.lists ?? [],
    wanted = isList ? asked : (page.data?.opens ?? ""),
    id = all.some((l) => l.id === wanted) ? wanted : phone ? "" : (all[0]?.id ?? ""),
    list = useServerData(
      !!id,
      "qa/checklists/" + id,
      "",
      { projectId: page.data?.projectId, ...(chosen && { element: chosen }) },
      String(version),
      true,
    ),
    d = id && list.data?.id === id && list.data.projectId === page.data?.projectId ? list.data : null,
    open = (next) => {
      choose("");
      go(checklistsPath, "All", next, scope);
    },
    lone = phone && !!id;
  useEffect(() => {
    if (phone) scrollTo(0, 0);
  }, [route.id, phone]);
  const words = q.trim().toLowerCase(),
    shown = all.filter((l) =>
      [t(l.title), l.title, l.itp].filter(Boolean).join(" ").toLowerCase().includes(words),
    ),
    props = {
      t,
      d,
      element: chosen,
      close: () => act(null),
      done: () => {
        act(null);
        bump((n) => n + 1);
      },
    },
    add = d?.can.ask && (
      <button type="button" className="primary" onClick={() => act({ k: "add" })}>
        <Plus size={16} aria-hidden="true" />
        {t(d.kind === "TEST" ? "Add a test" : "Add a line")}
      </button>
    ),
    waiting = page.data && <Waiting rows={page.data.waiting} {...{ actor, act, t }} />,
    right = id && (
      <div className="siteList">
        {d ? (
          <OneList {...{ d, phone, act, t, choose }} element={chosen} />
        ) : (
          <Wait error={list.error} t={t} />
        )}
        {!phone && waiting}
        {d && <Versions key={d.id + d.projectId} {...{ d, version, t }} />}
      </div>
    );
  return (
    <div className="sitePage qaTests qaLists">
      <PageHeader
        title={t("Checklists and tests")}
        parent={t("Quality")}
        glyph={<ClipboardCheck />}
        t={t}
        back={() => (lone ? open("") : go("/home", "All", "", scope))}
        primary={add || null}
      />
      {!page.data ? (
        <Wait error={page.error} t={t} />
      ) : (
        <>
          {!lone && (
            <Toolbar
              t={t}
              active={!!own}
              search={
                <input
                  type="search"
                  placeholder={t("Search checklists")}
                  aria-label={t("Search checklists")}
                  value={q}
                  onChange={(e) => find(e.target.value)}
                />
              }
              filters={
                (!scope || scope === "all") && page.data.projects.length > 1 ? (
                  <select
                    aria-label={t("Project")}
                    value={page.data.projectId}
                    onChange={(e) => {
                      choose("");
                      setProject(e.target.value);
                    }}
                  >
                    {page.data.projects.map((p) => (
                      <option key={p.code} value={p.code}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                ) : null
              }
            />
          )}
          {lone ? (
            right
          ) : (
            <div className={"siteSplit" + (right ? " lineSplit" : " siteLone")}>
              <div className="siteList">
                {phone && waiting}
                {shown.length ? (
                  <Lists lists={shown} id={phone ? "" : id} open={open} t={t} />
                ) : (
                  <section className="siteCard">
                    <p className="siteNote" role="status">
                      {t("No checklist here")}
                    </p>
                  </section>
                )}
              </div>
              {right}
            </div>
          )}
        </>
      )}
      {doing?.k === "add" && <AddLineForm {...props} />}
      {doing?.k === "switch" && <SwitchForm l={doing.l} {...props} />}
      {doing?.k === "lock" && <LockForm l={doing.l} {...props} />}
      {["approve", "return", "drop"].includes(doing?.k) && (
        <DecisionForm x={doing.x} way={doing.k} place={placeWords(doing.x, t)} {...props} />
      )}
      {doing?.k === "again" && <SendAgainForm x={doing.x} {...props} />}
    </div>
  );
}
