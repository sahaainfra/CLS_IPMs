import { useState } from "react";
import { DraftingCompass, Plus } from "lucide-react";
import { submittalsPath as path } from "../../../shared/engg";
import { day } from "../../../shared/words/format";
import { DeskTabs } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { WorkRow } from "../../platform/workdesk/WorkList";
import { useServerData } from "../../platform/shell/useNavigation";
import { NewSubmittal } from "./SubmittalForms";
import { Submittal } from "./Submittal";
import { DayWord, dayLine, nameOf, stageNames } from "./submittalParts";
import { enggText } from "./words";
import "./engg.css";
import "./submittals.css";
// Design submittals of EPC work: how many stand at each stage, who has them and
// for how long. One of them opens on its own page.
const root = "engg/design-submittals",
  chips = {
    All: {},
    "With client": { with: "CLIENT" },
    "With proof consultant": { with: "PROOF" },
    "With designer": { with: "DESIGNER" },
    Late: { late: true },
  };
export default function DesignSubmittals(props) {
  const { actor, go, scope, route, hasPath } = props,
    t = enggText(actor.language),
    common = {
      t,
      actor,
      go,
      hasPath,
      dates: (x) => (x ? day(x, actor.language) : "—"),
    };
  return route.id ? (
    <Submittal
      key={route.id}
      {...common}
      id={route.id}
      back={() => go(path, "All", "", scope)}
    />
  ) : (
    <List key={scope} {...common} scope={scope} />
  );
}
function List({ t, actor, dates, go, hasPath, scope }) {
  const phone = usePhone(),
    narrow = usePhone(1079),
    [chip, pick] = useState("All"),
    [stage, only] = useState(""),
    [offset, move] = useState(0),
    [making, make] = useState(false),
    project = scope || "all",
    line = useServerData(true, root + "/pipeline", project),
    list = useServerData(
      true,
      root,
      project,
      { ...chips[chip], ...(stage && { stage }), offset },
      "",
      true,
    ),
    { data: d } = list,
    pipeline = line.data,
    error = line.error ?? list.error,
    // A new one belongs to one project.
    target = d?.projects.length === 1 ? d.projects[0].code : null,
    counts = pipeline && {
      All: pipeline.stages.reduce((n, x) => n + x.count, 0),
      "With client": pipeline.holders.CLIENT,
      "With proof consultant": pipeline.holders.PROOF,
      "With designer": pipeline.holders.DESIGNER,
      Late: pipeline.late,
    },
    open = (id, where) => go(path, "All", id, where),
    add = d?.canCreate && target && (
      <button type="button" className="deskAction" onClick={() => make(true)}>
        <Plus size={16} aria-hidden="true" />
        {t("New submittal")}
      </button>
    );
  return (
    <div className="enggPage dspPage">
      <PageHeader
        title={t("Design submittals")}
        parent={t("Drawings")}
        glyph={<DraftingCompass />}
        t={t}
        back={() =>
          go(hasPath("/engg/home") ? "/engg/home" : "/home", "All", "", scope)
        }
        primary={phone ? null : add || null}
      />
      {!d || !pipeline ? (
        <p role={error ? "alert" : "status"}>
          {t(error?.message || "Loading")}
        </p>
      ) : (
        <>
          <Pipeline
            {...{ pipeline, stage, phone, t }}
            choose={(x) => {
              only(x === stage ? "" : x);
              pick("All");
              move(0);
            }}
          />
          <DeskTabs label={t("Design submittals")}>
            {Object.keys(chips).map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={k === chip && !stage}
                onClick={() => {
                  pick(k);
                  only("");
                  move(0);
                }}
              >
                {t(k)} {counts[k]}
              </button>
            ))}
          </DeskTabs>
          <section className="enggCard dspList">
            {!d.rows.length ? (
              <p role="status" className="dspEmpty">
                {t("No design submittals here")}
              </p>
            ) : narrow ? (
              d.rows.map((x) => (
                <WorkRow
                  key={x.id}
                  row={rowOf(x, t, dates)}
                  onClick={() => open(x.id, x.projectId)}
                />
              ))
            ) : (
              <Table {...{ rows: d.rows, t, dates, open }} />
            )}
          </section>
          {(offset > 0 || d.total > d.offset + d.limit) && (
            <div className="enggActs">
              <button
                type="button"
                disabled={!offset}
                onClick={() => move(Math.max(0, offset - d.limit))}
              >
                {t("Previous")}
              </button>
              <button
                type="button"
                disabled={d.offset + d.limit >= d.total}
                onClick={() => move(d.offset + d.limit)}
              >
                {t("Next")}
              </button>
            </div>
          )}
        </>
      )}
      {phone && add && <PhoneActionBar t={t}>{add}</PhoneActionBar>}
      {making && (
        <NewSubmittal
          {...{ t, actor, project: target }}
          close={() => make(false)}
          done={(x) => {
            make(false);
            open(x.id, x.projectId);
          }}
        />
      )}
    </div>
  );
}
// The way from the designer to the approval for construction, with the number at
// each stage. A phone leaves out the stages where nothing stands.
function Pipeline({ pipeline, stage, choose, phone, t }) {
  const took = pipeline.averages.filter((x) => x.days !== null);
  return (
    <section className="dspPipe">
      <div className="stats" role="group" aria-label={t("Stages")}>
        {pipeline.stages
          .filter((x) => !phone || x.count || x.stage === stage)
          .map((x) => (
            <button
              key={x.stage}
              type="button"
              data-stage={x.stage}
              aria-pressed={x.stage === stage}
              onClick={() => choose(x.stage)}
            >
              <span>
                {phone && x.stage === "FROM_DESIGNER"
                  ? t("Designer")
                  : t.short(stageNames[x.stage])}
              </span>
              <strong>{x.count}</strong>
            </button>
          ))}
      </div>
      {took.length > 0 && (
        <p className="enggNote">
          {t("Average days")}:{" "}
          {took.map((x) => t(stageNames[x.stage]) + " " + x.days).join(" · ")}
        </p>
      )}
    </section>
  );
}
// A row of a phone or a tablet, two lines.
const rowOf = (x, t, dates) => ({
  title: nameOf(x),
  meta: [x.reference, holder(x, t), x.days === null ? null : dayLine(x, t)]
    .filter(Boolean)
    .join(" · "),
  label: t.short(stageNames[x.stage]),
  status:
    x.stage === "IFC" ? "Done" : x.word === "Late" ? "Late" : "Progress",
  offset: null,
  date: [
    x.word && t(x.word),
    x.heldBy && t("Held by " + x.heldBy),
    !x.since && x.dueOn && t("Planned for") + " " + dates(x.dueOn),
  ]
    .filter(Boolean)
    .join(" · "),
});
const holder = (x, t) =>
  x.stage === "IFC"
    ? x.releasedBy
      ? t("Released by") + " " + x.releasedBy
      : t("Waiting for release")
    : (x.with ?? t("Our team"));
const Stage = ({ x, t }) => (
  <span
    className="enggState"
    data-tone={x.stage === "IFC" ? "good" : undefined}
  >
    {t.short(stageNames[x.stage])}
  </span>
);
function Table({ rows, t, dates, open }) {
  return (
    <table className="dspTable">
      <thead>
        <tr>
          <th>{t("Number")}</th>
          <th>{t("Drawing")}</th>
          <th>{t("Stage")}</th>
          <th>{t("With")}</th>
          <th>{t("Since")}</th>
          <th data-code>{t("Days")}</th>
          <th>{t("Status")}</th>
          <th className="num">{t("Cycle")}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((x) => (
          <tr key={x.id} onClick={() => open(x.id, x.projectId)}>
            <td>
              <button
                type="button"
                className="dspOpen"
                onClick={(e) => {
                  e.stopPropagation();
                  open(x.id, x.projectId);
                }}
              >
                {x.reference}
              </button>
            </td>
            <td>
              {nameOf(x)}
              <small>{x.title}</small>
            </td>
            <td>
              <Stage x={x} t={t} />
            </td>
            <td>{holder(x, t)}</td>
            <td>{x.since ? dates(x.since) : "—"}</td>
            <td>{dayLine(x, t)}</td>
            <td>
              <DayWord x={x} t={t} dates={dates} />
            </td>
            <td className="num">{x.cycle}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
