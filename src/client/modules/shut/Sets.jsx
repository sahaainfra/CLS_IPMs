import { useState } from "react";
import {
  ArrowUpRight,
  Grid3x3,
  History,
  Info,
  Layers,
  Pencil,
  Plus,
  X,
} from "lucide-react";
import {
  count,
  homePath,
  moveKinds,
  moveStates,
  movesPath,
  registerPath,
  setsPath,
} from "../../../shared/shuttering";
import { fullDate } from "../../../shared/longDate";
import { DeskSection, RecordLink } from "../../platform/workdesk/DeskParts";
import { usePhone } from "../../platform/workdesk/PageHeader";
import { useServerData } from "../../platform/shell/useNavigation";
import { milli, useSend } from "../proc/parts";
import { Form } from "./Forms";
import {
  Facts,
  Find,
  Line,
  List,
  Owner,
  Page,
  State,
  Tabs,
  Turn,
  paperTone,
  pieces,
  square,
  useReport,
} from "./parts";
import { shutText } from "./words";
export default function Sets(props) {
  const t = shutText(props.actor.language),
    View = props.route.id ? One : All;
  return <View key={props.route.id} {...props} t={t} />;
}
const wholeWord = (s, t) =>
  s.whole > 0 ? (
    <State tone="good">{t("Complete")}</State>
  ) : (
    <State tone="bad">{t("Short")}</State>
  );
function All({ actor, go, scope, t }) {
  const phone = usePhone(),
    [q, find] = useState(""),
    [page, turn] = useState(1),
    [form, show] = useState(false),
    query = { projectId: scope || "all", q },
    { data, error } = useServerData(
      true,
      "shut/sets",
      "",
      { ...query, page: String(page) },
      "",
      true,
    ),
    report = useReport("sets", query, t, actor.language),
    projects = data?.projects.filter((p) => data.editable.includes(p.code)) ?? [];
  return (
    <Page
      title={t("Formwork sets")}
      parent={t("Shuttering")}
      glyph={<Grid3x3 />}
      back={() => go(homePath, "All", "", scope)}
      primary={
        projects.length ? (
          <button type="button" className="primary" onClick={() => show(true)}>
            <Plus size={16} aria-hidden="true" />
            {t("Add set")}
          </button>
        ) : null
      }
      more={report.actions}
      {...{ t, data, error }}
    >
      {data && (
        <>
          {report.sheet}
          <div className="shutBar">
            <Find
              label={t("Search")}
              value={q}
              change={(v) => {
                find(v);
                turn(1);
              }}
            />
          </div>
          <List
            phone={phone}
            t={t}
            empty="No formwork sets here yet"
            heads={[
              ["Name"],
              ["Set code"],
              ["Own", 1],
              ["Rented", 1],
              ["Total", 1],
              ["Full sets we have", 1],
              ["Full sets ready", 1],
              ["Status"],
            ]}
            rows={data.rows.map((s) => ({
              id: s.id,
              open: () => go(setsPath, "All", s.id, s.project),
              line: {
                title: s.name,
                facts: [
                  s.code,
                  t("Own") + " " + count(s.ownMilli) + " · " + t("Rented") + " " + count(s.rentedMilli),
                ],
                figure: pieces(s.totalMilli, "nos", t),
                state: wholeWord(s, t),
              },
              cells: [
                s.name,
                s.code,
                count(s.ownMilli),
                count(s.rentedMilli),
                count(s.totalMilli),
                s.whole,
                s.ready,
                wholeWord(s, t),
              ],
            }))}
          />
          <Turn page={data.page} turn={turn} t={t} />
          {form && (
            <SetForm
              {...{ projects, scope, t }}
              close={() => show(false)}
              done={(r) => go(setsPath, "All", r.id, r.project)}
            />
          )}
        </>
      )}
    </Page>
  );
}
const tabs = { details: "Details", evidence: "Movements" };
function One({ route, go, scope, t }) {
  const [version, refresh] = useState(0),
    [tab, pick] = useState("details"),
    [edit, show] = useState(false),
    { data: d, error } = useServerData(
      true,
      "shut/sets/" + route.id,
      "",
      undefined,
      String(version),
      true,
    ),
    stock = () =>
      go(registerPath, "All", "", d.project, { q: "~~" + d.id }),
    papers = d && (
      <div className="shutLines">
        {d.papers.map((p) => (
          <Line
            key={p.id}
            title={p.reference + " · " + t(moveKinds[p.kind])}
            facts={[fullDate(p.day)]}
            state={<State tone={paperTone(p.state)}>{t(moveStates[p.state])}</State>}
            open={() => go(movesPath, "All", p.id, d.project)}
          />
        ))}
        {!d.papers.length && (
          <p className="enggNote shutEmpty">{t("No movements here")}</p>
        )}
      </div>
    );
  return (
    <Page
      title={t("Formwork sets")}
      glyph={<Grid3x3 />}
      back={() => go(setsPath, "All", "", scope)}
      data={d}
      {...{ t, error }}
      primary={
        d && (
          <button type="button" onClick={stock}>
            <ArrowUpRight size={16} aria-hidden="true" />
            {t("Check stock")}
          </button>
        )
      }
      more={
        d?.canEdit ? (
          <button type="button" onClick={() => show(true)}>
            <Pencil size={16} aria-hidden="true" />
            {t("Edit")}
          </button>
        ) : null
      }
    >
      {d && (
        <>
          <Tabs list={tabs} at={tab} pick={pick} label="Show" t={t} />
          {tab === "evidence" ? (
            <section className="enggCard">{papers}</section>
          ) : (
            <div className="shutRecord">
              <div>
                <section className="enggCard">
                  <div className="shutWho">
                    <RecordLink icon={Layers} onOpen={stock}>
                      {d.name}
                    </RecordLink>
                    {wholeWord(d, t)}
                  </div>
                  <div className="shutBig">
                    <span>
                      <small>{t("Own")}</small>
                      <strong>{pieces(d.ownMilli, "nos", t)}</strong>
                    </span>
                    <Layers size={26} aria-hidden="true" />
                  </div>
                  <Facts
                    t={t}
                    rows={[
                      ["Rented", pieces(d.rentedMilli, "nos", t)],
                      ["Total", pieces(d.totalMilli, "nos", t)],
                      ["Shuttering area", d.squareMilli ? square(d.squareMilli) : null],
                      ["Set code", d.code],
                      ["Used for", d.purpose],
                      ["Full sets we have", String(d.whole)],
                      ["Full sets ready", String(d.ready)],
                    ]}
                  />
                </section>
                <section className="enggCard">
                  <DeskSection
                    title={t("Pieces of the set")}
                    icon={Info}
                    count={d.lines.length}
                  >
                    <div className="shutLines">
                      {d.lines.map((l) => (
                        <Line
                          key={l.itemId}
                          title={l.item}
                          facts={[
                            <Owner key="o" of={l.ownership} t={t} />,
                            [
                              t("In use") + " " + count(l.inUseMilli),
                              t("Ready") + " " + count(l.readyMilli),
                            ].join(" · "),
                            l.sharedWith.length > 0 &&
                              t("Also named by") + " " + l.sharedWith.join(", "),
                          ]}
                          figure={pieces(l.milli, l.unitLabel, t)}
                          small={
                            l.shortMilli
                              ? t("Short") + " " + count(l.shortMilli)
                              : ""
                          }
                          tone={l.shortMilli ? "bad" : undefined}
                          open={() =>
                            go(registerPath, "All", l.itemId, d.project, {
                              tab: "items",
                            })
                          }
                        />
                      ))}
                    </div>
                  </DeskSection>
                </section>
              </div>
              <section className="enggCard">
                <DeskSection title={t("Latest movements")} icon={History}>
                  {papers}
                </DeskSection>
              </section>
            </div>
          )}
          {edit && (
            <SetForm
              set={d}
              projects={[{ code: d.project, name: d.project }]}
              scope={d.project}
              t={t}
              close={() => show(false)}
              done={() => {
                show(false);
                refresh((n) => n + 1);
              }}
            />
          )}
        </>
      )}
    </Page>
  );
}
function SetForm({ set = null, projects, scope, t, close, done }) {
  const [project, choose] = useState(
      projects.some((p) => p.code === scope) ? scope : projects[0].code,
    ),
    { busy, send, error } = useSend("shut/sets", t),
    { data } = useServerData(true, "shut/items", "", { projectId: project, size: "500" }),
    blank = () => ({ key: crypto.randomUUID(), itemId: "", n: "" }),
    [lines, write] = useState(() =>
      set
        ? set.lines.map((l) => ({
            key: l.itemId,
            itemId: l.itemId,
            n: String(l.milli / 1000),
          }))
        : [blank()],
    ),
    change = (key, more) =>
      write(lines.map((l) => (l.key === key ? { ...l, ...more } : l)));
  return (
    <Form
      words={set ? "Change the set" : "Add set"}
      {...{ t, close, busy, error }}
      submit={(f) =>
        send(
          set ? "/" + set.id : "",
          set ? "PUT" : "POST",
          {
            ...(set ? { version: set.version } : { projectId: project }),
            code: f.code,
            name: f.name,
            purpose: f.purpose || null,
            lines: lines.map((l) => ({
              itemId: l.itemId,
              quantityMilli: milli(l.n),
            })),
          },
          done,
        )
      }
    >
      {projects.length > 1 && (
        <label>
          {t("Project")}
          <select
            value={project}
            onChange={(e) => {
              choose(e.target.value);
              write([blank()]);
            }}
          >
            {projects.map((p) => (
              <option key={p.code} value={p.code}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="enggPairs">
        <label>
          {t("Set code")}
          <input name="code" required maxLength={40} defaultValue={set?.code} />
        </label>
        <label>
          {t("Name")}
          <input name="name" required maxLength={120} defaultValue={set?.name} />
        </label>
      </div>
      <label>
        {t("Used for")}
        <input name="purpose" maxLength={200} defaultValue={set?.purpose ?? ""} />
      </label>
      {lines.map((l, i) => (
        <div className="shutSetLine" key={l.key}>
          <select
            required
            aria-label={t("Item") + " " + (i + 1)}
            value={l.itemId}
            onChange={(e) => change(l.key, { itemId: e.target.value })}
          >
            <option value="">{t("Choose")}</option>
            {data?.rows.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
          <input
            required
            type="number"
            inputMode="decimal"
            min="0.001"
            step="any"
            aria-label={t("Quantity") + " " + (i + 1)}
            value={l.n}
            onChange={(e) => change(l.key, { n: e.target.value })}
          />
          <button
            type="button"
            disabled={lines.length === 1}
            aria-label={t("Remove") + " " + (i + 1)}
            onClick={() => write(lines.filter((x) => x.key !== l.key))}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      ))}
      <button type="button" onClick={() => write([...lines, blank()])}>
        <Plus size={16} aria-hidden="true" />
        {t("Add a line")}
      </button>
    </Form>
  );
}
