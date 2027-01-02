// Stage master (ERP-148): the stage schedule of a part as the tender prints it, its versions,
// the change of it through the protocol, and the templates that a contract can take over.
import { useState } from "react";
import { FileClock, ListTree, SquareStack } from "lucide-react";
import { activeLines, changeWords, levelSums, pricedLines, stageMasterPath, stageStates } from "../../../../../shared/billStages";
import { fullDate } from "../../../../../shared/longDate";
import { useServerData } from "../../../../platform/shell/useNavigation";
import { ApprovalProtocol } from "../../../../platform/workdesk/ApprovalProtocol";
import { DeskSection, DeskTabs } from "../../../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../../../platform/workdesk/PageHeader";
import { useSend } from "../../../qa/testParts";
import { Facts } from "../../../site/deskParts";
import { money } from "../../bookParts";
import { FileLink, Wait } from "../../deviationParts";
import { changesOf, drafted, emptyDraft } from "./draft";
import { AddForm, AskForm, CopyForm, LineForm } from "./StageForms";
import { StageTree } from "./StageTree";
import { stageText } from "./words";
import "../../deviations.css";
import "./stages.css";
const tabs = { "": "Stage lines", templates: "Tender templates" };
export default function StageMaster({ actor, go, route, scope, hasPath }) {
  const t = stageText(actor.language),
    project = scope && scope !== "all" ? scope : "all",
    [asked, ask] = useState(/** @type {any} */ ({})),
    [turn, again] = useState(0),
    tab = Object.hasOwn(tabs, route.q ?? "") ? (route.q ?? "") : "",
    { data, error } = useServerData(
      true,
      "bill/stages/master",
      "",
      { projectId: project, ...(asked.partId ? asked : route.id && { changeId: route.id }) },
      JSON.stringify([asked, turn]),
      true,
    ),
    refresh = () => {
      ask(data?.part ? { partId: data.part.id } : {});
      again((n) => n + 1);
    };
  return (
    <div className="sitePage bookPage cbPage varPage stagePage">
      <PageHeader
        title={t("Stage master")}
        parent={t("Client billing")}
        glyph={<ListTree />}
        t={t}
        back={() => go(hasPath("/bill/home") ? "/bill/home" : "/home", "All", "", scope)}
      />
      <DeskTabs label={t("Stage master")}>
        {Object.entries(tabs).map(([q, label]) => (
          <button key={q} type="button" aria-pressed={tab === q} onClick={() => go(stageMasterPath, "All", "", scope, q ? { q } : {})}>
            {t(label)}
          </button>
        ))}
      </DeskTabs>
      {!data ? (
        <Wait error={error} t={t} />
      ) : (
        <div className="siteScroll siteList">
          {data.part ? (
            <>
              <PartPick {...{ data, ask, t }} />
              {tab === "templates" ? (
                <Templates key={data.part.id} {...{ data, actor, refresh, t }} />
              ) : (
                <>
                  <Schedule key={data.part.id + "/" + data.version + "/" + turn} {...{ data, actor, ask, refresh, t }} />
                  {data.changes.length > 0 && <Changes {...{ data, actor, refresh, t }} asked={route.id} />}
                </>
              )}
            </>
          ) : (
            <p className="siteCard siteNote" role="status">
              {t("No part of this contract is paid by its stages.")}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
function PartPick({ data, ask, t }) {
  const parts = data.places.flatMap((p) => p.parts.map((x) => ({ ...x, place: p })));
  if (parts.length < 2) return null;
  return (
    <DeskTabs label={t("Part of the contract")}>
      {parts.map((p) => (
        <button key={p.id} type="button" aria-pressed={p.id === data.part.id} data-part={p.name} onClick={() => ask({ partId: p.id })}>
          {data.places.length > 1 ? p.place.projectId + " · " : ""}
          {p.name}
        </button>
      ))}
    </DeskTabs>
  );
}
const versionName = (v, last, t) => t("Version") + " " + v.no + (v.no === last ? " · " + t("In force now") : "");
function Schedule({ data, actor, ask, refresh, t }) {
  const phone = usePhone(),
    [draft, edit] = useState(null),
    [form, open] = useState(null),
    lines = draft ? drafted(data.lines, draft) : null,
    kept = new Map(data.lines.map((x) => [x.code, x])),
    rows = lines
      ? pricedLines(lines, data.part).map((x) => ({ ...x, kept: kept.get(x.code)?.kept, claimedBp: kept.get(x.code)?.claimedBp, fresh: !kept.has(x.code) }))
      : data.lines,
    sums = lines ? levelSums(lines) : null,
    sum = sums ? sums.get("") : data.partSum,
    gaps = sums ? [...sums.values()].filter((r) => r.gap).length : data.errors.length,
    changes = draft ? changesOf(data.lines, draft) : [],
    version = data.versions.find((v) => v.no === data.version),
    change = (code, more) => edit((d) => ({ ...d, edits: { ...d.edits, [code]: { ...d.edits[code], ...more } } }));
  return (
    <section className="siteCard" data-stage-part={data.part.name} data-version={data.version}>
      <DeskSection title={data.part.name} icon={ListTree} count={activeLines(data.lines.map((x) => ({ ...x, off: x.ownOff }))).filter((x) => x.leaf).length}>
        <p className="siteNote">
          {[data.project, data.contractNo, money(data.part.valuePaise), data.part.template && t("Copied from") + " " + data.part.template].filter(Boolean).join(" · ")}
        </p>
        {!draft && (
          <div className="stageTools">
            <label>
              {t("Version")}
              <select value={data.version} onChange={(e) => ask({ partId: data.part.id, version: e.target.value })}>
                {data.versions.map((v) => (
                  <option key={v.no} value={v.no}>
                    {versionName(v, data.last, t)}
                  </option>
                ))}
              </select>
            </label>
            {data.versions.length > 1 && (
              <label>
                {t("Compare with version")}
                <select
                  value={data.compare?.version ?? ""}
                  onChange={(e) => ask({ partId: data.part.id, version: data.version, ...(e.target.value && { compare: e.target.value }) })}
                >
                  <option value="">{t("No comparison")}</option>
                  {data.versions
                    .filter((v) => v.no !== data.version)
                    .map((v) => (
                      <option key={v.no} value={v.no}>
                        {t("Version")} {v.no}
                      </option>
                    ))}
                </select>
              </label>
            )}
            {data.can.change && !phone && (
              <button type="button" onClick={() => edit(emptyDraft)}>
                {t("Change the schedule")}
              </button>
            )}
          </div>
        )}
        <p className="siteNote" data-version-of>
          {[
            version.reference ? version.reference + " · " + fullDate(version.from.slice(0, 10)) + " · " + version.reason : t("As the contract has it"),
            version.bills.length > 0 && t("Bills made on this version") + ": " + version.bills.join(", "),
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
        {data.can.change && phone && <p className="siteNote">{t("The schedule is changed on a computer or a tablet.")}</p>}
        {data.compare && <Differences list={data.compare.differences} t={t} />}
        {draft && (
          <div className="stageDraft" role="status" data-gaps={gaps}>
            <span data-tone={gaps ? "bad" : "good"}>
              {t(gaps ? "The schedule does not add up yet" : "Every level adds up to 100.00 %")} · {changes.length} {t("lines changed")}
            </span>
            <span className="siteActs">
              <button type="button" onClick={() => edit(null)}>
                {t("Leave without saving")}
              </button>
              <button type="button" className="primary" disabled={!changes.length || gaps > 0} onClick={() => open({ send: true })}>
                {t("Send for approval")}
              </button>
            </span>
          </div>
        )}
        <StageTree
          key={draft ? "draft" : "read"}
          lines={rows}
          {...{ sum, t }}
          part={data.part}
          partClaim={data.partClaim}
          edit={
            draft && {
              change,
              open: (x) => open({ line: x }),
              add: (x) => open({ under: x }),
              drop: (code) => edit((d) => ({ ...d, adds: d.adds.filter((a) => a.code !== code) })),
            }
          }
        />
        {!draft && data.missing.wbs > 0 && (
          <p className="siteNote" data-missing={data.missing.wbs}>
            {data.missing.wbs} {t("stages have no WBS code yet")}
          </p>
        )}
        {!draft && data.missing.evidence > 0 && (
          <p className="siteNote">
            {data.missing.evidence} {t("stages have no evidence rule yet")}
          </p>
        )}
        {data.points.length > 0 && (
          <div className="stagePoints" data-points={data.points.length}>
            <h3>{t("Points open with the client")}</h3>
            <ul>
              {data.points.map((p) => (
                <li key={p.text}>
                  {p.text} <span className="siteState">{t(p.status === "Open" ? "Still to ask" : "Asked, no answer yet")}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </DeskSection>
      {form?.send && <AskForm view={data} {...{ actor, changes, t }} close={() => open(null)} done={refresh} />}
      {form?.line && (
        <LineForm
          x={rows.find((r) => r.code === form.line.code)}
          wbs={data.wbs}
          {...{ t }}
          close={() => open(null)}
          done={(more) => {
            change(form.line.code, more);
            open(null);
          }}
        />
      )}
      {form?.under && (
        <AddForm
          parent={form.under}
          wbs={data.wbs}
          {...{ t }}
          close={() => open(null)}
          done={(add) => {
            edit((d) => ({ ...d, adds: [...d.adds, { code: add.parent + "-NEW" + (d.adds.length + 1), add }] }));
            open(null);
          }}
        />
      )}
    </section>
  );
}
const Differences = ({ list, t }) =>
  list.length ? (
    <ul className="bookDays stageDiffs" data-differences={list.length}>
      {list.map((d, i) => (
        <li key={i} data-diff={d.code}>
          <span>
            <b>
              {d.sno} · {d.name}
            </b>
            <small>
              {t(changeWords[d.what])}: {d.from ?? "—"} → {d.to ?? "—"}
            </small>
          </span>
        </li>
      ))}
    </ul>
  ) : (
    <p className="siteNote" role="status">
      {t("Nothing differs between these versions")}
    </p>
  );
/** @param {any} props */
const Changes = ({ data, asked, ...more }) => (
  <>
    {data.changes.map((c) => (
      <Change key={c.id} c={c} asked={asked === c.id} docType={data.docType} {...more} />
    ))}
  </>
);
/** @param {any} props */
function Change({ c, actor, docType, asked, refresh, t }) {
  const { busy, run, error } = useSend(t),
    open = ["SUBMITTED", "RETURNED"].includes(c.state);
  return (
    <section className="siteCard" data-change={c.reference} data-state={c.state}>
      <DeskSection title={c.reference} icon={FileClock} summary={t(stageStates[c.state])} initial={open || asked}>
        <Facts
          rows={[
            [t("Copied from"), c.template && c.template + " · " + c.lines],
            [t("Reason"), c.reason],
            [t("Asked by"), [c.by, fullDate(c.at.slice(0, 10))].filter(Boolean).join(" · ")],
            [t("Sent back"), c.sentBack],
            [t("In force from"), c.inForceFrom && fullDate(c.inForceFrom.slice(0, 10))],
            [t("Letter of the client"), c.file && <FileLink file={c.file} t={t} />],
          ]}
        />
        {c.differences.length > 0 && <Differences list={c.differences} t={t} />}
        {(open || asked) && <ApprovalProtocol docType={docType} docId={c.id} language={actor.language} onChange={refresh} summary={c.reference} />}
        {error}
        {c.state === "RETURNED" && c.mine && (
          <div className="siteActs">
            <button type="button" disabled={busy} onClick={() => run((send) => send(`bill/stages/master/changes/${c.id}/withdraw`, {}), refresh)}>
              {t("Drop this change")}
            </button>
          </div>
        )}
      </DeskSection>
    </section>
  );
}
function Templates({ data, actor, refresh, t }) {
  const [key, look] = useState(""),
    { data: list, error } = useServerData(true, "bill/stages/templates", "", {}, "all", true);
  if (!list) return <Wait error={error} t={t} />;
  return list.map((x) => (
    <section key={x.key} className="siteCard" data-template={x.key}>
      <DeskSection title={x.key} icon={SquareStack} count={x.count}>
        <p className="siteNote">
          <b>{x.label}</b>
          <br />
          {x.source}
        </p>
        {x.notes.map((n) => (
          <p key={n} className="siteNote">
            {n}
          </p>
        ))}
        {x.points.map((p) => (
          <p key={p} className="siteWarn">
            {p}
          </p>
        ))}
        {key === x.key ? (
          <Preview {...{ data, actor, refresh, t }} template={x.key} />
        ) : (
          <div className="siteActs">
            <button type="button" onClick={() => look(x.key)}>
              {t("Preview")}
            </button>
          </div>
        )}
      </DeskSection>
    </section>
  ));
}
function Preview({ data, template, actor, refresh, t }) {
  const phone = usePhone(),
    [copy, open] = useState(false),
    { data: list, error } = useServerData(true, "bill/stages/templates", "", { key: template, partId: data.part.id }, template + data.part.id, true);
  if (!list) return <Wait error={error} t={t} />;
  const [x] = list;
  return (
    <div data-preview={template}>
      <p className="siteNote">
        {t("The preview has the value of this part")}: {data.part.name} · {money(data.part.valuePaise)}
      </p>
      <StageTree lines={x.lines} sum={levelSums(x.lines).get("")} part={data.part} partClaim={data.partClaim} t={t} />
      {data.can.load && !phone ? (
        <div className="siteActs">
          <button type="button" className="primary" onClick={() => open(true)}>
            {t("Copy into this contract")}
          </button>
        </div>
      ) : (
        <p className="siteNote">{t(data.can.load ? "The schedule is changed on a computer or a tablet." : "This part keeps its schedule: work or bills exist on it.")}</p>
      )}
      {copy && <CopyForm view={data} template={x} {...{ actor, t }} close={() => open(false)} done={refresh} />}
    </div>
  );
}
