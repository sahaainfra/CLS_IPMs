import { useState } from "react";
import {
  Boxes,
  Grid3x3,
  History,
  Info,
  Layers,
  MapPin,
  Pencil,
  Plus,
  Ruler,
} from "lucide-react";
import {
  count,
  homePath,
  measure,
  movesPath,
  ownerships,
  pieceStates,
  placeKinds,
  rateBases,
  registerPath,
  units,
} from "../../../shared/shuttering";
import { fullDate } from "../../../shared/longDate";
import { cash } from "../../../shared/rupees";
import { todayIST } from "../../../shared/today";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { usePhone } from "../../platform/workdesk/PageHeader";
import { useServerData } from "../../platform/shell/useNavigation";
import { AreaForm, ComponentForm, ItemForm, PlaceForm } from "./Forms";
import {
  Facts,
  Find,
  Line,
  List,
  Owner,
  Page,
  Pick,
  State,
  Tabs,
  Turn,
  pieces,
  square,
  useReport,
} from "./parts";
import { shutText } from "./words";
const tabs = {
  stock: "Where it is",
  items: "Materials",
  areas: "Pour areas",
};
const sides = (t) =>
  Object.entries(ownerships).map(([k, words]) => [k, t(words)]);
export default function Register(props) {
  const { route, actor } = props,
    t = shutText(actor.language),
    tab = Object.hasOwn(tabs, route.tab) ? route.tab : "stock",
    View = route.id ? Item : { stock: Stock, items: Items, areas: Areas }[tab];
  return <View key={tab + route.id} {...props} t={t} tab={tab} />;
}
// The heading and the three tabs of the register.
function Shell({ go, scope, t, tab, title = "Shuttering register", ...more }) {
  return (
    <Page
      title={t(title)}
      parent={t("Shuttering")}
      glyph={<Grid3x3 />}
      back={() => go(homePath, "All", "", scope)}
      t={t}
      {...more}
    >
      <Tabs
        list={tabs}
        at={tab}
        label="Show"
        t={t}
        pick={(key) => go(registerPath, "All", "", scope, { tab: key })}
      />
      {more.children}
    </Page>
  );
}
const Total = ({ label, value, small = null, tone = undefined }) => (
  <div data-tone={tone}>
    <small>{label}</small>
    <b>{value}</b>
    {small && <small>{small}</small>}
  </div>
);
// "OWN~READY" opens one state of one side, "~~set" the items of one set.
function Stock({ actor, route, go, scope, t, tab }) {
  const phone = usePhone(),
    [side, first, setId = ""] = route.q.split("~"),
    [own, choose] = useState(Object.hasOwn(ownerships, side) ? side : ""),
    [state, take] = useState(Object.hasOwn(pieceStates, first ?? "") ? first : ""),
    [placeId, stand] = useState(""),
    [asOf, date] = useState(""),
    [q, find] = useState(""),
    query = {
      projectId: scope || "all",
      ownership: own,
      state,
      placeId,
      asOf,
      setId,
      q,
    },
    { data, error } = useServerData(true, "shut/stock", "", query, "", true),
    report = useReport("stock", query, t, actor.language);
  return (
    <Shell {...{ go, scope, t, tab, data, error }} more={report.actions}>
      {data && (
        <>
          {report.sheet}
          {data.set && (
            <p className="enggNote">
              {t("Formwork set")}: <b>{data.set.name}</b>
            </p>
          )}
          <div className="shutBar">
            <Pick
              label={t("Own or rented")}
              value={own}
              change={choose}
              empty={t("Both, apart")}
              options={sides(t)}
            />
            <Pick
              label={t("Condition")}
              value={state}
              change={take}
              empty={t("All states")}
              options={Object.entries(pieceStates).map(([k, w]) => [k, t(w)])}
            />
            <Pick
              label={t("Place")}
              value={placeId}
              change={stand}
              empty={t("All places")}
              options={data.places.map((p) => [p.id, p.name])}
            />
            <label className="shutPick">
              <span>{t("At the end of")}</span>
              <input
                type="date"
                max={todayIST()}
                value={asOf}
                onChange={(e) => date(e.target.value)}
              />
            </label>
            <Find label={t("Search")} value={q} change={find} />
          </div>
          <div className="shutTotals" aria-label={t("Totals")} role="group">
            {Object.entries(data.totals).map(([k, v]) => (
              <Total
                key={k}
                label={t(ownerships[k])}
                value={pieces(v.pieces, "nos", t)}
                small={v.squareMilli ? square(v.squareMilli) : ""}
              />
            ))}
          </div>
          {Object.keys(ownerships)
            .filter((k) => data.rows.some((r) => r.ownership === k))
            .map((k) => {
              const rows = data.rows.filter((r) => r.ownership === k);
              return (
                <section key={k} className="enggCard" data-owner={k}>
                  <DeskSection
                    title={t(ownerships[k])}
                    icon={Layers}
                    count={rows.length}
                  >
                    <List
                      phone={phone}
                      t={t}
                      empty="Nothing here"
                      heads={[
                        ["Item"],
                        ["Place"],
                        ["Component"],
                        ["Condition"],
                        ["Quantity", 1],
                        ["Area", 1],
                        ["Since"],
                        ["Days", 1],
                      ]}
                      rows={rows.map((r) => {
                        const open = () =>
                          go(registerPath, "All", r.itemId, scope, {
                            tab: "items",
                          });
                        return {
                          id: r.project + r.id,
                          tone: r.idle ? "bad" : undefined,
                          open,
                          line: {
                            title: r.item,
                            facts: [
                              [r.place, r.component].filter(Boolean).join(" · "),
                              r.days + " " + t("days"),
                            ],
                            figure: pieces(r.milli, r.unitLabel, t),
                            tone: r.idle ? "bad" : undefined,
                            state: (
                              <State tone={r.idle ? "bad" : undefined}>
                                {t(r.idle ? "Ready, idle" : r.stateLabel)}
                              </State>
                            ),
                          },
                          cells: [
                            r.item,
                            r.place,
                            r.component ?? "—",
                            <State key="s" tone={r.idle ? "bad" : undefined}>
                              {t(r.idle ? "Ready, idle" : r.stateLabel)}
                            </State>,
                            pieces(r.milli, r.unitLabel, t),
                            r.squareMilli ? square(r.squareMilli) : "—",
                            fullDate(r.since),
                            r.days,
                          ],
                        };
                      })}
                    />
                  </DeskSection>
                </section>
              );
            })}
          {!data.rows.length && (
            <p className="enggNote">{t("Nothing here")}</p>
          )}
        </>
      )}
    </Shell>
  );
}
function Items({ actor, go, scope, t, tab }) {
  const phone = usePhone(),
    [own, choose] = useState(""),
    [q, find] = useState(""),
    [page, turn] = useState(1),
    [form, show] = useState(false),
    query = { projectId: scope || "all", ownership: own, q },
    { data, error } = useServerData(
      true,
      "shut/items",
      "",
      { ...query, page: String(page) },
      "",
      true,
    ),
    report = useReport("items", query, t, actor.language),
    open = (id) => go(registerPath, "All", id, scope, { tab: "items" }),
    add = data?.editable.length > 0 && (
      <button type="button" className="primary" onClick={() => show(true)}>
        <Plus size={16} aria-hidden="true" />
        {t("Add item")}
      </button>
    );
  return (
    <Shell
      {...{ go, scope, t, tab, data, error }}
      primary={add || null}
      more={report.actions}
    >
      {data && (
        <>
          {report.sheet}
          <div className="shutBar">
            <Pick
              label={t("Own or rented")}
              value={own}
              change={(v) => {
                choose(v);
                turn(1);
              }}
              empty={t("Both, apart")}
              options={sides(t)}
            />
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
            empty="No material here yet"
            heads={[
              ["Item"],
              ["Own or rented"],
              ["Hirer"],
              ["Total", 1],
              ["In use", 1],
              ["Ready", 1],
              ["Under repair", 1],
              ["Uses", 1],
            ]}
            rows={data.rows.map((r) => ({
              id: r.id,
              open: () => open(r.id),
              line: {
                title: r.name,
                facts: [
                  <Owner key="o" of={r.ownership} t={t} />,
                  r.vendor ?? r.code,
                ],
                figure: pieces(r.pieces, r.unitLabel, t),
                small: t("In use") + " " + count(r.states.IN_USE),
              },
              cells: [
                r.name,
                <Owner key="o" of={r.ownership} t={t} />,
                r.vendor ?? "—",
                pieces(r.pieces, r.unitLabel, t),
                count(r.states.IN_USE),
                count(r.states.READY),
                count(r.states.REPAIR),
                r.ownership === "OWN" ? count(r.usesMilli) : "—",
              ],
            }))}
          />
          <Turn page={data.page} turn={turn} t={t} />
          {form && (
            <ItemForm
              projects={data.projects.filter((p) =>
                data.editable.includes(p.code),
              )}
              scope={scope}
              t={t}
              close={() => show(false)}
              done={(r) => open(r.id)}
            />
          )}
        </>
      )}
    </Shell>
  );
}
function Item({ actor, route, go, scope, t }) {
  const [version, refresh] = useState(0),
    [edit, show] = useState(false),
    { data: d, error } = useServerData(
      true,
      "shut/items/" + route.id,
      "",
      { projectId: scope || "all" },
      String(version),
      true,
    ),
    qty = (n) => pieces(n, d.unitLabel, t);
  return (
    <Page
      title={d?.name ?? t("Material")}
      parent={t("Shuttering register")}
      glyph={<Boxes />}
      back={() => go(registerPath, "All", "", scope, { tab: "items" })}
      data={d}
      error={error}
      t={t}
      primary={
        d?.editProject ? (
          <button type="button" className="primary" onClick={() => show(true)}>
            <Pencil size={16} aria-hidden="true" />
            {t("Edit")}
          </button>
        ) : null
      }
    >
      {d && (
        <div className="shutRecord">
          <div>
            <section className="enggCard">
              <div className="shutWho">
                <Owner of={d.ownership} t={t} />
                <State tone={d.state === "ACTIVE" ? "good" : undefined}>
                  {t(d.state === "ACTIVE" ? "Active" : "Closed")}
                </State>
              </div>
              <div className="shutBig">
                <span>
                  <small>{t("We have")}</small>
                  <strong>{qty(d.pieces)}</strong>
                </span>
                <Boxes size={26} aria-hidden="true" />
              </div>
              <Facts
                t={t}
                rows={[
                  ["Item code", d.code],
                  ["Kind", t(d.kindLabel)],
                  ["Area of a piece", d.areaMilli && square(d.areaMilli)],
                  ["Shuttering area", d.squareMilli && square(d.squareMilli)],
                  ...Object.entries(pieceStates)
                    .filter(([k]) => d.states[k])
                    .map(([k, w]) => [w, qty(d.states[k])]),
                  d.idleMilli > 0 && [
                    "Idle rented pieces",
                    qty(d.idleMilli) + " · " + d.idleDays + " " + t("days"),
                  ],
                ].filter(Boolean)}
              />
            </section>
            <section className="enggCard">
              <DeskSection
                title={t(d.ownership === "OWN" ? "Uses and cost" : "Hire")}
                icon={Info}
              >
                <Facts
                  t={t}
                  rows={
                    d.ownership === "OWN"
                      ? [
                          ["Uses so far", count(d.usesMilli)],
                          ["Uses of each piece", String(d.usesEach)],
                          ["Expected uses of a piece", d.lifeUses],
                          ["Cost of a piece", d.costPaise != null && cash(d.costPaise)],
                          ["Bought on", d.boughtOn && fullDate(d.boughtOn)],
                          ["Asset number", d.assetNo],
                          ["Note", d.note],
                        ].filter(([, v]) => v !== false)
                      : [
                          ["Hirer", d.vendor],
                          ["Hire order", d.order],
                          ["Hire rate", d.ratePaise && cash(d.ratePaise) + " · " + t(rateBases[d.rateBasis])],
                          ["Minimum period", d.minimumDays && d.minimumDays + " " + t("days")],
                          ["Damaged beyond repair", d.damagePaise != null && cash(d.damagePaise)],
                          ["Missing", d.lossPaise != null && cash(d.lossPaise)],
                          ["Note", d.note],
                        ].filter(([, v]) => v !== false)
                  }
                />
              </DeskSection>
            </section>
          </div>
          <section className="enggCard">
            <DeskSection
              title={t("Where it is")}
              icon={MapPin}
              count={d.places.length}
            >
              <div className="shutLines">
                {d.places.map((p, i) => (
                  <Line
                    key={i}
                    title={[p.place, p.component].filter(Boolean).join(" · ")}
                    facts={[fullDate(p.since) + " · " + p.days + " " + t("days")]}
                    figure={qty(p.milli)}
                    state={
                      <State
                        tone={
                          d.ownership === "RENTED" && p.state === "READY"
                            ? "bad"
                            : undefined
                        }
                      >
                        {t(p.stateLabel)}
                      </State>
                    }
                  />
                ))}
                {!d.places.length && (
                  <p className="enggNote shutEmpty">{t("No pieces yet")}</p>
                )}
              </div>
            </DeskSection>
          </section>
          {edit && (
            <ItemForm
              item={d}
              projects={[{ code: d.editProject, name: d.editProject }]}
              scope={d.editProject}
              t={t}
              close={() => show(false)}
              done={() => {
                show(false);
                refresh((n) => n + 1);
              }}
            />
          )}
        </div>
      )}
    </Page>
  );
}
// Every component once, with the pieces on it now. Changing the date or the
// place reads the server again, and an older answer never overtakes it.
function Areas({ actor, go, scope, t, tab }) {
  const phone = usePhone(),
    [placeId, stand] = useState(""),
    [asOf, date] = useState(""),
    [version, refresh] = useState(0),
    [form, show] = useState(null),
    query = { projectId: scope || "all", placeId, asOf },
    { data, error } = useServerData(
      true,
      "shut/components",
      "",
      query,
      String(version),
      true,
    ),
    report = useReport("areas", query, t, actor.language),
    may = data?.canCreate.length > 0,
    projects = data?.projects.filter((p) => data.canCreate.includes(p.code)),
    done = () => {
      show(null);
      refresh((n) => n + 1);
    };
  const words = (items) =>
    items.map((i) => i.item + " " + pieces(i.milli, units[i.unit], t)).join(", ");
  return (
    <Shell
      {...{ go, scope, t, tab, data, error }}
      primary={
        may ? (
          <button
            type="button"
            className="primary"
            onClick={() => show({ kind: "component" })}
          >
            <Plus size={16} aria-hidden="true" />
            {t("Add component")}
          </button>
        ) : null
      }
      more={[
        may && (
          <button key="place" type="button" onClick={() => show({ kind: "place" })}>
            <MapPin size={16} aria-hidden="true" />
            {t("Add place")}
          </button>
        ),
        ...report.actions,
      ].filter(Boolean)}
    >
      {data && (
        <>
          {report.sheet}
          <div className="shutBar">
            <Pick
              label={t(placeKinds.AREA)}
              value={placeId}
              change={stand}
              empty={t("All places")}
              options={data.places
                .filter((p) => p.kind !== "YARD")
                .map((p) => [p.id, p.name])}
            />
            <label className="shutPick">
              <span>{t("At the end of")}</span>
              <input
                type="date"
                max={todayIST()}
                value={asOf}
                onChange={(e) => date(e.target.value)}
              />
            </label>
          </div>
          <div className="shutTotals" aria-label={t("Totals")} role="group">
            <Total
              label={t("Components with shuttering")}
              value={data.totals.inUse + " / " + data.totals.components}
            />
            <Total
              label={t("In use, each piece once")}
              value={pieces(data.totals.pieces, "nos", t)}
              small={
                data.totals.squareMilli
                  ? measure(data.totals.squareMilli) + " m²"
                  : ""
              }
            />
            {data.totals.noDrawing > 0 && (
              <Total
                label={t("No drawing linked")}
                value={data.totals.noDrawing}
                tone="bad"
              />
            )}
            {data.totals.oldDrawing > 0 && (
              <Total
                label={t("Drawing changed")}
                value={data.totals.oldDrawing}
                tone="bad"
              />
            )}
          </div>
          <List
            phone={phone}
            t={t}
            empty="No components here yet"
            heads={[
              ["Component"],
              ["Place"],
              ["WBS code"],
              ["Drawing"],
              ["Pieces now", 1],
              ["Area", 1],
              ["Times set", 1],
            ]}
            rows={data.rows.map((r) => {
              const drawing = r.drawing
                ? r.drawing + " Rev " + r.revision
                : t(r.drawingWord);
              const word = (
                <State
                  tone={
                    r.drawingOk ? "good" : r.drawingOk === false ? "bad" : undefined
                  }
                >
                  {t(
                    r.drawingOk
                      ? "Current revision"
                      : r.drawingOk === false
                        ? "Drawing changed"
                        : "No drawing linked",
                  )}
                </State>
              );
              return {
                id: r.id,
                open: () => show({ kind: "area", row: r }),
                line: {
                  title: r.code + " · " + r.name,
                  facts: [
                    r.place + " · " + r.wbsCode,
                    r.items.length ? words(r.items) : t("No pieces on it now"),
                  ],
                  figure: r.pieces ? pieces(r.pieces, "nos", t) : "",
                  state: word,
                },
                cells: [
                  r.code + " · " + r.name,
                  r.place,
                  r.wbsCode,
                  <span key="d">
                    {r.drawing && <small>{drawing}</small>} {word}
                  </span>,
                  r.pieces ? count(r.pieces) : "—",
                  r.squareMilli ? square(r.squareMilli) : "—",
                  r.times,
                ],
              };
            })}
          />
          {data.totals.items.length > 0 && (
            <section className="enggCard">
              <DeskSection title={t("In use, by item")} icon={Ruler} initial={!phone}>
                <div className="shutLines">
                  {data.totals.items.map((i) => (
                    <Line
                      key={i.itemId}
                      title={i.item}
                      facts={[<Owner key="o" of={i.ownership} t={t} />]}
                      figure={pieces(i.milli, units[i.unit], t)}
                      small={i.squareMilli ? square(i.squareMilli) : ""}
                    />
                  ))}
                </div>
              </DeskSection>
            </section>
          )}
          {form?.kind === "component" && (
            <ComponentForm {...{ projects, scope, t, done }} close={() => show(null)} />
          )}
          {form?.kind === "place" && (
            <PlaceForm {...{ projects, scope, t, done }} close={() => show(null)} />
          )}
          {form?.kind === "area" && (
            <AreaForm
              {...{ t, done }}
              row={form.row}
              words={words(form.row.items)}
              edit={
                data.canCreate.includes(form.row.project)
                  ? () => show({ kind: "change", row: form.row })
                  : null
              }
              moves={() =>
                go(movesPath, "All", "", form.row.project, {
                  tab: "place",
                  q: form.row.placeId,
                })
              }
              icon={<History size={16} aria-hidden="true" />}
              close={() => show(null)}
            />
          )}
          {form?.kind === "change" && (
            <ComponentForm
              {...{ t, done }}
              row={form.row}
              projects={[{ code: form.row.project, name: form.row.project }]}
              scope={form.row.project}
              close={() => show(null)}
            />
          )}
        </>
      )}
    </Shell>
  );
}
