// The permits to work: the register, and one permit with its work, crew, checks, steps
// and the log of the gates. ?q=issue opens the checklist at the place.
import { useEffect, useState } from "react";
import { ClipboardCheck, FileText, FlaskConical, HardHat, ListChecks, Route, ShieldAlert, Workflow } from "lucide-react";
import { gasLimits, permitCodes, permitStates, permitTimes } from "../../../shared/hse";
import { gateWords, permitsPath, requestPath } from "../../../shared/hsePermits";
import { jsaPath } from "../../../shared/hseRisk";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection, RecordLink } from "../../platform/workdesk/DeskParts";
import { DrawingRefChips } from "../../platform/workdesk/DrawingRefPicker";
import { PageHeader, Toolbar, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { deskPath } from "../../../shared/siteDesk";
import { lineText } from "../qa/words";
import { Facts, shortDay, SiteQueue } from "../site/deskParts";
import { figure, useTold } from "./checkParts";
import { AnswerWord } from "./InspectLines";
import { PermitForm } from "./permitForms";
import PermitIssue from "./PermitIssue";
import { leftWords, nameLine, PermitRow, PermitWord, Pictures, spanWords } from "./permitParts";
import { hour, indiaDay, Pages, useTop, Wait } from "./workerParts";
import { hseText } from "./words";
const states = { ACTIVE: permitTimes.ACTIVE, WAITING: "Waiting", SCHEDULED: permitTimes.SCHEDULED, EXPIRED: permitTimes.EXPIRED, SUSPENDED: permitStates.SUSPENDED, HANDED_BACK: permitStates.HANDED_BACK, CLOSED: permitStates.CLOSED, REFUSED: permitStates.REFUSED };
export default function Permits(props) {
  const { actor, go, route, scope } = props,
    t = hseText(actor.language),
    [version, bump] = useState(0),
    refresh = () => bump((n) => n + 1),
    { data: d, error } = useServerData(!!route.id, "hse/permits/" + route.id, "", undefined, String(version), true);
  useTop(route.id + "/" + route.q);
  useEffect(() => {
    window.addEventListener("cls-files-synced", refresh);
    return () => window.removeEventListener("cls-files-synced", refresh);
  }, []);
  if (!route.id) return <Register {...props} version={version} t={t} />;
  const issuing = route.q === "issue" && d?.can.issue,
    back = () => (issuing ? go(permitsPath, "All", route.id, scope) : go(permitsPath, "All", "", scope));
  return (
    <div className="sitePage hseRisk hsePermits">
      <PageHeader title={d ? `${d.reference} · ${t(permitCodes[d.type])}` : t("Permit to work")} parent={t("Permits to work")} glyph={<ClipboardCheck />} t={t} back={back} phoneAction />
      {!d ? (
        <Wait error={error} t={t} />
      ) : issuing ? (
        <PermitIssue
          key={d.id}
          {...{ actor, d, t }}
          done={() => {
            refresh();
            go(permitsPath, "All", d.id, scope);
          }}
        />
      ) : (
        <Permit key={d.id} {...{ actor, d, go, scope, refresh, t }} />
      )}
    </div>
  );
}
// ---------- the register ----------
function Register({ actor, go, scope, version, t }) {
  const phone = usePhone(),
    [told] = useTold(),
    [page, turn] = useState(1),
    [state, pick] = useState(""),
    [type, choose] = useState(""),
    [search, find] = useState(""),
    { data, error } = useServerData(
      true,
      permitsPath.slice(1),
      "",
      { projectId: scope || "all", page, size: 20, ...(state && { state }), ...(type && { type }), ...(search && { search }) },
      String(version),
      true,
    ),
    at = (fn) => (e) => {
      turn(1);
      fn(e.target.value);
    },
    ask = data?.projects.some((p) => p.canAsk) && (
      <button type="button" className={phone ? "primary" : "siteView"} onClick={() => go(requestPath, "All", "", scope)}>
        {t("Request permit")}
      </button>
    );
  return (
    <div className="sitePage hseRisk hsePermits">
      <PageHeader title={t("Permits to work")} parent={t("Safety")} glyph={<ClipboardCheck />} t={t} back={() => go("/home", "All", "", scope)} primary={phone ? null : ask || null} />
      <SiteQueue actor={actor} project={scope || "all"} />
      {told && (
        <p className="siteCard siteNote" role="status">
          {t(told)}
        </p>
      )}
      <Toolbar
        t={t}
        filterSheet
        active={!!state || !!type}
        search={<input type="search" aria-label={t("Search")} placeholder={t("Search")} value={search} onChange={at(find)} />}
        filters={
          <div className="siteForm sitePair">
            <label>
              {t("Status")}
              <select value={state} onChange={at(pick)}>
                <option value="">{t("All")}</option>
                {Object.entries(states).map(([k, words]) => (
                  <option key={k} value={k}>
                    {t(words)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("Permit type")}
              <select value={type} onChange={at(choose)}>
                <option value="">{t("All")}</option>
                {Object.entries(permitCodes).map(([k, words]) => (
                  <option key={k} value={k}>
                    {t(words)}
                  </option>
                ))}
              </select>
            </label>
          </div>
        }
      />
      {!data ? (
        <Wait error={error} t={t} />
      ) : (
        <div className="siteList siteScroll">
          <section className="siteCard" data-permits={data.total}>
            <DeskSection title={t("Permits to work")} icon={ClipboardCheck} count={data.total}>
              {data.rows.length ? (
                <ul className="siteRows">
                  {data.rows.map((x) => (
                    <li key={x.id}>
                      <PermitRow x={x} many={data.projects.length > 1} open={() => go(permitsPath, "All", x.id, scope)} t={t} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="siteNote" role="status">
                  {t("No permit here")}
                </p>
              )}
              <Pages {...{ data, page, turn, t }} />
            </DeskSection>
          </section>
        </div>
      )}
      {phone && ask && <PhoneActionBar t={t}>{ask}</PhoneActionBar>}
    </div>
  );
}
// ---------- one permit ----------
const actions = [
  ["authorise", "Authorise"],
  ["decideTime", "Decide on more time"],
  ["close", "Close permit"],
  ["resume", "Resume"],
  ["handBack", "Hand back"],
  ["again", "Ask again"],
  ["refuse", "Refuse"],
  ["gasTest", "Enter gas test"],
  ["extend", "Ask for more time"],
  ["suspend", "Suspend"],
];
// The state with its time: active with what is left, or what it waits for.
function Bar({ d, t }) {
  const tone = d.state === "ACTIVE" ? (d.minutesLeft <= 30 ? "warn" : "good") : ["EXPIRED", "REFUSED", "SUSPENDED"].includes(d.state) ? "bad" : "plain";
  return (
    <p className="permitBar" data-tone={tone} data-state={d.state} role="status">
      <b>{t(d.stateWord)}</b> · {spanWords(d.from, d.to)}
      {d.minutesLeft !== null && ` · ${leftWords(d.minutesLeft, t)} ${t("left")}`}
      {d.waitingWith.length > 0 && ` · ${t("With")} ${d.waitingWith.join(", ")}`}
    </p>
  );
}
const Steps = ({ d, t }) => (
  <ol className="permitSteps" aria-label={t("Steps")}>
    {d.steps.map((s) => (
      <li key={s.key} data-step={s.key} data-done={s.at && !s.now ? "" : undefined} aria-current={s.now ? "step" : undefined}>
        {t(s.label)}
        {s.at && !s.now ? " " + hour(s.at) : ""}
      </li>
    ))}
  </ol>
);
function Permit({ actor, d, go, scope, refresh, t }) {
  const phone = usePhone(),
    [doing, act] = useState(""),
    waits = ["REQUESTED", "ISSUED"].includes(d.state),
    look = useServerData(waits, `hse/permits/${d.id}/check`, "", undefined, d.version + d.state, true).data,
    faults = [...(look?.faults ?? []), ...(look?.workers ?? []).map((w) => `${w.code}: ${w.reasons[0]}`)],
    buttons = [
      d.can.issue && (
        <button key="issue" type="button" className="primary" onClick={() => go(permitsPath, "All", d.id, scope, { q: "issue" })}>
          {t("Issue at the place")}
        </button>
      ),
      ...actions
        .filter(([k]) => d.can[k] && !(k === "refuse" && d.can.issue))
        .map(([k, label], n) => (
          <button key={k} type="button" className={n || d.can.issue || ["refuse", "gasTest", "extend", "suspend"].includes(k) ? undefined : "primary"} onClick={() => act(k)}>
            {t(label)}
          </button>
        )),
    ].filter(Boolean);
  return (
    <>
      <div className="siteScroll siteList" data-permit-page={d.reference} data-state={d.state}>
        <Bar d={d} t={t} />
        <Steps d={d} t={t} />
        {!phone && buttons.length > 0 && <div className="siteButtons permitActs">{buttons}</div>}
        {faults.length > 0 && (
          <section className="siteCard" data-faults={faults.length}>
            <DeskSection title={t("In the way of the next step")} icon={ShieldAlert} count={faults.length}>
              <ul className="siteRows">
                {faults.map((words) => (
                  <li key={words} className="hseRow siteGap">
                    {t(words)}
                  </li>
                ))}
              </ul>
            </DeskSection>
          </section>
        )}
        <div className="permitTwo">
          <div className="siteList">
            <Work {...{ actor, d, go, scope, t }} />
            <Checks d={d} t={t} />
            {(d.gasTest || d.isolation || d.gasTests.length > 0 || d.isolations.length > 0) && <Gas d={d} t={t} />}
          </div>
          <div className="siteList">
            <Crew d={d} t={t} />
            <Protocol d={d} t={t} />
            <Log d={d} t={t} />
          </div>
        </div>
      </div>
      {phone && buttons.length > 0 && <PhoneActionBar t={t}>{buttons}</PhoneActionBar>}
      {doing && (
        <PermitForm
          {...{ actor, d, t }}
          what={doing}
          close={() => act("")}
          done={(x) => {
            act("");
            if (doing === "again" && x?.id) go(permitsPath, "All", x.id, scope);
            refresh();
          }}
        />
      )}
    </>
  );
}
function Work({ actor, d, go, scope, t }) {
  return (
    <section className="siteCard">
      <DeskSection title={t("Work and drawings")} icon={FileText} summary={d.projectId}>
        <div className="siteHead">
          <h3>{d.title}</h3>
          <PermitWord x={d} t={t} />
        </div>
        {d.drawings.length > 0 && <DrawingRefChips refs={d.drawings} actor={actor} />}
        {d.suspendedReason && (
          <p className="siteWarn" role="note">
            <b>{t("Suspended")}</b> · {d.suspendedReason}
          </p>
        )}
        {d.refusedReason && (
          <p className="siteWarn" role="note">
            <b>{t("Refused")}</b> · {d.refusedReason}
          </p>
        )}
        {d.moreTime && (
          <p className="siteNote" role="note">
            <b>
              {t("More time asked for")}: {hour(d.moreTime.to)}
            </b>{" "}
            · {d.moreTime.reason}
          </p>
        )}
        <Facts
          rows={[
            [
              t("Work"),
              d.workItem && (
                <RecordLink key="w" icon={Route} onOpen={() => go(deskPath, "All", d.workItemId, d.projectId)}>
                  {d.workItem}
                </RecordLink>
              ),
            ],
            [t("Place"), d.location],
            [t("WBS code"), [d.wbsCode, d.activity?.title].filter(Boolean).join(" · ") || null],
            [t("Work order"), [d.workOrder, d.party].filter(Boolean).join(" · ") || null],
            [
              "JSA",
              d.jsa && (
                <RecordLink key="j" icon={ListChecks} onOpen={() => go(jsaPath, "All", d.jsa.id, d.projectId)}>
                  {d.jsa.reference}
                </RecordLink>
              ),
            ],
            [t("Supervisor"), d.supervisor],
            [t("Issued by"), d.issuedBy ?? d.issuer],
            [
              t("Cranes"),
              d.machines.length
                ? d.machines.map((m) => (
                    <span key={m.id} className="permitThing" data-tone={m.words.length ? "bad" : undefined}>
                      {m.tag} · {t(m.name)}
                      {m.words.length > 0 && <small>{t(m.words[0])}</small>}
                    </span>
                  ))
                : null,
            ],
            [
              t("Scaffolds"),
              d.scaffolds.length
                ? d.scaffolds.map((s) => (
                    <span key={s.tag} className="permitThing" data-tone={s.words.length ? "bad" : undefined}>
                      {s.tag} · {t(s.words[0] ?? "Green tag")}
                    </span>
                  ))
                : null,
            ],
            [t("PPE"), d.ppe.map((x) => t(x)).join(", ") || null],
            [t("Urgent"), d.urgentReason],
            [t("More time given"), d.extensions ? `${d.extensions} / 2` : null],
            [t("Hand back by"), d.handbackDueAt && !d.closedAt ? `${shortDay(indiaDay(d.handbackDueAt))}, ${hour(d.handbackDueAt)}` : null],
            [t("Words at the handback"), d.handbackNote],
          ]}
        />
        <Pictures list={d.photos} label="Photos of the request" t={t} />
        {d.again && (
          <p className="siteNote">
            {t("Asked for again")}:{" "}
            <RecordLink icon={ClipboardCheck} onOpen={() => go(permitsPath, "All", d.again.id, scope)}>
              {d.again.reference}
            </RecordLink>
          </p>
        )}
      </DeskSection>
    </section>
  );
}
function Checks({ d, t }) {
  const word = (l) => (typeof d.answers[l.key] === "boolean" ? (d.answers[l.key] ? "YES" : "NO") : d.answers[l.key] === "NA" ? "NA" : null);
  return (
    <section className="siteCard" data-checks={Object.keys(d.answers).length}>
      <DeskSection title={t("Checks")} icon={ListChecks} count={d.lines.length}>
        <ul className="siteRows">
          {d.lines.map((l) => (
            <li key={l.key} className="hseRow" data-line={l.key}>
              <span>
                <b>{lineText(l, t)}</b>
                {d.lineValues[l.key] !== undefined && (
                  <small>
                    {figure(d.lineValues[l.key])} {l.unit}
                  </small>
                )}
              </span>
              {word(l) ? <AnswerWord answer={word(l)} t={t} /> : <span className="siteState">{t("Not answered")}</span>}
            </li>
          ))}
        </ul>
        <Pictures list={d.issuePhotos} label="Photos at the place" t={t} />
        <Pictures list={d.closePhotos} label="Photos of the handback" t={t} />
      </DeskSection>
    </section>
  );
}
function Gas({ d, t }) {
  return (
    <section className="siteCard" data-gas={d.gasTests.length}>
      <DeskSection title={t("Gas tests and isolations")} icon={FlaskConical} count={d.gasTests.length + d.isolations.length}>
        {d.gasTests.map((x) => (
          <div key={x.at} className="hseRow">
            <span>
              <b>
                {shortDay(indiaDay(x.at))}, {hour(x.at)} · {x.name}
              </b>
              <small>
                {Object.entries(gasLimits)
                  .map(([k, l]) => `${l.name} ${figure(x[k])} ${l.unit}`)
                  .join(" · ")}
              </small>
            </span>
            <span className="siteState" data-tone={x.ok ? "good" : "bad"}>
              {t(x.ok ? "Within the limits" : "Outside the limits")}
            </span>
          </div>
        ))}
        {d.gasTest && !d.gasTests.length && <p className="siteNote">{t("No gas test yet")}</p>}
        {d.isolations.map((x) => (
          <div key={x.lock} className="hseRow">
            <span>
              <b>{x.point}</b>
            </span>
            <span className="siteState">
              {t("Lock")} {x.lock}
            </span>
          </div>
        ))}
        {d.isolation && !d.isolations.length && <p className="siteNote">{t("No isolation yet")}</p>}
      </DeskSection>
    </section>
  );
}
function Crew({ d, t }) {
  return (
    <section className="siteCard" data-crew={d.workers.length} data-refused={d.refusedWorkers.length}>
      <DeskSection title={t("Crew")} icon={HardHat} count={d.workers.length}>
        <ul className="siteRows">
          {d.refusedWorkers.map((w) => (
            <li key={w.id} className="hseRow" data-worker={w.code}>
              <span>
                <b>{nameLine(w)}</b>
                <small>{t(w.reason)}</small>
              </span>
              <span className="siteState" data-tone="bad">
                {t("Refused")}
              </span>
            </li>
          ))}
          {d.workers.map((w) => (
            <li key={w.id} className="hseRow" data-worker={w.code}>
              <span>
                <b>{nameLine(w)}</b>
                <small>{t(w.trade)}</small>
              </span>
              <span className="siteState" data-tone="good">
                {t("Ready")}
              </span>
            </li>
          ))}
        </ul>
      </DeskSection>
    </section>
  );
}
// Who did each step, as what, when, and where: every decision is made online.
function Protocol({ d, t }) {
  return (
    <section className="siteCard">
      <DeskSection title={t("Protocol")} icon={Workflow}>
        <ol className="siteRows permitProtocol">
          {d.steps.map((s) => (
            <li key={s.key} className="hseRow" data-step={s.key}>
              <span>
                <b>{t(s.label)}</b>
                <small>
                  {[
                    s.by,
                    s.designation && t(s.designation),
                    s.place,
                    s.metres !== undefined && s.metres !== null && `${s.metres} m ${t("from the site")}`,
                    s.at && s.online !== undefined && t(s.online ? "Online" : "Without signal"),
                  ]
                    .filter(Boolean)
                    .join(" · ") || "—"}
                </small>
              </span>
              <span>{s.at ? `${shortDay(indiaDay(s.at))}, ${hour(s.at)}` : "—"}</span>
            </li>
          ))}
        </ol>
      </DeskSection>
    </section>
  );
}
function Log({ d, t }) {
  return (
    <section className="siteCard" data-log={d.log.length}>
      <DeskSection title={t("Gate log of this work")} icon={ShieldAlert} count={d.log.length}>
        {!d.log.length && <p className="siteNote">{t("Nothing was refused")}</p>}
        <LogRows rows={d.log} t={t} />
      </DeskSection>
    </section>
  );
}
export const LogRows = ({ rows, t }) => (
  <ul className="siteRows">
    {rows.map((x) => (
      <li key={x.id} className="hseRow" data-gate={x.gate}>
        <span>
          <b>{t(x.reason)}</b>
          <small>{[t(gateWords[x.gate]), x.worker ?? x.machine ?? x.card, x.item, x.permit, x.by].filter(Boolean).join(" · ")}</small>
        </span>
        <span>
          {shortDay(indiaDay(x.at))}, {hour(x.at)}
        </span>
      </li>
    ))}
  </ul>
);
