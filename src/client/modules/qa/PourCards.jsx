// The pour cards: the list with what holds each one, and one card with the steps before
// the pour, the concrete at the plant, the loads during the pour and what comes after.
import { useEffect, useState } from "react";
import { CalendarCheck, ClipboardCheck, Factory, FileText, History, ListChecks, Lock, Plus, Printer, Truck } from "lucide-react";
import { permitCodes } from "../../../shared/hse";
import { cardsPath, requestStates } from "../../../shared/qa";
import { curingPath } from "../../../shared/qaAdditions";
import { fullDate } from "../../../shared/longDate";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { QaProtocol } from "./QaProtocol";
import { DeskSection, DeskTabs } from "../../platform/workdesk/DeskParts";
import { DrawingRefChips } from "../../platform/workdesk/DrawingRefPicker";
import { PageHeader, Toolbar, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { StepBar } from "../../platform/workdesk/StepBar";
import {
  CheckForm,
  CubesForm,
  CuringForm,
  FinishForm,
  NewCard,
  ReleaseForm,
  RequestForm,
  ReturnForm,
  SendForm,
  StartForm,
  waitsFor,
} from "./pourForms";
import { CardWord, cardsApi, cubic, holdLine, plantSays, PourTabs, slumpRange, Tick } from "./pourParts";
import { clock, Facts, LinkButton, moment, registerPath, shortDay, StateWord } from "./rfiParts";
import { LabelForm } from "./cubeScan";
import { MeasureForm, Weather, WeatherForm } from "./weatherParts";
import { lineText, qaText } from "./words";
const lists = { all: "All", waiting: "Before the pour", pouring: "Released and pouring", poured: "Poured" };
const Wait = ({ error, t }) =>
  error ? <ApiState error={error} t={t} /> : <p role="status">{t("Loading")}</p>;
export default function PourCards({ actor, go, route, scope, hasPath }) {
  const t = qaText(actor.language),
    phone = usePhone(),
    [version, bump] = useState(0),
    [making, make] = useState(false),
    project = scope || "all",
    refresh = () => bump((n) => n + 1),
    one = useServerData(!!route.id, cardsApi + "/" + route.id, "", undefined, String(version), true),
    list = useList(project, version, !route.id),
    add = !route.id && list.data?.makeIn.length > 0 && (
      <button type="button" className={phone ? "primary" : "siteView"} onClick={() => make(true)}>
        <Plus size={16} aria-hidden="true" />
        {t("Make a pour card")}
      </button>
    );
  useEffect(() => {
    scrollTo(0, 0);
  }, [route.id]);
  return (
    <div className="sitePage pourPage">
      <PageHeader
        title={route.id ? (one.data?.reference ?? t("Pour card")) : t("Pour cards")}
        parent={t(route.id ? "Pour cards" : "Quality")}
        glyph={<ClipboardCheck />}
        t={t}
        back={() => (route.id ? go(cardsPath, "All", "", project) : go("/home", "All", "", scope))}
        primary={!phone ? add || null : null}
      />
      {route.id ? (
        one.data ? (
          <CardPage key={one.data.id} {...{ actor, phone, go, hasPath, refresh, t }} d={one.data} />
        ) : (
          <Wait error={one.error} t={t} />
        )
      ) : (
        <>
          <PourTabs at={cardsPath} {...{ go, project, t }} />
          <div className="siteScroll siteList">
            <List {...{ ...list, project, go, phone, t }} />
          </div>
          {phone && add && <PhoneActionBar t={t}>{add}</PhoneActionBar>}
        </>
      )}
      {making && (
        <NewCard
          {...{ actor, t }}
          projectId={project}
          projects={list.data.makeIn}
          close={() => make(false)}
          done={(card) => {
            make(false);
            go(cardsPath, "All", card.id, card.projectId);
          }}
        />
      )}
    </div>
  );
}
// ---------- the list ----------
function useList(project, version, on) {
  const [list, pick] = useState("all"),
    [search, find] = useState(""),
    [page, turn] = useState(1),
    { data, error } = useServerData(
      on,
      cardsApi,
      "",
      { projectId: project, list, ...(search && { q: search }), ...(page > 1 && { page }) },
      String(version),
      true,
    );
  return { data, error, list, pick, search, find, page, turn };
}
const tickName = (p, t) => [t(p.what), p.request].filter(Boolean).join(" ");
const Ticks = ({ d, t }) => (
  <span className="pourTicks">
    {d.points.map((p) => (
      <Tick key={p.id} state={p.state} name={tickName(p, t)} t={t} />
    ))}
  </span>
);
function List({ data, error, list, pick, search, find, page, turn, go, phone, t }) {
  const open = (d) => go(cardsPath, "All", d.id, d.projectId);
  return (
    <>
      <Toolbar
        t={t}
        search={
          <input
            type="search"
            placeholder={t("Search pour cards")}
            aria-label={t("Search pour cards")}
            value={search}
            onChange={(e) => {
              turn(1);
              find(e.target.value);
            }}
          />
        }
        tabs={
          <DeskTabs label={t("Filters")}>
            {Object.entries(lists).map(([k, label]) => (
              <button
                key={k}
                type="button"
                aria-pressed={list === k}
                data-list={k}
                onClick={() => {
                  turn(1);
                  pick(k);
                }}
              >
                {t(label)} {data?.counts[k] ?? ""}
              </button>
            ))}
          </DeskTabs>
        }
      />
      {error && <ApiState error={error} t={t} />}
      {!data ? (
        !error && <p role="status">{t("Loading")}</p>
      ) : (
        <section className="siteCard">
          {!data.rows.length ? (
            <p className="siteNote" role="status">
              {t("No pour card here")}
            </p>
          ) : phone ? (
            <ul className="siteRows">
              {data.rows.map((d) => (
                <li key={d.id}>
                  <button type="button" className="workRow sitePick deskRow" data-card={d.reference} onClick={() => open(d)}>
                    <span>
                      <small>{[d.reference, moment(d.plannedAt)].join(" · ")}</small>
                      <b>{d.title}</b>
                      <small>{[d.grade, cubic(d.volumeMilli)].join(" · ")}</small>
                      {d.holds.length > 0 && <small className="siteGap">{holdLine(d.holds[0], t)}</small>}
                      {d.request && (
                        <small>
                          {d.request.reference} · {t(d.request.word)}
                        </small>
                      )}
                    </span>
                    <CardWord d={d} t={t} />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <Table {...{ data, open, t }} />
          )}
          {data.total > data.size && (
            <div className="siteActs">
              <button type="button" disabled={page === 1} onClick={() => turn(page - 1)}>
                {t("Previous")}
              </button>
              <button type="button" disabled={page * data.size >= data.total} onClick={() => turn(page + 1)}>
                {t("Next")}
              </button>
            </div>
          )}
        </section>
      )}
    </>
  );
}
const Table = ({ data, open, t }) => (
  <div className="rfiTable">
    <table>
      <thead>
        <tr>
          {["Pour card", "Element and place", "Concrete", "Time of the pour", "Hold points", "At the plant", "State"].map((h) => (
            <th key={h}>{t(h)}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {data.rows.map((d) => (
          <tr key={d.id} data-card={d.reference}>
            <th scope="row">
              <button type="button" className="rfiOpen" onClick={() => open(d)}>
                {d.reference}
              </button>
            </th>
            <td>
              {d.title}
              <small>{[d.projectId, d.wbsCode, d.location].join(" · ")}</small>
            </td>
            <td>
              <span className="rfiLine">{d.grade}</span>
              <small className="rfiLine">{cubic(d.volumeMilli)}</small>
            </td>
            <td>
              <span className="rfiLine">{shortDay(d.plannedAt)}</span>
              <small className="rfiLine">{clock(d.plannedAt)}</small>
            </td>
            <td>
              <Ticks d={d} t={t} />
              {d.holds.length > 0 && <small className="siteGap">{holdLine(d.holds[0], t)}</small>}
            </td>
            <td>
              {d.request ? (
                <>
                  <span className="rfiLine">{d.request.reference}</span>
                  <small>{t(d.request.word)}</small>
                </>
              ) : (
                "—"
              )}
            </td>
            <td className="rfiLine">
              <CardWord d={d} t={t} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);
// ---------- one card ----------
const forms = {
  submit: SendForm,
  check: CheckForm,
  release: ReleaseForm,
  return: ReturnForm,
  start: StartForm,
  finish: FinishForm,
  curing: CuringForm,
  request: RequestForm,
  cubes: CubesForm,
  labels: LabelForm,
  weather: WeatherForm,
  measures: MeasureForm,
};
function CardPage({ actor, d, phone, go, hasPath, refresh, t }) {
  const [doing, act] = useState(""),
    Form = forms[doing],
    waits = waitsFor(d, t),
    press = (key, label, { main = true, off = false } = {}) => (
      <button key={key} type="button" data-act={key} className={main ? "primary" : ""} disabled={off} onClick={() => act(key)}>
        {t(label)}
      </button>
    ),
    locked = d.holds.length > 0,
    buttons = [
      d.can.submit && press("submit", "Send for check", { off: locked }),
      d.can.check && press("check", "Check", { off: locked }),
      d.can.release && press("release", "Give pouring permission", { off: locked }),
      (d.can.check || d.can.release) && press("return", "Send back", { main: false }),
      d.can.start && press("start", "Start the pour", { off: locked }),
      d.state === "POURING" && d.can.receive && hasPath("/rmc/receipt") && (
        <button key="receive" type="button" className="primary" onClick={() => go("/rmc/receipt", "All", "", d.projectId)}>
          <Truck size={15} aria-hidden="true" />
          {t("Receive truck")}
        </button>
      ),
      d.can.cubes && d.cubeSetsTaken < d.cubeSetsPlanned && press("cubes", "Cube set", { main: false }),
      d.can.finish && press("finish", "End the pour", { main: false }),
      d.can.curing && press("curing", "Start of the curing", { main: false }),
    ].filter(Boolean),
    approval = <QaProtocol {...{ actor, t }} docType={d.docType} docId={d.id} projectId={d.projectId} />,
    at = { HELD: 0, TO_CHECK: d.state === "DRAFT" ? 0 : 1, TO_RELEASE: 2, RELEASED: 3, POURING: 3, POURED: 5 }[d.place];
  return (
    <>
      <div className="siteScroll rfiGrid" data-card={d.reference}>
        {phone && approval}
        <section className="siteCard pourTop">
          <div className="siteHead">
            <h3>
              {d.title}
              <small>{[d.projectId, d.grade, cubic(d.volumeMilli), moment(d.plannedAt)].join(" · ")}</small>
            </h3>
            <CardWord d={d} t={t} big />
          </div>
          <StepBar steps={["Inspections", "Checks", "Permission", "Pour", "Poured"].map((x) => t(x))} current={at} />
          {locked ? (
            <p className="siteWarn" role="note" data-gate="held">
              {d.holds.map((h) => holdLine(h, t)).join("; ")}
            </p>
          ) : null}
          {["DRAFT", "SUBMITTED"].includes(d.state) && (
            <p className="siteNote" role="note">
              {t("Pouring permission only after every RFI is approved, online, by the Project Manager.")}
            </p>
          )}
          {d.sentBack && (
            <p className="siteWarn" role="note">
              {t("Sent back")}: {d.sentBack}
            </p>
          )}
          {d.waitingWith.length > 0 && (
            <p className="siteNote">
              {t("With")} {d.waitingWith.join(", ")}
            </p>
          )}
          {!phone && buttons.length > 0 && (
            <div className="siteButtons">
              {buttons}
              {waits && <small className="pourWaits">{waits}</small>}
            </div>
          )}
        </section>
        <div className="siteList">
          {!phone && approval}
          {d.weather && <Weather {...{ d, act, t }} />}
          <Before {...{ d, actor, go, hasPath, t }} />
          <section className="siteCard">
            <DeskSection title={t("History")} icon={History} initial={false}>
              <Facts
                rows={[
                  [t("Raised by"), d.raisedBy],
                  [t("Checked"), d.checkedAt && moment(d.checkedAt) + " · " + d.checkedBy],
                  [t("Pouring permission"), d.releasedAt && moment(d.releasedAt) + " · " + d.releasedBy],
                ]}
              />
            </DeskSection>
          </section>
        </div>
        <div className="siteList">
          <Concrete {...{ d, go, hasPath, act, t }} />
          <During {...{ d, act, t }} />
          <After {...{ d, go, hasPath, t }} />
        </div>
      </div>
      {phone && buttons.length > 0 && (
        <PhoneActionBar note={waits || null} t={t}>
          {buttons}
        </PhoneActionBar>
      )}
      {Form && (
        <Form
          {...{ d, actor, t }}
          close={() => act("")}
          done={() => {
            act("");
            refresh();
          }}
        />
      )}
    </>
  );
}
const lineTone = { DONE: "CLEARED", WAIVED: "CLEARED" };
function Before({ d, actor, go, hasPath, t }) {
  const checked = !!d.checkedAt,
    sees = d.can.seeRequests && hasPath(registerPath);
  return (
    <section className="siteCard">
      <DeskSection title={t("Before the pour")} icon={ListChecks} count={d.points.filter((p) => ["DONE", "WAIVED"].includes(p.state)).length + " / " + d.points.length}>
        <ul className="siteLevels" data-points="">
          {d.points.map((p) => {
            const hold = d.holds.find((h) => h.pointId === p.id);
            return (
              <li key={p.id} data-kind={p.kind}>
                <span>
                  {p.requestId && sees ? (
                    <button type="button" className="rfiOpen" onClick={() => go(registerPath, "All", p.requestId, d.projectId)}>
                      {p.request}
                    </button>
                  ) : (
                    p.request && <b>{p.request}</b>
                  )}
                  <b>{t(p.title)}</b>
                  <small>{[t(p.what), hold?.waitingWith.join(", ")].filter(Boolean).join(" · ")}</small>
                </span>
                <StateWord
                  state={lineTone[p.state] ?? (p.requestState === "REJECTED" ? "REJECTED" : "")}
                  word={p.state === "WAIVED" ? "Waived" : p.requestState ? requestStates[p.requestState] : p.state === "DONE" ? "Done" : "Planned"}
                  t={t}
                />
              </li>
            );
          })}
        </ul>
        <h4 className="pourHead">
          <FileText size={15} aria-hidden="true" /> {t("Drawings")}
        </h4>
        {d.drawings.length ? <DrawingRefChips refs={d.drawings} actor={actor} /> : <p className="siteNote">{t("No drawing")}</p>}
        <h4 className="pourHead">
          <ClipboardCheck size={15} aria-hidden="true" /> {t("Check before the pour")}
          <small>
            {checked ? d.checkLines.length : 0} / {d.checkLines.length}
          </small>
        </h4>
        <ul className="pourLines">
          {d.checkLines.map((l) => (
            <li key={l.key} data-done={d.checks.includes(l.key) || undefined}>
              <Tick state={d.checks.includes(l.key) ? "DONE" : "PLANNED"} name={lineText(l, t)} t={t} />
              {l.photo && <small>{t("Photo needed")}</small>}
            </li>
          ))}
          {d.permitLine && (
            // The server fills this line from the permits; nobody ticks it.
            <li data-permits={d.permitLine.pass ? "ACTIVE" : "MISSING"} data-done={d.permitLine.pass || undefined}>
              <Tick state={d.permitLine.pass ? "DONE" : "PLANNED"} name={t("Permits for the pour (work at height, excavation) active")} t={t} />
              <small className={d.permitLine.pass ? undefined : "siteGap"}>
                <Lock size={12} aria-hidden="true" /> {d.permitLine.pass ? d.permitLine.permits.map((p) => p.reference).join(", ") : t("No active permit") + ": " + d.permitLine.needed.filter((code) => !d.permitLine.permits.some((p) => p.type === code)).map((code) => t(permitCodes[code])).join(", ")}
              </small>
            </li>
          )}
        </ul>
      </DeskSection>
    </section>
  );
}
function Concrete({ d, go, hasPath, act, t }) {
  const r = d.request,
    // Also when the first request was refused or closed.
    choose = (
      <button type="button" onClick={() => act("request")}>
        {t("Choose the request")}
      </button>
    );
  return (
    <section className="siteCard" data-concrete="">
      <DeskSection title={t("Concrete")} icon={Factory} summary={r?.reference}>
        {r ? (
          <>
            {r.stop && (
              <p className="siteWarn" role="note" data-lock="">
                <Lock size={14} aria-hidden="true" /> {t("Locked at the plant until the release")}. {plantSays(r.stop, t)}
              </p>
            )}
            <Facts
              rows={[
                [t("Concrete request"), r.reference],
                [t("At the plant"), t(r.word)],
                [t("Volume"), cubic(r.quantityMilli)],
                [t("Date"), [fullDate(r.day), r.time].filter(Boolean).join(", ")],
                [t("Loads"), r.loadsPlanned],
                [t("Slump"), slumpRange(r.slump, t)],
              ]}
            />
            <div className="siteButtons">
              {d.can.seePlant && hasPath("/rmc/requisitions") && (
                <LinkButton onClick={() => go("/rmc/requisitions", "All", r.id, d.projectId)}>{t("Open at the plant")}</LinkButton>
              )}
              {d.can.request && choose}
            </div>
          </>
        ) : (
          <>
            <p className="siteNote">{t("No concrete request yet")}</p>
            {d.can.request && <div className="siteButtons">{choose}</div>}
          </>
        )}
      </DeskSection>
    </section>
  );
}
const mm = (milli) => (milli === null ? null : milli / 1000 + " mm");
function During({ d, act, t }) {
  const x = d.loads;
  if (!x && !d.pouredFrom) return null;
  return (
    <section className="siteCard" data-loads={x?.received ?? ""}>
      <DeskSection title={t("During the pour")} icon={Truck} count={x ? x.received + (x.planned ? " / " + x.planned : "") : undefined}>
        <Facts
          rows={[
            [t("Start of the pour"), d.pouredFrom && moment(d.pouredFrom)],
            x && [t("Loads received"), x.received + (x.planned ? " / " + x.planned : "")],
            x && [t("Received"), cubic(x.acceptedMilli)],
            x && x.slumpLeast !== null && [t("Slump"), `${x.slumpLeast / 1000} ${t("to")} ${mm(x.slumpMost)}`],
            x && [t("Loads sent back"), x.rejected],
            [t("Cube sets"), d.cubeSetsTaken + " / " + d.cubeSetsPlanned],
            d.labels?.labels > 0 && [t("Cube labels"), d.labels.labels + " · " + (d.labels.printedAt ? t("Printed") + " " + moment(d.labels.printedAt) : t("Not printed yet"))],
          ].filter(Boolean)}
        />
        {(d.labels?.labels > 0 || (d.labels && d.cubeSetsTaken > 0)) && (
          <div className="siteButtons">
            <button type="button" data-act="labels" onClick={() => act("labels")}>
              <Printer size={15} aria-hidden="true" />
              {t("Print labels")}
            </button>
          </div>
        )}
        {x?.rows.length > 0 && (
          <div className="rfiTable pourLoads">
            <table>
              <thead>
                <tr>
                  <th>{t("Load")}</th>
                  <th className="num">{t("m³")}</th>
                  <th className="num">{t("Slump")}</th>
                  <th>{t("Status")}</th>
                </tr>
              </thead>
              <tbody>
                {x.rows.map((l) => (
                  <tr key={l.id} data-load={l.number}>
                    <th scope="row">
                      {l.number}
                      <small>{[l.truck, l.doneAt ? clock(l.doneAt) : l.arrivedAt && clock(l.arrivedAt)].filter(Boolean).join(" · ")}</small>
                    </th>
                    <td className="num">{((l.acceptedMilli ?? l.quantityMilli) / 1000).toFixed(3)}</td>
                    <td className="num" data-tone={l.slumpOut ? "bad" : undefined}>
                      {mm(l.slumpMilli) ?? "—"}
                      {l.temperatureMilli !== null && <small>{l.temperatureMilli / 1000 + " °C"}</small>}
                    </td>
                    <td>
                      {t(l.word)}
                      {l.cubeSets > 0 && (
                        <small>
                          {t("Cube sets")} {l.cubeSets}
                        </small>
                      )}
                      {l.reason && <small className="siteGap">{l.reason}</small>}
                      {l.costMissing && <small className="siteGap">{t("The cost of its batch is not entered yet")}</small>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </DeskSection>
    </section>
  );
}
const After = ({ d, go, hasPath, t }) => (
  <section className="siteCard">
    <DeskSection title={t("After the pour")} icon={CalendarCheck}>
      <Facts
        rows={[
          [t("End of the pour"), d.pouredTo && moment(d.pouredTo)],
          [t("Actual volume"), d.actualMilli && cubic(d.actualMilli)],
          [t("Start of the curing"), d.curingFrom && moment(d.curingFrom)],
          ...d.tests.map((x) => [
            `${x.ageDays} ${t("days")}`,
            [
              shortDay(x.dueOn),
              x.sets > 0 && `${x.done} / ${x.sets} ${t("Approved")}`,
              x.failed > 0 && `${x.failed} ${t("Rejected")}`,
            ]
              .filter(Boolean)
              .join(" · "),
          ]),
          d.curing && [
            t("Curing"),
            <span key="curing" data-tone={d.curing.missed ? "bad" : undefined}>
              {`${t("Day")} ${d.curing.now} / ${d.curing.of}`}
              {d.curing.missed > 0 && ` · ${t("Missed")} ${d.curing.missed}`}
            </span>,
          ],
        ].filter(Boolean)}
      />
      {d.curing && hasPath(curingPath) && (
        <div className="siteButtons">
          <LinkButton onClick={() => go(curingPath, "All", d.id, d.projectId)}>{t("Open the curing days")}</LinkButton>
        </div>
      )}
    </DeskSection>
  </section>
);
