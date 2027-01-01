// Tests: the tracker of every test, the cubes of each grade, the lots of material
// and the laboratory. A test or a lot opens beside its list; on a phone it is a page.
import { useEffect, useState } from "react";
import { Boxes, FlaskConical, Grid2x2, ListChecks } from "lucide-react";
import {
  lotStates,
  testGroups,
  testKinds,
  testStages,
  testTabs,
  testsPath,
} from "../../../shared/qaTests";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { DeskSection, DeskTabs } from "../../platform/workdesk/DeskParts";
import { PageHeader, Toolbar, usePhone } from "../../platform/workdesk/PageHeader";
import { quantity, shortDay } from "../site/deskParts";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { ScanCube } from "./cubeScan";
import { LotDetail, LotWord } from "./LotDetail";
import { TestDetail } from "./TestDetail";
import { Laboratory } from "./Laboratory";
import { TestPlans } from "./TestPlans";
import { percent, planWord, StageMark, strength, testName } from "./testParts";
import { materialWord } from "./TestPlans";
import { qaText } from "./words";
const counters = [
  ["TODAY", "today", "Due today"],
  ["OVERDUE", "overdue", "Overdue"],
  ["MISSED", "missed", "Missed this month"],
  ["WAITING", "waiting", "Waiting for approval"],
];
const Wait = ({ error, t }) =>
  error ? <ApiState error={error} t={t} /> : <p role="status">{t("Loading")}</p>;
const setWords = (x, t) =>
  x.ageDays
    ? x.setsPlanned && x.sets < x.setsPlanned
      ? `${x.sets}/${x.setsPlanned} ${t("sets")}`
      : `${x.sets} ${t("sets")}`
    : x.sets > 1
      ? `${x.sets} ${t("sets")}`
      : null;
export function TestLine({ x, open, current, t }) {
  return (
    <li>
      <button
        type="button"
        className="workRow sitePick deskRow"
        data-row={x.doc ?? x.place}
        aria-current={current ? "true" : undefined}
        onClick={() => open(x.id)}
      >
        <span>
          <small>
            {[x.projectId, x.doc, x.dueOn && t("Test due") + " " + shortDay(x.dueOn), setWords(x, t)]
              .filter(Boolean)
              .join(" · ")}
          </small>
          <b>
            {testName(x, t)} · {x.place}
          </b>
          <small>
            {[
              x.lateDays > 0 && `${t("Late by")} ${x.lateDays} ${t("days")}`,
              x.meanMilli !== null && strength(x.meanMilli) + " MPa",
              x.passed === false && t("Failed"),
              x.noFile && t("Report not uploaded"),
              x.with.length > 0 && t("With") + " " + x.with.join(", "),
              x.labReference,
            ]
              .filter(Boolean)
              .join(" · ")}
          </small>
        </span>
        <StageMark x={x} t={t} />
      </button>
    </li>
  );
}
const Pages = ({ data, move, t }) =>
  data.offset > 0 || data.total > data.offset + data.limit ? (
    <div className="siteActs">
      <button type="button" disabled={!data.offset} onClick={() => move(Math.max(0, data.offset - data.limit))}>
        {t("Previous")}
      </button>
      <button type="button" disabled={data.offset + data.limit >= data.total} onClick={() => move(data.offset + data.limit)}>
        {t("Next")}
      </button>
    </div>
  ) : null;
const Rows = ({ rows, id, phone, open, t }) =>
  Object.entries(testGroups).map(([group, label]) => {
    const own = rows.filter((x) => x.group === group);
    return (
      own.length > 0 && (
        <section key={group} className="siteCard" data-group={group}>
          <DeskSection title={t(label)} icon={ListChecks} count={own.length}>
            <ul className="siteRows">
              {own.map((x) => (
                <TestLine key={x.id} x={x} open={open} current={!phone && x.id === id} t={t} />
              ))}
            </ul>
          </DeskSection>
        </section>
      )
    );
  });
function Tracker({ project, version, id, phone, open, found, detail, t }) {
  const [filter, set] = useState({ kind: "", state: "", due: "", material: "", q: "", offset: 0 }),
    change = (more) => set({ ...filter, offset: 0, ...more }),
    { data, error } = useServerData(true, "qa/test-tracker", "", { projectId: project, ...filter }, String(version), true);
  if (!data) return <Wait error={error} t={t} />;
  const pick = (name, label, list) => (
    <select aria-label={t(label)} value={filter[name]} onChange={(e) => change({ [name]: e.target.value })}>
      <option value="">{t(label)}</option>
      {list.map(([k, v]) => (
        <option key={k} value={k}>
          {v}
        </option>
      ))}
    </select>
  );
  return (
    <>
      <div className="stats qaCounts" role="group" aria-label={t("Tests")}>
        {counters.map(([due, key, label]) => (
          <button
            key={key}
            type="button"
            data-count={key}
            data-tone={data.counts[key] && ["overdue", "missed"].includes(key) ? "bad" : undefined}
            aria-pressed={filter.due === due}
            onClick={() => change({ due: filter.due === due ? "" : due })}
          >
            <span>{t(label)}</span>
            <strong>{data.counts[key]}</strong>
          </button>
        ))}
      </div>
      {data.canScan &&
        (phone ? (
          <PhoneActionBar t={t}>
            <ScanCube found={found} t={t} />
          </PhoneActionBar>
        ) : (
          <div className="siteButtons">
            <ScanCube found={found} t={t} />
          </div>
        ))}
      <Toolbar
        t={t}
        active={!!(filter.kind || filter.state || filter.material)}
        search={
          <input
            type="search"
            placeholder={t("Search tests")}
            aria-label={t("Search tests")}
            value={filter.q}
            onChange={(e) => change({ q: e.target.value })}
          />
        }
        filters={
          <>
            {pick("material", "Every material", data.materials.map((m) => [m, materialWord(m, t)]))}
            {pick("state", "Every stage", [...Object.entries(testStages), ["MISSED", "Missed"]].map(([k, v]) => [k, t(v)]))}
          </>
        }
        tabs={
          <DeskTabs label={t("Kind")}>
            {[["", "All"], ...Object.entries(testKinds)].map(([k, label]) => (
              <button key={k} type="button" aria-pressed={filter.kind === k} onClick={() => change({ kind: k })}>
                {t(label)}
              </button>
            ))}
          </DeskTabs>
        }
      />
      <div className={"siteSplit" + (detail ? "" : " siteLone")}>
        <div className="siteList">
          {data.rows.length ? (
            <Rows rows={data.rows} {...{ id, phone, open, t }} />
          ) : (
            <section className="siteCard">
              <p className="siteNote" role="status">
                {t("No tests here")}
              </p>
            </section>
          )}
          <Pages data={data} move={(offset) => set({ ...filter, offset })} t={t} />
          <Compliance {...{ project, version, t }} />
        </div>
        {detail}
      </div>
    </>
  );
}
function Compliance({ project, version, t }) {
  const { data } = useServerData(true, "qa/test-compliance", "", { projectId: project }, String(version), true);
  if (!data?.rows.length) return null;
  return (
    <section className="siteCard siteTable" data-compliance>
      <DeskSection title={t("Done against required this month")} icon={ListChecks} count={data.rows.length} initial={false}>
        <table>
          <thead>
            <tr>
              <th>{t("Test")}</th>
              <th className="num">{t("Required")}</th>
              <th className="num">{t("Approved")}</th>
              <th className="num">{t("Missed")}</th>
              <th className="num">{t("Failed")}</th>
              <th className="num">{t("Done")}</th>
            </tr>
          </thead>
          <tbody>
            {data.rows.map((r) => (
              <tr key={r.projectId + r.material + (r.test ?? r.ageDays)}>
                <th scope="row">
                  {r.ageDays ? `${t("Cubes")} ${r.ageDays} ${t("days")}` : materialWord(r.material, t) + ", " + planWord(r.test, t)}
                  <small>{r.projectId}</small>
                </th>
                {[
                  ["Required", r.asked],
                  ["Approved", r.done],
                  ["Missed", r.missed],
                  ["Failed", r.failed],
                  ["Done", percent(r.doneBp)],
                ].map(([k, v]) => (
                  <td key={k} className="num" data-name={t(k)}>
                    {v}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </DeskSection>
    </section>
  );
}
// The 28-day sets of a grade as bars against fck and fck with its margin.
function Grade({ g, open, t }) {
  const top = Math.max(g.fckMilli + g.marginMilli, ...g.results.map((r) => r.meanMilli), 1),
    bar = (key, label, value, tone, press) => {
      const parts = (
        <>
          <span>{label}</span>
          <span
            className="qaTrack"
            aria-hidden="true"
            data-tone={tone}
            style={{ backgroundSize: (value * 100) / top + "% 100%" }}
          />
          <b className="num">{strength(value)}</b>
        </>
      );
      return (
        <li key={key}>
          {press ? (
            <button type="button" className="workRow sitePick" onClick={press}>
              {parts}
            </button>
          ) : (
            <div>{parts}</div>
          )}
        </li>
      );
    };
  return (
    <section className="siteCard" data-grade={g.projectId + "-" + g.grade}>
      <DeskSection
        title={g.grade + " · " + g.projectId}
        icon={Grid2x2}
        summary={t(g.word)}
        initial={g.results.length > 0}
      >
        <p className="siteNote">
          {[
            t("28-day results, MPa"),
            t("one set at least") + " " + strength(g.limitMilli),
            `${t("average of")} ${g.group} ${t("sets at least")} ${strength(g.fckMilli + g.marginMilli)}`,
            !g.confirmed && t("to confirm with the Quality Manager"),
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
        <ul className="qaBars">
          {g.results.slice(-12).map((r) =>
            bar(
              r.id,
              r.place + " · " + r.reference + (r.ncrNo ? " · " + r.ncrNo : r.approved ? "" : " · " + t("not approved yet")),
              r.meanMilli,
              r.meanMilli < g.limitMilli ? "bad" : "good",
              () => open(r.id),
            ),
          )}
          {bar("fck", "fck", g.fckMilli)}
          {bar("margin", t("fck with margin"), g.fckMilli + g.marginMilli)}
        </ul>
        <p className="siteNote">
          {[
            g.groups.length
              ? `${t("Averages of")} ${g.group}: ${g.groups.map((v) => strength(v)).join(", ")}`
              : `${t("Fewer than")} ${g.group} ${t("sets for an average")}`,
            g.early !== null && `${t("7-day average, only shows the way")}: ${strength(g.early)} MPa`,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </DeskSection>
    </section>
  );
}
function Cubes({ project, version, id, phone, open, detail, t }) {
  const { data, error } = useServerData(true, "qa/concrete-acceptance", "", { projectId: project }, String(version), true);
  if (!data) return <Wait error={error} t={t} />;
  return (
    <div className={"siteSplit" + (detail ? "" : " siteLone")}>
      <div className="siteList">
        {data.grades.map((g) => (
          <Grade key={g.projectId + g.grade} g={g} open={open} t={t} />
        ))}
        {!data.grades.length && (
          <section className="siteCard">
            <p className="siteNote" role="status">
              {t("No cube results yet")}
            </p>
          </section>
        )}
        <Rows rows={data.due.rows} {...{ id, phone, open, t }} />
      </div>
      {detail}
    </div>
  );
}
function Lots({ actor, project, version, id, phone, open, detail, refresh, t }) {
  const [filter, set] = useState({ state: "", q: "", offset: 0 }),
    change = (more) => set({ ...filter, offset: 0, ...more }),
    { data, error } = useServerData(true, "qa/lots", "", { projectId: project, ...filter }, String(version), true);
  if (!data) return <Wait error={error} t={t} />;
  return (
    <>
      <Toolbar
        t={t}
        active={!!filter.state}
        search={
          <input
            type="search"
            placeholder={t("Search lots")}
            aria-label={t("Search lots")}
            value={filter.q}
            onChange={(e) => change({ q: e.target.value })}
          />
        }
        tabs={
          <DeskTabs label={t("Status")}>
            {[["", "All"], ...Object.entries(lotStates)].map(([k, label]) => (
              <button key={k} type="button" aria-pressed={filter.state === k} onClick={() => change({ state: k })}>
                {t(label)}
              </button>
            ))}
          </DeskTabs>
        }
      />
      <div className={"siteSplit" + (detail ? "" : " siteLone")}>
        <div className="siteList">
          <section className="siteCard">
            <DeskSection title={t("Material lots")} icon={Boxes} count={data.total}>
              {data.rows.length ? (
                <ul className="siteRows">
                  {data.rows.map((l) => (
                    <li key={l.id}>
                      <button
                        type="button"
                        className="workRow sitePick deskRow"
                        data-row={l.reference}
                        aria-current={!phone && id === "lot_" + l.id ? "true" : undefined}
                        onClick={() => open("lot_" + l.id)}
                      >
                        <span>
                          <small>
                            {l.projectId} · {l.reference} · {shortDay(l.receivedOn)}
                          </small>
                          <b>{l.item}</b>
                          <small>
                            {[
                              quantity(l.quantityMilli, l.unit),
                              l.supplier,
                              `${t("Tests")} ${l.testsDone}/${l.testsAsked}`,
                              l.certificate && t("Certificate"),
                              l.failed && t("Failed"),
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </small>
                        </span>
                        <LotWord state={l.state} t={t} />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="siteNote" role="status">
                  {t("No lots here. A receipt in Stores makes a lot when its material has a test plan in force.")}
                </p>
              )}
            </DeskSection>
          </section>
          <Pages data={data} move={(offset) => set({ ...filter, offset })} t={t} />
          <TestPlans {...{ actor, version, refresh, t }} projects={data.projects} project={project} />
        </div>
        {detail}
      </div>
    </>
  );
}
export default function QaTests({ actor, go, route, scope, hasPath }) {
  const t = qaText(actor.language),
    phone = usePhone(699),
    [version, bump] = useState(0),
    project = scope || "all",
    [, kind, id] = /^(cube|material|lot)_([\w-]+)$/.exec(route.id ?? "") ?? [],
    tab = Object.hasOwn(testTabs, route.tab ?? "") ? route.tab : kind === "lot" ? "lots" : "tracker",
    refresh = () => bump((n) => n + 1),
    move = (next, item = "") => go(testsPath, "All", item, scope, { tab: next }),
    open = (item) => move(tab, item),
    // The cube that was just scanned: its result opens at once.
    [scan, keep] = useState(null),
    found = (x) => {
      keep(x);
      go(testsPath, "All", x.test, x.projectId, { tab: "tracker" });
    },
    page = useServerData(
      !!id,
      kind === "lot" ? "qa/lots/" + id : `qa/tests/${kind}/${id}`,
      "",
      undefined,
      String(version),
      true,
    );
  // A test opens at its top, however far the list was scrolled.
  useEffect(() => {
    if (phone) scrollTo(0, 0);
  }, [route.id, phone]);
  const props = { actor, phone, refresh, hasPath, t, d: page.data },
    detail =
      id &&
      (!page.data ? (
        <Wait error={page.error} t={t} />
      ) : kind === "lot" ? (
        <LotDetail key={id} {...props} openTest={(x) => open(x)} />
      ) : (
        <TestDetail key={id} {...props} scan={scan?.testId === id ? scan : null} openLot={(x) => move("lots", "lot_" + x)} />
      )),
    lone = phone && id,
    list = { actor, project, version, id: route.id, phone, open, found, refresh, t, detail: !phone && detail };
  return (
    <div className="sitePage qaTests">
      <PageHeader
        title={t("Tests")}
        parent={t("Quality")}
        glyph={<FlaskConical />}
        t={t}
        back={() => (lone ? move(tab) : go("/home", "All", "", scope))}
      />
      {lone ? (
        detail
      ) : (
        <>
          <DeskTabs label={t("Tests")}>
            {Object.entries(testTabs).map(([k, label]) => (
              <button key={k} type="button" data-tab={k} aria-pressed={tab === k} onClick={() => move(k)}>
                {t(label)}
              </button>
            ))}
          </DeskTabs>
          {tab === "tracker" && <Tracker {...list} />}
          {tab === "cubes" && <Cubes {...list} />}
          {tab === "lots" && <Lots {...list} />}
          {tab === "laboratory" && <Laboratory {...list} />}
        </>
      )}
    </div>
  );
}
