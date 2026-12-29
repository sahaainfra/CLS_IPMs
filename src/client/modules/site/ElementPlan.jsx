// One piece of work: the drawing in use first, its elements to pick, and what the
// picked ones need. A tap changes the totals at once, from the lines that came
// with the page. The picks are saved a moment later, also without signal. The
// server works the totals out again before anything is asked for.
import { useEffect, useRef, useState } from "react";
import {
  Boxes,
  Check,
  FileText,
  Layers,
  Link2,
  Send,
  ShieldCheck,
  Truck,
} from "lucide-react";
import { deskPath, sumUp } from "../../../shared/siteDesk";
import { fullDate } from "../../../shared/longDate";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection, DeskTabs } from "../../platform/workdesk/DeskParts";
import { DrawingFile } from "../../platform/workdesk/DrawingFile";
import { PageHeader } from "../../platform/workdesk/PageHeader";
import { useSend } from "../proc/parts";
import { PurposeStates } from "../qa/PurposeStates";
import { AskMaterial } from "./AskMaterial";
import { ItemWait } from "./DeskItem";
import { amount, Facts, quantity, revisionName, SiteQueue } from "./deskParts";
import { saveEntry } from "./offline";
const views = {
  plan: "Plan",
  materials: "Materials",
  rfi: "RFI",
  requests: "Requests",
  concrete: "Concrete",
};
// The bar of a material has its short name; the whole one stands under it.
const nameOf = (g) => g.grade || g.material;
const Whole = ({ g }) => (
  <p className="siteNote">
    {[g.material, g.grade, g.itemCode].filter(Boolean).join(" · ")}
  </p>
);
export function ElementPlan({ actor, id, day, go, back, hasPath, t }) {
  const [version, bump] = useState(0),
    { data, error } = useServerData(
      true,
      "site/needs",
      "",
      { workItemId: id, ...(day && { day }) },
      String(version),
      true,
    );
  if (!data)
    return (
      <div className="sitePage">
        <PageHeader
          title={t("Daily planning")}
          parent={t("Site work")}
          glyph={<Layers />}
          t={t}
          back={back}
        />
        <ItemWait error={error} t={t} />
      </div>
    );
  return (
    <Plan
      key={
        data.selection.projectId +
        data.selection.day +
        data.selection.drawings.map((d) => d.revisionId).join()
      }
      {...{ actor, data, go, back, hasPath, t }}
      refresh={() => bump((n) => n + 1)}
    />
  );
}
function Plan({ actor, data, go, back, hasPath, refresh, t }) {
  const { selection: s, elements, lines } = data,
    [view, show] = useState("plan"),
    [picks, pick] = useState(data.picks),
    [told, tell] = useState(""),
    [shown, open] = useState(0),
    [asking, ask] = useState(false),
    saved = useRef(s.version),
    timer = useRef(null),
    waiting = useRef(null),
    chain = useRef(Promise.resolve()),
    ids = new Set(elements.map((e) => e.id)),
    known = picks.filter((x) => ids.has(x)),
    totals = sumUp(lines, known),
    drawing = s.drawings[shown];
  // Saved picks come back with a new version.
  useEffect(() => {
    saved.current = s.version;
  }, [s.version]);
  // One save after the other, each with the version that the last one gave, and
  // always with the newest picks.
  const savePicks = async () => {
    const next = waiting.current;
    if (!next) return;
    waiting.current = null;
    try {
      const answer = await saveEntry(actor, {
        path: "site/selection",
        method: "PUT",
        record: ["selection", s.workItemId, s.day, s.shift].join("/"),
        name: s.reference + " · " + t("Elements"),
        projectId: s.projectId,
        body: {
          workItemId: s.workItemId,
          day: s.day,
          shift: s.shift,
          version: saved.current,
          revisionId: next.length
            ? s.drawings.find((d) => d.revisionId)?.revisionId
            : undefined,
          elements: next,
          // For the person, when the server holds other picks.
          codes: next.map((x) => elements.find((e) => e.id === x)?.code ?? x),
        },
      });
      if (answer.queued)
        tell("Saved on this phone. It goes when there is signal.");
      else saved.current = answer.result.version;
    } catch (e) {
      tell(
        e.conflict
          ? "The server holds another version. Pick the one to keep."
          : e.message,
      );
      if (!e.conflict) refresh();
    }
  };
  const flush = () => {
    clearTimeout(timer.current);
    chain.current = chain.current.then(savePicks);
  };
  useEffect(() => {
    scrollTo(0, 0);
  }, []);
  const last = useRef(flush);
  last.current = flush;
  // Who leaves the page at once keeps the picks too.
  useEffect(() => () => last.current(), []);
  function change(next) {
    pick(next);
    tell("");
    waiting.current = next;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => last.current(), 500);
  }
  const toggle = (e) =>
      change(
        known.includes(e.id)
          ? known.filter((x) => x !== e.id)
          : [...known, e.id],
      ),
    bare = elements.filter((e) => known.includes(e.id) && !e.ready),
    store = totals.filter((g) => g.kind === "STORE"),
    concrete = totals.filter((g) => g.kind === "CONCRETE"),
    codeOf = (l) => l.elementCode;
  return (
    <div className="sitePage" data-plan={s.reference}>
      <PageHeader
        title={s.reference}
        parent={t("Daily planning")}
        glyph={<Layers />}
        t={t}
        back={back}
        primary={
          hasPath(deskPath) ? (
            <button
              type="button"
              className="siteView"
              onClick={() => go(deskPath, "All", s.workItemId, s.projectId)}
            >
              {t("Work item")}
            </button>
          ) : null
        }
      />
      <SiteQueue actor={actor} project={s.projectId} />
      <DeskTabs label={t("Daily planning")}>
        {Object.entries(views)
          .filter(([k]) => k !== "rfi" || hasPath("/qa/inspection-requests"))
          .map(([k, label]) => (
            <button
              key={k}
              type="button"
              aria-pressed={view === k}
              data-view={k}
              onClick={() => show(k)}
            >
              {t(label)}
            </button>
          ))}
      </DeskTabs>
      <section className="siteCard sitePicked">
        <div className="siteHead">
          <h3>
            {s.title}
            <small>
              {[fullDate(s.day), s.location, s.wbsCode]
                .filter(Boolean)
                .join(" · ")}
            </small>
          </h3>
          <span className="siteState" data-picked={known.length}>
            {t("Picked")} {known.length}
          </span>
        </div>
        {view === "plan" && drawing && !drawing.restricted && (
          <>
            {s.drawings.length > 1 && (
              <DeskTabs label={t("Drawings")}>
                {s.drawings.map((d, n) => (
                  <button
                    key={d.drawingId}
                    type="button"
                    aria-pressed={n === shown}
                    onClick={() => open(n)}
                  >
                    {d.revision
                      ? revisionName(d)
                      : (d.drawingNo ?? t("Drawing"))}
                  </button>
                ))}
              </DeskTabs>
            )}
            <div className="siteDrawing" data-drawing={drawing.drawingNo}>
              <p>
                <FileText size={16} aria-hidden="true" />{" "}
                <b>
                  {drawing.revision ? revisionName(drawing) : drawing.drawingNo}
                </b>{" "}
                {!drawing.revisionId && (
                  <span className="siteState" data-tone="bad">
                    {t(drawing.status)}
                  </span>
                )}
              </p>
              {drawing.changed && drawing.revisionId && (
                <p className="siteWarn" role="note">
                  {t("The work was given with")}{" "}
                  {revisionName({
                    drawingNo: drawing.drawingNo,
                    revision: drawing.plannedRevision,
                  })}
                </p>
              )}
              {drawing.revisionId && (
                <DrawingFile actor={actor} revisionId={drawing.revisionId} />
              )}
            </div>
          </>
        )}
        {elements.length > 0 && (
          <>
            <div
              className="siteElements"
              role="group"
              aria-label={t("Elements")}
            >
              {elements.map((e) => (
                <button
                  key={e.id}
                  type="button"
                  aria-pressed={known.includes(e.id)}
                  data-element={e.code}
                  title={e.name}
                  onClick={() => toggle(e)}
                >
                  {known.includes(e.id) && (
                    <Check size={14} aria-hidden="true" />
                  )}
                  {e.code}
                </button>
              ))}
            </div>
            <div className="siteButtons">
              <button
                type="button"
                disabled={known.length === elements.length}
                onClick={() => change(elements.map((e) => e.id))}
              >
                {t("Pick all")}
              </button>
              <button
                type="button"
                disabled={!known.length}
                onClick={() => change([])}
              >
                {t("Clear")}
              </button>
            </div>
          </>
        )}
        {s.missing.map((m) => (
          <p key={m} className="siteWarn" role="note">
            {t(m)}
          </p>
        ))}
        {s.stale.length > 0 && known.length > 0 && (
          <p className="siteWarn" role="note">
            {s.stale.map((x) => t(x)).join(". ")}.{" "}
            <button type="button" onClick={() => change([...known])}>
              {t("Keep these picks")}
            </button>
          </p>
        )}
        {told && (
          <p className="siteNote" role="status">
            {t(told)}
          </p>
        )}
      </section>
      <div className="siteList">
        {view === "rfi" ? (
          <PurposeStates
            {...{ actor, s, go }}
            canOpen={hasPath("/qa/inspection-requests/new")}
            picks={known}
            before={() => {
              flush();
              return chain.current;
            }}
          />
        ) : (
          <>
            {!data.canSeeQuantities && (
              <p className="siteCard siteNote" role="status">
                {t("The quantities are not open to you")}
              </p>
            )}
            {bare.length > 0 && (
              <Bare
                {...{ bare, s, t }}
                manage={data.canEditQuantities && hasPath("/site/quantities")}
                go={go}
              />
            )}
            {!data.canSeeQuantities ? null : !known.length ? (
              elements.length > 0 && (
                <p className="siteCard siteNote" role="status">
                  {t("Pick an element to see what it needs")}
                </p>
              )
            ) : view === "plan" ? (
              <Needs groups={totals} t={t} title={t("What they need")} />
            ) : view === "materials" ? (
              <Sources groups={totals} t={t} />
            ) : view === "requests" ? (
              <>
                {store.map((g) => (
                  <Request key={g.id} g={g} t={t} />
                ))}
                {!store.length && <Empty t={t} />}
                {data.canAsk && store.length > 0 && (
                  <div className="siteButtons">
                    <button
                      type="button"
                      className="primary"
                      onClick={() => {
                        // The picks are saved first: the request reads them.
                        flush();
                        chain.current.then(() => ask(true));
                      }}
                    >
                      <Send size={15} aria-hidden="true" />
                      {t("Look at the request")}
                    </button>
                  </div>
                )}
                <p className="siteCard siteNote">
                  {t(
                    data.sources.requests
                      ? "Nothing is asked for from here until you confirm it."
                      : "No request is linked to these elements yet",
                  )}
                </p>
              </>
            ) : (
              <>
                {concrete.map((g) => (
                  <Concrete key={g.id} g={g} codeOf={codeOf} t={t} />
                ))}
                {!concrete.length && <Empty t={t} />}
                {!data.sources.inspections && concrete.length > 0 && (
                  <p className="siteCard siteNote">
                    {t(
                      "Concrete waits for the inspection of each element. The page of the inspections is not there yet.",
                    )}
                  </p>
                )}
              </>
            )}
          </>
        )}
      </div>
      {asking && (
        <AskMaterial
          {...{ actor, t }}
          itemId={s.workItemId}
          day={s.day}
          close={() => ask(false)}
          done={(answer) => {
            ask(false);
            if (answer.queued)
              tell("Saved on this phone. It goes when there is signal.");
            else if (answer.conflict)
              tell("The server holds another version. Pick the one to keep.");
            else {
              tell("The request is sent");
              refresh();
            }
          }}
        />
      )}
    </div>
  );
}
const Empty = ({ t }) => (
  <p className="siteCard siteNote" role="status">
    {t("Nothing here for these elements")}
  </p>
);
// Elements without approved quantities: the person who has them is asked, once.
function Bare({ bare, s, manage, go, t }) {
  const { busy, send, error } = useSend("site/", t),
    [asked, add] = useState([]);
  return (
    <section className="siteCard">
      <DeskSection
        title={t("Without approved quantities")}
        icon={Link2}
        count={bare.length}
      >
        <ul className="siteChanges">
          {bare.map((e) => (
            <li key={e.id} data-bare={e.code}>
              <span>
                <b>{e.code}</b>
                <small>{revisionName(e)}</small>
              </span>
              {manage ? (
                <button
                  type="button"
                  onClick={() =>
                    go("/site/quantities", "All", "", s.projectId, {
                      q: e.revisionId,
                    })
                  }
                >
                  {t("Enter quantities")}
                </button>
              ) : e.asked || asked.includes(e.id) ? (
                <span className="siteState">{t("Asked")}</span>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    send(
                      "needs/ask",
                      "POST",
                      { workItemId: s.workItemId, day: s.day, elementId: e.id },
                      () => add((list) => [...list, e.id]),
                    )
                  }
                >
                  {t("Ask the Quantity Surveyor")}
                </button>
              )}
            </li>
          ))}
        </ul>
        {error}
      </DeskSection>
    </section>
  );
}
// Element by element, three materials in a table, so that a phone holds it.
function Needs({ groups, title, t }) {
  const parts = [];
  for (let i = 0; i < groups.length; i += 3) parts.push(groups.slice(i, i + 3));
  if (!groups.length) return null;
  return (
    <section className="siteCard">
      <DeskSection title={title} icon={Boxes} count={groups.length}>
        {parts.map((part, n) => (
          <table className="siteSums" key={n}>
            <thead>
              <tr>
                <th>{t("Element")}</th>
                {part.map((g) => (
                  <th key={g.id} className="num">
                    {g.grade || g.material}
                    <small>{g.unit}</small>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[
                ...new Map(
                  part.flatMap((g) =>
                    g.lines.map((l) => [l.elementId, l.elementCode]),
                  ),
                ),
              ].map(([element, code]) => (
                <tr key={element} data-line={code}>
                  <th scope="row">{code}</th>
                  {part.map((g) => (
                    <td key={g.id} className="num">
                      {amount(
                        g.lines.find((l) => l.elementId === element)?.milli,
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">{t("Total")}</th>
                {part.map((g) => (
                  <td key={g.id} className="num" data-total={g.id}>
                    {amount(g.gross)}
                  </td>
                ))}
              </tr>
            </tfoot>
          </table>
        ))}
        <p className="siteNote">
          {t(
            "Planned quantities from approved sheets. They are no measurement.",
          )}
        </p>
      </DeskSection>
    </section>
  );
}
function Sources({ groups, t }) {
  return (
    <>
      {groups.map((g) => (
        <section className="siteCard" key={g.id}>
          <DeskSection title={nameOf(g)} icon={Boxes} count={g.lines.length}>
            <Whole g={g} />
            <Facts rows={[[t("Total"), quantity(g.gross, g.unit)]]} />
            <ul className="siteChanges">
              {g.lines.map((l) => (
                <li key={l.key} data-source={l.elementCode}>
                  <span>
                    <b>{l.elementCode}</b>
                    <small>
                      {[l.wbsCode, revisionName(l), l.sheet, l.basis, l.note]
                        .filter(Boolean)
                        .join(" · ")}
                    </small>
                    <small>
                      {t("Approved")} {l.approver} · {fullDate(l.approvedAt)}
                      {l.itemCode && " · " + l.itemCode}
                    </small>
                    {l.gaps.map((x) => (
                      <small key={x} className="siteGap">
                        {t(x)}
                      </small>
                    ))}
                  </span>
                  <span className="siteMove">
                    <b>{quantity(l.milli, l.unit)}</b>
                  </span>
                </li>
              ))}
            </ul>
          </DeskSection>
        </section>
      ))}
    </>
  );
}
function Request({ g, t }) {
  return (
    <section className="siteCard" data-request={g.material}>
      <DeskSection title={nameOf(g)} icon={Send}>
        <Whole g={g} />
        <Facts
          rows={[
            [t("Needed in all"), quantity(g.gross, g.unit)],
            [t("Issued less returned"), quantity(g.supplied, g.unit)],
            [t("Asked for, still to come"), quantity(g.open, g.unit)],
            g.over ? [t("More than needed"), quantity(g.over, g.unit)] : [""],
            [
              t("Left to ask for"),
              <b key="rest" data-rest>
                {quantity(g.remaining, g.unit)}
              </b>,
            ],
          ]}
        />
        {g.excluded > 0 && (
          <p className="siteWarn" role="note">
            {t("Lines left out")} {g.excluded}:{" "}
            {[...new Set(g.lines.flatMap((l) => l.gaps))]
              .map((x) => t(x))
              .join(". ")}
          </p>
        )}
        <table className="siteSums">
          <thead>
            <tr>
              <th>{t("Element")}</th>
              <th>{t("WBS code")}</th>
              <th className="num">{g.unit}</th>
            </tr>
          </thead>
          <tbody>
            {g.lines.map((l) => (
              <tr key={l.key}>
                <th scope="row">{l.elementCode}</th>
                <td>{l.wbsCode}</td>
                <td className="num">
                  {l.gaps.length ? "—" : amount(l.remaining)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </DeskSection>
    </section>
  );
}
function Concrete({ g, codeOf, t }) {
  return (
    <section className="siteCard" data-concrete={g.grade}>
      <DeskSection title={nameOf(g)} icon={Truck}>
        <Whole g={g} />
        <Facts
          rows={[
            [t("Planned"), quantity(g.gross, g.unit)],
            [t("Can be asked for"), quantity(g.eligible, g.unit)],
            [t("Held back"), quantity(g.blocked, g.unit)],
          ]}
        />
        <ul className="siteChanges">
          {g.lines.map((l) => (
            <li key={l.key} data-clear={codeOf(l)}>
              <span>
                <b>
                  <ShieldCheck size={15} aria-hidden="true" /> {codeOf(l)} ·{" "}
                  {quantity(l.milli, l.unit)}
                </b>
                <small>
                  {[l.wbsCode, t(l.clearance.reason), l.clearance.responsible]
                    .filter(Boolean)
                    .join(" · ")}
                </small>
              </span>
              <span
                className="siteState"
                data-tone={l.clearance.cleared ? "good" : "bad"}
              >
                {t(l.clearance.word)}
              </span>
            </li>
          ))}
        </ul>
      </DeskSection>
    </section>
  );
}
