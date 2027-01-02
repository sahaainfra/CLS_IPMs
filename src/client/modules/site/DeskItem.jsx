// One work item: what it is, how far it is, its drawings, its history, and what
// this person can do with it now. The server says which actions there are.
import { lazy, Suspense, useState } from "react";
import {
  CalendarDays,
  ClipboardCheck,
  ClipboardList,
  Boxes,
  History,
  MessageSquare,
  Plus,
  Ruler,
  TriangleAlert,
} from "lucide-react";
import { permitCodes } from "../../../shared/hse";
import { permitsPath, requestOf, requestPath } from "../../../shared/hsePermits";
import { evidenceKinds, itemPriorities, itemType } from "../../../shared/site";
import {
  actionWords,
  blockerKinds,
  planningPath,
} from "../../../shared/siteDesk";
import { hindrancePath } from "../../../shared/siteHindrance";
import { fullDate } from "../../../shared/longDate";
import { Overlay } from "../../platform/shell/ShellParts";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { DrawingRefChips } from "../../platform/workdesk/DrawingRefPicker";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { AskMaterial } from "./AskMaterial";
import { AssignWork, DeskAction, plainAction } from "./DeskAction";
import { ItemRequests, ReceiveMaterial } from "./RequestsTab";
import { SiteProtocol } from "./SiteProtocol";
import {
  clock,
  Facts,
  ItemState,
  quantity,
  rupees,
  shortDay,
  useEntry,
} from "./deskParts";
// The part of Safety comes only with the work that it is for.
const WorkSafety = lazy(() => import("../hse/WorkSafety").then((m) => ({ default: m.WorkSafety })));
// The step that moves the work on stands first.
const order = [
  "close",
  "start",
  "progress",
  "submit",
  "accept",
  "unblock",
  "resume",
  "return",
  "comment",
  "block",
  "help",
  "hold",
  "delegate",
  "reject",
];
const first = (row) =>
  row.state === "WORKING" && row.planned !== null
    ? "progress"
    : row.state === "WORKING"
      ? "submit"
      : order.find((a) => row.actions.includes(a));
export function useItem(id, version) {
  return useServerData(!!id, "site/desk/" + id, "", undefined, version, true);
}
export function DeskItem({ actor, d, phone, go, refresh, t }) {
  const [doing, act] = useState(""),
    [photo, look] = useState(null),
    [told, tell] = useState(""),
    [taking, take] = useState(null),
    // The form of the request comes with the item: it opens without signal too.
    form = useServerData(
      d.canAsk,
      "site/desk/" + d.id + "/requisition",
      "",
      undefined,
      String(d.version) + d.requests.length,
      true,
    ).data,
    waits = d.requests.flatMap((r) =>
      r.slips
        .filter((x) => x.canReceive)
        .map((slip) => ({ slip, request: { ...r, item: d } })),
    ),
    { busy, save, error } = useEntry(actor, t),
    main = first(d),
    actions = [
      ...(main && d.actions.includes(main) ? [main] : []),
      ...order.filter((a) => a !== main && d.actions.includes(a)),
    ];
  const done = (answer) => {
    act("");
    take(null);
    tell(
      answer.conflict
        ? "The server holds another version. Pick the one to keep."
        : answer.queued
          ? "Saved on this phone. It goes when there is signal."
          : answer.result?.concrete?.length
            ? "The concrete request is a draft at the batching plant. Add the time and send it there."
          : answer.result?.measuredNow?.written
            ? "Written in the daily measurement too"
            : (answer.result?.measuredNow?.reason ?? ""),
    );
    refresh();
  };
  const press = (action) =>
    plainAction(action)
      ? save(
          {
            path: "site/desk",
            method: "POST",
            record: "desk/" + d.id + "/" + action,
            name: d.reference + " · " + t(actionWords[action]),
            projectId: d.projectId,
            body: { id: d.id, version: d.version, action },
          },
          done,
        )
      : act(action);
  const buttons = actions.map((a, i) => (
    <button
      key={a}
      type="button"
      className={i || a === "comment" || waits.length ? undefined : "primary"}
      disabled={busy}
      onClick={() => press(a)}
    >
      {t(actionWords[a])}
    </button>
  ));
  // Material that stands at the work front comes before everything else.
  if (waits.length)
    buttons.unshift(
      <button
        key="receive"
        type="button"
        className="primary"
        onClick={() => take(waits[0])}
      >
        {t("Receive")} {waits[0].slip.reference}
      </button>,
    );
  if (d.canAsk)
    buttons.push(
      <button key="material" type="button" onClick={() => act("material")}>
        <Boxes size={15} aria-hidden="true" />
        {t("Ask for material")}
      </button>,
    );
  if (d.pages.raiseRfi && !["CLOSED", "REJECTED"].includes(d.state))
    buttons.push(
      <button
        key="rfi"
        type="button"
        onClick={() =>
          go("/qa/inspection-requests/new", "All", "", d.projectId, {
            q: "work." + d.id + (d.day ? "." + d.day : ""),
          })
        }
      >
        <ClipboardCheck size={15} aria-hidden="true" />
        {t("Raise RFI")}
      </button>,
    );
  if (d.canCreate)
    buttons.push(
      <button key="follow" type="button" onClick={() => act("follow")}>
        {/* On a phone two buttons share the bar and the words need the width. */}
        {!phone && <Plus size={15} aria-hidden="true" />}
        {t("Assign follow-up")}
      </button>,
    );
  const by = d.blockedBy;
  return (
    <>
      <div className="siteList siteScroll" data-item={d.reference}>
        <section className="siteCard">
          <DeskSection
            title={d.reference}
            icon={ClipboardList}
            summary={t(d.kind === "PLAN" ? "Planned work" : "Task")}
          >
            <div className="siteHead">
              <h3>{d.title}</h3>
              <ItemState row={d} t={t} />
            </div>
            {d.detail && <p className="siteNote">{d.detail}</p>}
            {d.state === "BLOCKED" && by && (
              <p className="siteWarn" role="note">
                <b>
                  {by.kind ? t(blockerKinds[by.kind] ?? "Other") : t("Blocked")}
                </b>
                {[by.number, by.note].filter(Boolean).map((x) => " · " + x)}
                {d.blockerLink && (
                  <button
                    type="button"
                    onClick={() => {
                      location.hash = "#" + d.blockerLink;
                    }}
                  >
                    {t("Open")}
                  </button>
                )}
                {d.pages.hindrance && !d.hindrance && (
                  <button
                    type="button"
                    onClick={() => go(hindrancePath, "All", "", d.projectId, { q: "new:" + d.id })}
                  >
                    <TriangleAlert size={15} aria-hidden="true" />
                    {t("Raise hindrance")}
                  </button>
                )}
              </p>
            )}
            {d.hindrance && (
              <p className="siteWarn" role="note" data-hindrance={d.hindrance.reference}>
                <b>{t("Hindrance")}</b> · {d.hindrance.reference}
                <button
                  type="button"
                  onClick={() => go(hindrancePath, "All", d.hindrance.id, d.projectId)}
                >
                  {t("Open")}
                </button>
              </p>
            )}
            {d.permit && !d.permit.pass && (
              <p className="siteWarn permitHold" role="note" data-hold={d.permit.missing.join(" ")}>
                <b>{t("Held: no active permit")}</b> ·{" "}
                {d.permit.missing.map((code) => t(permitCodes[code])).join(", ")}
                {d.permit.onWay && " · " + d.permit.onWay.reference + " · " + t(d.permit.onWay.word)}
                {d.permit.onWay
                  ? d.permit.canSee && (
                      <button type="button" onClick={() => go(permitsPath, "All", d.permit.onWay.id, d.projectId)}>
                        {t("Open permit")}
                      </button>
                    )
                  : d.permit.canAsk && (
                      <button type="button" onClick={() => go(requestPath, "All", "", d.projectId, { q: requestOf("w", d.id, d.permit.missing[0]) })}>
                        {t("Request permit")}
                      </button>
                    )}
              </p>
            )}
            {d.drawingRefs.length > 0 && (
              <DrawingRefChips refs={d.drawingRefs} actor={actor} />
            )}
            <Facts
              rows={[
                [
                  t("WBS code"),
                  [d.wbsCode, d.activity?.title].filter(Boolean).join(" · "),
                ],
                [t("Place"), d.location],
                [
                  t("Height or depth"),
                  [d.height && quantity(d.height, "m"), d.depth && quantity(d.depth, "m") + " " + t("deep")].filter(Boolean).join(" · "),
                ],
                [t("Cranes"), d.machines.join(", ")],
                [t("Work order"), d.order?.reference],
                [
                  t("Supervisor and foreman"),
                  [d.supervisor?.name, d.foreman].filter(Boolean).join(" · "),
                ],
                [
                  t("Crew"),
                  d.crewWord && (
                    <span
                      data-tone={d.crewWord === "Short" ? "bad" : undefined}
                    >
                      {d.crew} / {d.crewNeeded} · {t(d.crewWord)}
                    </span>
                  ),
                ],
                [
                  t("Done") +
                    (d.lastActual ? " · " + shortDay(d.lastActual) : ""),
                  d.planned !== null &&
                    quantity(d.actual ?? 0, d.unit) +
                      " / " +
                      quantity(d.planned, d.unit),
                ],
                [
                  t("Labour cost"),
                  d.figures && d.figures.labourPaise !== null
                    ? rupees(d.figures.labourPaise)
                    : null,
                ],
                [
                  t("Material against plan"),
                  d.figures && d.figures.materialPaise !== null
                    ? rupees(d.figures.materialPaise)
                    : null,
                ],
                [
                  t("Daily measurement"),
                  d.measured &&
                    d.measured.reference +
                      " · " +
                      quantity(d.measured.quantity_milli, d.unit) +
                      (d.measured.waiting
                        ? " · " +
                          t(d.measured.waiting.word) +
                          (d.measured.waiting.reference
                            ? " " + d.measured.waiting.reference
                            : "")
                        : ""),
                ],
                [t("With"), d.holder.name],
                [t("Work of"), d.owner.name],
                [t("Checked by"), d.reviewer?.name],
                [
                  t("Delegated"),
                  d.delegatedFrom &&
                    d.delegatedFrom.name +
                      " → " +
                      d.holder.name +
                      " · " +
                      t("Until") +
                      " " +
                      fullDate(d.delegateUntil),
                ],
                [
                  t("Due"),
                  fullDate(d.due) + (d.dueTime ? ", " + d.dueTime : ""),
                ],
                [
                  t("Proof needed"),
                  d.evidence !== "NONE" && t(evidenceKinds[d.evidence]),
                ],
                [
                  t("Priority"),
                  d.priority !== "NORMAL" && t(itemPriorities[d.priority]),
                ],
              ].map(([k, v]) => [k, v || null])}
            />
            {told && (
              <p className="siteNote" role="status">
                {t(told)}
              </p>
            )}
            {error}
            {!phone && buttons.length > 0 && (
              <div className="siteButtons">{buttons}</div>
            )}
            {d.kind === "PLAN" && (
              <div className="siteButtons">
                <button
                  type="button"
                  onClick={() => go(planningPath, "All", d.id, d.projectId)}
                >
                  <Ruler size={15} aria-hidden="true" />
                  {t("Drawing and materials")}
                </button>
                {d.pages.labour && (
                  <button
                    type="button"
                    onClick={() => go("/site/labour", "All", "", d.projectId)}
                  >
                    <CalendarDays size={15} aria-hidden="true" />
                    {t("Daily labour")}
                  </button>
                )}
                {d.pages.measure && (
                  <button
                    type="button"
                    onClick={() => go("/site/measure", "All", "", d.projectId)}
                  >
                    <Ruler size={15} aria-hidden="true" />
                    {t("Daily measurement")}
                  </button>
                )}
              </div>
            )}
          </DeskSection>
        </section>
        {d.pages.safety && !["CLOSED", "REJECTED"].includes(d.state) && (
          <Suspense fallback={null}>
            <WorkSafety {...{ actor, go }} projectId={d.projectId} workItemId={d.id} version={d.version} />
          </Suspense>
        )}
        <ItemRequests
          {...{ actor, d, look, t }}
          receive={(slip, r) => take({ slip, request: { ...r, item: d } })}
        />
        <SiteProtocol
          key={d.version}
          {...{ actor }}
          docType={itemType}
          docId={d.id}
          projectId={d.projectId}
          quiet
          thread={<ItemThread {...{ d, look, t }} write={() => act("comment")} />}
        />
        <section className="siteCard">
          <DeskSection
            title={t("History")}
            icon={History}
            count={d.history.length}
          >
            <ol className="siteSteps">
              {[...d.history].reverse().map((e) => (
                <li key={e.id} data-step={e.action}>
                  <p>
                    <b>{t(actionWords[e.action] ?? e.action)}</b>
                    {e.actual !== null && " · " + quantity(e.actual, d.unit)}
                    {e.action === "assign" || e.action === "delegate"
                      ? " → " + e.holder
                      : ""}
                  </p>
                  <small>
                    {shortDay(e.madeAt ?? e.at)} {clock(e.madeAt ?? e.at)} ·{" "}
                    {e.actor}
                    {e.offline && " · " + t("Without signal")}
                    {e.proof && " · " + e.proof}
                  </small>
                  {e.note && (
                    <p>
                      {e.action === "comment" && (
                        <MessageSquare size={14} aria-hidden="true" />
                      )}{" "}
                      {e.note}
                    </p>
                  )}
                  {e.photoIds.some((id) => d.photos[id]?.small) && (
                    <div className="sitePhotos">
                      {e.photoIds
                        .filter((id) => d.photos[id]?.small)
                        .map((id, i) => (
                          <button
                            key={id}
                            type="button"
                            aria-label={t("Photo") + " " + (i + 1)}
                            onClick={() => look(d.photos[id])}
                          >
                            <img src={d.photos[id].small} alt="" />
                          </button>
                        ))}
                    </div>
                  )}
                </li>
              ))}
            </ol>
          </DeskSection>
        </section>
      </div>
      {phone && <PhoneActionBar t={t}>{buttons}</PhoneActionBar>}
      {photo && (
        <Overlay title={photo.by} close={() => look(null)} t={t}>
          <img className="siteLarge" src={photo.large} alt={t("Photo")} />
          <p className="siteNote">
            {photo.by}
            {photo.takenAt &&
              " · " + shortDay(photo.takenAt) + " " + clock(photo.takenAt)}
          </p>
        </Overlay>
      )}
      {taking && (
        <ReceiveMaterial
          {...{ actor, done, t }}
          {...taking}
          close={() => take(null)}
        />
      )}
      {doing === "material" ? (
        <AskMaterial
          {...{ actor, done, t }}
          itemId={d.id}
          form={form ?? null}
          close={() => act("")}
        />
      ) : doing === "follow" ? (
        <AssignWork
          {...{ actor, t }}
          projects={[{ code: d.projectId, name: d.projectId }]}
          project={d.projectId}
          from={d}
          close={() => act("")}
          done={done}
        />
      ) : (
        doing && (
          <DeskAction
            {...{ actor, t, done }}
            item={d}
            action={doing}
            close={() => act("")}
          />
        )
      )}
    </>
  );
}
// The words on a work item stand in its own history, with their photos.
function ItemThread({ d, look, write, t }) {
  const said = d.history.filter((e) => e.action === "comment");
  return (
    <div className="recordThread">
      {said.length ? (
        <ol>
          {said.map((e) => (
            <li key={e.id}>
              <b>{e.actor}</b>
              <small>
                {shortDay(e.madeAt ?? e.at)} {clock(e.madeAt ?? e.at)}
                {e.offline && " · " + t("Without signal")}
              </small>
              <p>{e.note}</p>
              {e.photoIds.some((id) => d.photos[id]?.small) && (
                <div className="sitePhotos">
                  {e.photoIds
                    .filter((id) => d.photos[id]?.small)
                    .map((id, i) => (
                      <button
                        key={id}
                        type="button"
                        aria-label={t("Photo") + " " + (i + 1)}
                        onClick={() => look(d.photos[id])}
                      >
                        <img src={d.photos[id].small} alt="" />
                      </button>
                    ))}
                </div>
              )}
            </li>
          ))}
        </ol>
      ) : (
        <p className="threadNote">{t("No comments yet")}</p>
      )}
      {d.actions.includes("comment") && (
        <div className="siteButtons">
          <button type="button" onClick={write}>
            <MessageSquare size={15} aria-hidden="true" />
            {t("Comment")}
          </button>
        </div>
      )}
    </div>
  );
}
export const ItemWait = ({ error, t }) =>
  error ? (
    <ApiState error={error} t={t} />
  ) : (
    <p role="status">{t("Loading")}</p>
  );
