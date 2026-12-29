import { useState } from "react";
import { Plus, Send } from "lucide-react";
import {
  copyPath,
  directions,
  purposes,
  transmittalPath,
  transmittalsPath as path,
} from "../../../shared/enggMovement";
import { ApiState } from "../../platform/workdesk/ApiState";
import { PageHeader, Toolbar, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { WorkRow } from "../../platform/workdesk/WorkList";
import { useServerData } from "../../platform/shell/useNavigation";
import { rev, State, useWords } from "./drawingParts";
import { LetterForm } from "./TransmittalForms";
import {
  drawingNames,
  LetterState,
  letterWord,
  MoveTable,
  start,
  Tiles,
  Views,
} from "./movementParts";
import { Transmittal } from "./Transmittal";
import { Pages } from "./Register";
import "./engg.css";
import "./register.css";
import "./submittals.css";
import "./movement.css";
// Transmittals and controlled copies: what went out, what waits for an answer,
// and who has not said that a copy arrived. One letter opens on its own page.
export default function Transmittals(props) {
  const { actor, go, scope, route } = props,
    { t, dates } = useWords(actor);
  return route.id ? (
    <Transmittal
      key={route.id}
      {...{ actor, go, scope, t, dates }}
      id={route.id}
      first={route.tab}
      back={() => go(path, "All", "", scope)}
    />
  ) : (
    <List key={scope} {...{ actor, go, scope, t, dates }} />
  );
}
const copyViews = ["OPEN", "LATE", "COPIES"];
function List({ actor, go, scope, t, dates }) {
  const phone = usePhone(),
    narrow = usePhone(1079),
    [view, pick] = useState(""),
    [q, ask] = useState({ q: "", purpose: "" }),
    [page, turn] = useState(1),
    [writing, write] = useState(false),
    // The tiles count both lists, so both are read. Only one is shown.
    ofCopies = copyViews.includes(view),
    common = { projectId: scope || "all", ...(q.q && { q: q.q }) },
    letters = useServerData(
      true,
      "engg/transmittals",
      "",
      {
        ...common,
        ...(q.purpose && { purpose: q.purpose }),
        ...(!ofCopies && view && { view }),
        page: String(ofCopies ? 1 : page),
      },
      "",
      true,
    ),
    copies = useServerData(
      true,
      "engg/copies",
      "",
      {
        ...common,
        ...(ofCopies && view !== "COPIES" && { view }),
        page: String(ofCopies ? page : 1),
      },
      "",
      true,
    ),
    d = letters.data,
    c = copies.data,
    error = letters.error ?? copies.error;
  const choose = (next) => {
      turn(1);
      pick(next);
    },
    change = (more) => {
      turn(1);
      ask((x) => ({ ...x, ...more }));
    },
    open = (x) => go(transmittalPath, "All", x.id, x.projectId),
    openCopy = (x) => go(copyPath, "All", x.id, x.projectId),
    add = d?.canCreate.length > 0 && (
      <button
        type="button"
        className={phone ? "primary" : "deskAction"}
        onClick={() => write(true)}
      >
        <Plus size={16} aria-hidden="true" />
        {t("New transmittal")}
      </button>
    ),
    shown = ofCopies ? c : d;
  return (
    <div className="enggPage dspPage regPage movePage">
      <PageHeader
        title={t("Transmittals and copies")}
        parent={t("Drawings")}
        glyph={<Send />}
        t={t}
        back={() => go("/home", "All", "", scope)}
        primary={phone ? null : add || null}
      />
      {!d || !c ? (
        error ? (
          <ApiState error={error} t={t} />
        ) : (
          <p role="status">{t("Loading")}</p>
        )
      ) : (
        <>
          <Tiles
            label={t("Waiting")}
            t={t}
            at={view}
            choose={choose}
            tiles={[
              ["WAITING", "Waiting", d.counts.WAITING],
              ["OVERDUE", "Overdue", d.counts.OVERDUE],
              ["OPEN", "Open copies", c.counts.OPEN],
              ["LATE", "Late copies", c.counts.LATE],
            ]}
          />
          <Toolbar
            t={t}
            filterSheet={phone}
            active={!!q.purpose}
            search={
              <input
                type="search"
                value={q.q}
                aria-label={t("Search number, drawing or name")}
                placeholder={t("Search number, drawing or name")}
                onChange={(e) => change({ q: e.target.value })}
              />
            }
            filters={
              <select
                aria-label={t("Purpose")}
                disabled={ofCopies}
                value={q.purpose}
                onChange={(e) => change({ purpose: e.target.value })}
              >
                <option value="">{t("All purposes")}</option>
                {Object.entries(purposes).map(([k, word]) => (
                  <option key={k} value={k}>
                    {t(word)}
                  </option>
                ))}
              </select>
            }
          />
          <Views
            label={t("Transmittals and copies")}
            t={t}
            at={view}
            choose={choose}
            views={[
              ["", "All", d.counts.ALL],
              ["OUT", directions.OUT, d.counts.OUT],
              ["IN", directions.IN, d.counts.IN],
              ...(d.drafts ? [["DRAFT", "Drafts", d.counts.DRAFT]] : []),
              ["COPIES", "Copies", c.counts.ALL],
            ]}
          />
          <section
            className="enggCard dspList"
            aria-label={t(ofCopies ? "Controlled copies" : "Transmittals")}
          >
            {!shown.rows.length ? (
              <p role="status" className="dspEmpty">
                {t(ofCopies ? "No copies here" : "No transmittals here")}
              </p>
            ) : narrow ? (
              shown.rows.map((x) => (
                <WorkRow
                  key={x.id}
                  row={ofCopies ? copyRow(x, t, dates) : letterRow(x, t, dates)}
                  onClick={() => (ofCopies ? openCopy(x) : open(x))}
                />
              ))
            ) : ofCopies ? (
              <MoveTable
                rows={shown.rows}
                open={openCopy}
                columns={[
                  ["n", t("Drawing"), (x) => x.number + " " + rev(x.revision)],
                  ["t", t("Title"), (x) => x.title],
                  ["h", t("Held by"), (x) => <>{x.holder}{x.place && <small>{x.place}</small>}</>],
                  ["l", t("Transmittal"), (x) => x.letter?.reference ?? "—"],
                  ["s", t("Date sent"), (x) => dates(x.sentAt)],
                  ["a", t("Acknowledged"), (x) => (x.at ? dates(x.at) : "—")],
                  ["w", t("Status"), (x) => <State word={x.word} t={t} />],
                ]}
              />
            ) : (
              <MoveTable
                name="lettersTable"
                rows={shown.rows}
                open={open}
                columns={[
                  ["n", t("Number"), (x) => x.reference],
                  ["s", t("Subject"), (x) => <>{x.subject}<small>{drawingNames(x.drawings)}</small></>],
                  ["p", t("Purpose"), (x) => <>{t(purposes[x.purpose])}<small>{t(directions[x.direction])}</small></>],
                  ["w", t("To or from"), (x) => x.party],
                  ["d", t("Date sent"), (x) => (x.sentOn ? dates(x.sentOn) : "—")],
                  ["e", t("Answer due"), (x) => (x.dueOn ? dates(x.dueOn) : "—")],
                  ["a", t("Answer"), (x) => <span className="dspWord"><LetterState x={x} t={t} />{x.note && <small className="moveNote">{start(x.note)}</small>}</span>],
                ]}
              />
            )}
          </section>
          <Pages page={shown.page} turn={turn} t={t} />
        </>
      )}
      {phone && add && <PhoneActionBar t={t}>{add}</PhoneActionBar>}
      {writing && (
        <LetterForm
          {...{ actor, t, dates }}
          projects={d.projects.filter((p) => d.canCreate.includes(p.code))}
          project={scope}
          close={() => write(false)}
          done={(x) => {
            write(false);
            open(x);
          }}
        />
      )}
    </div>
  );
}
// A row of a phone or a tablet, two lines.
const statusOf = (x) =>
  x.overdue
    ? "Late"
    : ({ A: "Done", B: "Done", C: "Late", D: "Late", WAITING: "Progress" }[x.stands] ??
      "Waiting");
const letterRow = (x, t, dates) => ({
  title: x.reference + " · " + x.subject,
  meta: [
    x.party,
    // The subject often names the drawing already.
    x.drawings.some((d) => !x.subject.includes(d.number)) && drawingNames(x.drawings),
  ]
    .filter(Boolean)
    .join(" · "),
  label: letterWord(x, t, true),
  status: statusOf(x),
  offset: null,
  date:
    x.stands === "WAITING" && x.dueOn
      ? t("due {date}", { date: dates(x.dueOn) })
      : x.sentOn && dates(x.sentOn),
});
const copyRow = (x, t, dates) => ({
  title: x.number + " " + rev(x.revision) + " · " + x.title,
  meta: [x.holder, x.place].filter(Boolean).join(" · "),
  label: t(x.word),
  status: { Late: "Late", Acknowledged: "Done" }[x.word] ?? "Progress",
  offset: null,
  date: x.at ? dates(x.at) : t("Sent {date}", { date: dates(x.sentAt) }),
});
