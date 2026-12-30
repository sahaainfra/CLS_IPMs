import { useState } from "react";
import {
  Boxes,
  Check,
  Copy,
  GitCompare,
  History,
  Link2,
  ListChecks,
  Ruler,
  Send,
  Undo2,
  Upload,
} from "lucide-react";
import { disciplines, filePath, leastRemark, paperNames } from "../../../shared/engg";
import { registerPath, sitePath } from "../../../shared/enggRegister";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { DeskSection, DeskTabs } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { RecordTimeline } from "../../platform/workdesk/RecordThread";
import { useSend } from "../proc/parts";
import {
  Band,
  Compare,
  Notice,
  OpenFile,
  rev,
  RevisionRows,
  State,
  useWords,
} from "./drawingParts";
import { AddElements, AddFile, NewRevision, Release } from "./RevisionForms";
import { ReasonForm } from "./TransmittalForms";
import { WhereUsed } from "./WhereUsed";
import "./engg.css";
import "./register.css";
import "./approvals.css";
const usedTab = "Where used";
// One drawing. The revision to work from stands first, then every other one
// with its band, who holds a copy, and what the drawing is for.
export default function Drawing(props) {
  return <Record key={props.route.id} {...props} />;
}
function Record({ actor, route, go, scope, hasPath }) {
  const { t, dates } = useWords(actor),
    phone = usePhone(),
    [version, refresh] = useState(0),
    [tab, pick] = useState(route.tab === "Approvals" ? "Approvals" : "Drawing"),
    [sheet, open] = useState(""),
    [paperOf, choose] = useState(""),
    { busy, send, error: refused } = useSend("engg/", t),
    { data: d, error } = useServerData(
      !!route.id,
      "engg/drawings/" + route.id,
      "",
      undefined,
      String(version),
      true,
    );
  const back = () =>
      hasPath(registerPath)
        ? go(registerPath, "All", "", scope)
        : go(sitePath, "All", "", scope),
    again = () => {
      open("");
      refresh((n) => n + 1);
    };
  if (!d)
    return (
      <div className="enggPage regPage">
        <PageHeader
          title={t("Drawing")}
          parent={t("Drawings")}
          t={t}
          glyph={<Ruler />}
          back={back}
        />
        {error || !route.id ? (
          <ApiState error={error ?? { state: "missing" }} t={t} />
        ) : (
          <p role="status">{t("Loading")}</p>
        )}
      </div>
    );
  const current = d.revisions.find((r) => r.id === d.currentId),
    now = current ?? d.revisions[0],
    asked = d.revisions.find((r) => r.id === d.asked),
    can = (what) => d.revisions.find((r) => r.can[what]),
    release = can("release"),
    draft = can("submit"),
    empty = d.revisions.find((r) => r.can.file && !r.fileUrl),
    mine = d.copies?.find((c) => c.mine),
    // The revision whose papers and history stand under Approvals: the one that
    // was picked, the one that waits, the one of the link, or the newest.
    waits = (r) => r.state === "SUBMITTED" || r.withdrawal?.state === "SUBMITTED",
    approval =
      d.revisions.find((r) => r.id === paperOf) ??
      d.revisions.find(waits) ??
      (asked?.papers.length
        ? asked
        : (d.revisions.find((r) => r.papers.length) ?? d.revisions[0])),
    issued = can("withdraw"),
    elements = can("elements"),
    // The elements that stand on a replaced revision only.
    left = d.elements.find((e) => !e.usable && e.source.revisionId !== elements?.id);
  const button = (key, label, Icon, run, main = false) => (
    <button
      key={key}
      type="button"
      className={main ? "primary" : "deskAction"}
      disabled={busy}
      onClick={run}
    >
      <Icon size={16} aria-hidden="true" />
      {label}
    </button>
  );
  // The next step of this person, the most urgent one first.
  const step =
    (mine &&
      button(
        "copy",
        t("Acknowledge copy"),
        Check,
        () =>
          send(
            "copies/" + mine.id + "/acknowledge",
            "POST",
            { device: phone ? "PHONE" : "WEB" },
            again,
          ),
        true,
      )) ||
    (release && button("release", t("Release to site"), Send, () => open("release"), true)) ||
    (draft &&
      button(
        "submit",
        t("Submit for approval"),
        Send,
        () => send("revisions/" + draft.id + "/submit", "POST", {}, again),
        true,
      )) ||
    (empty && button("file", t("Add the file"), Upload, () => open("file"), true)) ||
    null;
  const compare =
      d.can.compare && button("compare", t("Compare"), GitCompare, () => open("compare")),
    more = [
      d.can.revise && button("revision", t("New revision"), History, () => open("revision")),
      issued &&
        button("withdraw", t("Withdraw {revision}", { revision: rev(issued.revision) }), Undo2, () =>
          open("withdraw"),
        ),
      elements && button("elements", t("Add elements"), Boxes, () => open("elements")),
    ].filter(Boolean),
    file = now && (
      <OpenFile
        url={now.fileUrl}
        main={!step}
        label={t("Open {revision}", { revision: rev(now.revision) })}
      />
    );
  return (
    <div className="enggPage regPage">
      <PageHeader
        title={d.number}
        parent={t("Drawings")}
        t={t}
        glyph={<Ruler />}
        back={back}
        primary={phone ? null : step}
        secondary={compare || null}
        more={<>{more}</>}
      />
      <DeskTabs label={d.number}>
        {["Drawing", "Details", hasPath(filePath) && usedTab, approval && "Approvals"].filter(Boolean).map((k) => (
          <button key={k} type="button" aria-pressed={tab === k} onClick={() => pick(k)}>
            {t(k, k === usedTab ? {} : undefined)}
          </button>
        ))}
      </DeskTabs>
      {!sheet && refused}
      {asked && !asked.usable && current && (
        <Notice>
          {t("This link is for {old}. {revision} is in use now.", {
            old: rev(asked.revision),
            revision: rev(current.revision),
          })}
        </Notice>
      )}
      {d.notice && <Notice>{t(d.notice)}</Notice>}
      {tab === "Drawing" && (
        <div className="regColumns even">
          <div className="regSide">
            <section className="enggCard" data-card="now">
              <div className="regTop">
                <small>
                  {[t(disciplines[d.discipline]), d.originator].filter(Boolean).join(" · ")}
                </small>
                <p>{d.title}</p>
              </div>
              {now ? (
                <div className="regNow" data-usable={now.usable}>
                  <span>
                    <b>
                      {rev(now.revision)} · {now.statusCode}
                    </b>
                    <small>
                      {now.usable
                        ? now.releasedAt
                          ? t("In use since {date}", { date: dates(now.releasedAt) })
                          : t("In use")
                        : t(now.word)}
                    </small>
                  </span>
                  {!phone && file}
                </div>
              ) : (
                <p className="enggEmpty">{t("No revision yet")}</p>
              )}
              {now && !now.usable && <Band {...{ r: now, t, dates }} />}
              {now?.pictureUrl && (
                <a className="regPicture" href={now.fileUrl} target="_blank" rel="noreferrer">
                  <img src={now.pictureUrl} alt={d.number + " " + rev(now.revision)} />
                </a>
              )}
            </section>
            <section className="enggCard" data-card="revisions">
              <DeskSection
                title={t("Revisions")}
                icon={History}
                count={d.revisions.length}
              >
                {d.revisions.length ? (
                  <RevisionRows {...{ d, t, dates }} />
                ) : (
                  <p className="enggEmpty">{t("No revision yet")}</p>
                )}
              </DeskSection>
            </section>
          </div>
          <div className="regSide">
            {d.copies && now && (
              <section className="enggCard" data-card="copies">
                <DeskSection
                  title={t("Controlled copies of {revision}", {
                    revision: rev(now.revision),
                  })}
                  icon={Copy}
                  summary={
                    d.copies.length
                      ? t("{n} of {total}", {
                          n: d.copies.filter((c) => c.word === "Acknowledged").length,
                          total: d.copies.length,
                        })
                      : null
                  }
                >
                  <Copies {...{ copies: d.copies, t, dates }} />
                </DeskSection>
              </section>
            )}
            <section className="enggCard" data-card="elements">
              <DeskSection
                title={t("Elements on this drawing")}
                icon={Boxes}
                count={d.elements.length}
                initial={!phone || d.elements.some((e) => !e.usable)}
              >
                <Elements {...{ rows: d.elements, t }} />
              </DeskSection>
            </section>
          </div>
        </div>
      )}
      {tab === "Details" && <Details {...{ d, t, dates }} />}
      {tab === usedTab && (
        <section className="enggCard" data-card="used">
          <DeskSection title={t(usedTab, {})} icon={ListChecks}>
            <WhereUsed drawingId={d.id} language={actor.language} />
          </DeskSection>
        </section>
      )}
      {tab === "Approvals" && approval && (
        <Papers
          key={approval.id}
          {...{ d, r: approval, actor, t, choose, again, version }}
        />
      )}
      {phone && tab !== "Approvals" && (file || step) && (
        <PhoneActionBar t={t}>
          {file}
          {step}
        </PhoneActionBar>
      )}
      {sheet === "compare" && <Compare {...{ d, t, dates }} close={() => open("")} />}
      {sheet === "release" && (
        <Release {...{ d, r: release, t }} close={() => open("")} done={again} />
      )}
      {sheet === "withdraw" && issued && (
        <ReasonForm
          heading={t("Withdraw {revision}", { revision: rev(issued.revision) })}
          note={t("It stays in use until the Design Coordinator and the Project Manager approve. Then nobody may use it.")}
          path={"revisions/" + issued.id + "/withdraw"}
          reason={issued.withdrawal?.reason}
          least={leastRemark}
          t={t}
          close={() => open("")}
          done={() => {
            choose(issued.id);
            pick("Approvals");
            again();
          }}
        />
      )}
      {sheet === "file" && (
        <AddFile {...{ d, r: empty, actor, t }} close={() => open("")} done={again} />
      )}
      {sheet === "revision" && (
        <NewRevision {...{ d, actor, t }} close={() => open("")} done={again} />
      )}
      {sheet === "elements" && (
        <AddElements
          {...{ d, r: elements, from: left?.source, t }}
          close={() => open("")}
          done={again}
        />
      )}
    </div>
  );
}
// The approvals of one revision and everything that happened to it.
function Papers({ d, r, actor, t, choose, again, version }) {
  const { data: rows, error } = useServerData(
    true,
    "engg/revisions/" + r.id + "/history",
    "",
    undefined,
    String(version),
    true,
  );
  return (
    <>
      {d.revisions.length > 1 && (
        <DeskTabs label={t("Revisions")}>
          {d.revisions.map((x) => (
            <button
              key={x.id}
              type="button"
              aria-pressed={x.id === r.id}
              onClick={() => choose(x.id)}
            >
              {rev(x.revision)}
            </button>
          ))}
        </DeskTabs>
      )}
      <div className="regColumns even">
        <div className="regSide">
          {r.papers.map((p, i) => (
            <div key={p.docId + r.state + r.withdrawal?.state} className="apOne">
              {r.papers.length > 1 && <h3>{t(paperNames[p.docType])}</h3>}
              <ApprovalProtocol
                {...p}
                language={actor.language}
                // Only the newest paper can wait for somebody.
                quiet={i > 0}
                onChange={again}
                summary={[
                  r.papers.length > 1 && t(paperNames[p.docType]),
                  d.number + " " + rev(r.revision),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              />
            </div>
          ))}
          {!r.papers.length && (
            <section className="enggCard">
              <p className="enggEmpty">{t("No approval yet")}</p>
            </section>
          )}
        </div>
        <section className="enggCard" data-card="history">
          <DeskSection title={t("History")} icon={History} count={rows?.length}>
            {rows ? (
              <RecordTimeline rows={rows} language={actor.language} />
            ) : (
              <p role={error ? "alert" : "status"} className="enggEmpty">
                {t(error?.message ?? "Loading")}
              </p>
            )}
          </DeskSection>
        </section>
      </div>
    </>
  );
}
const Copies = ({ copies, t, dates }) =>
  copies.length ? (
    <ul className="enggRows">
      {copies.map((c) => (
        <li key={c.id} data-copy={c.name}>
          <div>
            <b>{[c.name, c.role && t(c.role)].filter(Boolean).join(" · ")}</b>
            <small>
              {[
                c.place,
                c.at
                  ? t("Acknowledged {date}", { date: dates(c.at) }) +
                    ", " +
                    t(c.device === "PHONE" ? "on the phone" : "on the web")
                  : t("Sent {date}", { date: dates(c.sentAt) }),
              ]
                .filter(Boolean)
                .join(" · ")}
            </small>
          </div>
          <State word={c.word} t={t} />
        </li>
      ))}
    </ul>
  ) : (
    <p className="enggEmpty">{t("Nobody holds a copy yet")}</p>
  );
const Elements = ({ rows, t }) =>
  rows.length ? (
    <ul className="enggRows">
      {rows.map((e) => (
        <li key={e.id} data-element={e.code}>
          <div>
            <b>{e.name}</b>
            <small>
              {[e.code, rev(e.source.revision), e.wbsCode ?? e.location]
                .filter(Boolean)
                .join(" · ")}
            </small>
            {!e.usable && e.current && (
              <small className="enggBack">
                {t("Not confirmed on {revision} yet", {
                  revision: rev(e.current.revision),
                })}
              </small>
            )}
          </div>
          <State word={e.word} t={t} />
        </li>
      ))}
    </ul>
  ) : (
    <p className="enggEmpty">{t("No elements are marked yet")}</p>
  );
const kinds = { WBS: "WBS code", LOCATION: "Location", ACTIVITY: "Activity", BOQ: "BOQ item" };
function Details({ d, t, dates }) {
  const released = d.revisions.flatMap((r) =>
    r.releases.map((x) => ({ ...x, revision: r.revision })),
  );
  return (
    <div className="regColumns even">
      <section className="enggCard" data-card="facts">
        <DeskSection title={t("Details")} icon={ListChecks}>
          <dl className="regFacts">
            {[
              ["Discipline", t(disciplines[d.discipline])],
              ["Designer", d.originator],
              ["Sheet size", d.size],
              ["Scale", d.scale],
              ["Package", d.package],
              ["Location", d.location],
            ].map(([name, value]) => (
              <div key={name}>
                <dt>{t(name)}</dt>
                <dd>{value || "—"}</dd>
              </div>
            ))}
          </dl>
        </DeskSection>
        <DeskSection title={t("Used for")} icon={Link2} count={d.links.length}>
          {d.links.length ? (
            <ul className="enggRows">
              {d.links.map((l) => (
                <li key={l.kind + l.code}>
                  <div>
                    <b>{l.name}</b>
                    <small>
                      {t(kinds[l.kind])}
                      {l.code !== l.name && " · " + l.code}
                    </small>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="enggEmpty">{t("Not linked to any work yet")}</p>
          )}
        </DeskSection>
      </section>
      <section className="enggCard" data-card="releases">
        <DeskSection title={t("Releases to site")} icon={Send} count={released.length}>
          {released.length ? (
            <ul className="enggRows">
              {released.map((x) => (
                <li key={x.id}>
                  <div>
                    <b>
                      {rev(x.revision)} · {dates(x.at)}
                    </b>
                    <small>
                      {x.by} ·{" "}
                      {x.scope === "PROJECT"
                        ? t("The whole project")
                        : x.wbsCodes.join(", ")}
                    </small>
                    {x.note && <small>{x.note}</small>}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="enggEmpty">{t("Not released yet")}</p>
          )}
        </DeskSection>
      </section>
    </div>
  );
}
