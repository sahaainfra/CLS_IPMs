// What the work desk asked Stores for: where each requisition stands, its five steps
// with names and times, and the material that this person takes over at the work
// front. Everything here is read from Stores.
import { useState } from "react";
import { Boxes, Check, PackageCheck } from "lucide-react";
import { requestStands, requestSteps } from "../../../shared/siteRequisitions";
import { fullDate } from "../../../shared/longDate";
import { PhotoField } from "../../platform/forms/capture";
import { Overlay } from "../../platform/shell/ShellParts";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection, DeskTabs } from "../../platform/workdesk/DeskParts";
import { RecordThread } from "../../platform/workdesk/RecordThread";
import { ItemWait } from "./DeskItem";
import {
  clock,
  Facts,
  quantity,
  rupees,
  shortDay,
  useEntry,
} from "./deskParts";
import "./requests.css";
const toneOf = (stand) =>
  ({ BLOCKED: "bad", STOPPED: "bad", RECEIVED: "good" })[stand];
const Stand = ({ r, t }) => (
  <span className="siteState" data-tone={toneOf(r.stand)} data-stand={r.stand}>
    {r.waitingWith.length
      ? t("Waiting with") + " " + r.waitingWith.join(", ")
      : t(r.word)}
  </span>
);
// The first step that is not done is the one that waits.
export function Steps({ steps, stopped, t }) {
  const next = stopped ? -1 : steps.findIndex((s) => !s.done);
  return (
    <ol className="askSteps" aria-label={t("Steps")}>
      {steps.map((s, i) => (
        <li
          key={s.key}
          data-step={s.key}
          data-done={s.done || undefined}
          aria-current={i === next ? "step" : undefined}
        >
          <span className="askDot" aria-hidden="true">
            {s.done ? <Check size={12} /> : i + 1}
          </span>
          <b>{t(s.word ?? requestSteps[s.key])}</b>
          <small>
            {s.part && t("In part") + (s.by || s.at ? " · " : "")}
            {s.by}
            {s.at && (s.by ? " · " : "") + shortDay(s.at) + " " + clock(s.at)}
            {!s.done && i === next && t("Waits")}
          </small>
        </li>
      ))}
    </ol>
  );
}
// What was said about a requisition, opened under its card.
function RequestThread({ actor, r, t }) {
  const [open, show] = useState(false);
  return (
    <>
      <button type="button" aria-expanded={open} onClick={() => show(!open)}>
        {t("Thread")}
      </button>
      {open && (
        <span className="askThread">
          <RecordThread
            actor={actor}
            projectId={r.projectId}
            entityType="inv_requisitions"
            entityId={r.id}
          />
        </span>
      )}
    </>
  );
}
export function RequestCard({ actor, r, open, receive, look, t }) {
  return (
    <article className="askCard" data-request={r.reference}>
      <div className="siteHead">
        <h3>
          {r.reference}
          <small>
            {[
              open && r.item?.reference,
              open && r.item?.title,
              !open && r.purpose,
            ]
              .filter(Boolean)
              .join(" · ")}
          </small>
        </h3>
        <Stand r={r} t={t} />
      </div>
      <ul className="askLines">
        {r.lines.map((l) => (
          <li key={l.id}>
            <span>
              <b>{l.item}</b>
              <small>
                {l.wbsCode}
                {l.parts.length > 0 &&
                  " · " +
                    l.parts
                      .map(
                        (p) => p.elementCode + " " + quantity(p.milli, p.unit),
                      )
                      .join(", ")}
              </small>
              {l.blocked && r.stand === "BLOCKED" && (
                <small className="siteGap">{t(l.gateWords)}</small>
              )}
            </span>
            <b>{quantity(l.quantityMilli, l.unit)}</b>
          </li>
        ))}
      </ul>
      {r.stand === "BLOCKED" && r.ask && (
        <p className="siteWarn" role="note">
          {t("Ask for a budget revision")}: {r.ask}
        </p>
      )}
      <Steps steps={r.steps} stopped={r.stand === "STOPPED"} t={t} />
      {r.slips.map((d) => (
        <div key={d.id} className="askSlip" data-slip={d.reference}>
          <span>
            <b>{d.reference}</b>
            <small>
              {d.lines
                .map(
                  (l) =>
                    l.item +
                    " " +
                    quantity(l.quantityMilli, l.unit) +
                    (l.returnedMilli
                      ? " · " +
                        t("Returned") +
                        " " +
                        quantity(l.returnedMilli, l.unit)
                      : ""),
                )
                .join(", ")}
            </small>
            <small>
              {d.receivedAt
                ? t("Received") +
                  " · " +
                  d.receivedBy +
                  " · " +
                  shortDay(d.receivedAt) +
                  " " +
                  clock(d.receivedAt)
                : t("Not received yet")}
            </small>
          </span>
          {d.photos.map((p, i) => (
            <button
              key={p.id}
              type="button"
              className="askPhoto"
              onClick={() => look?.(p)}
            >
              {t("Photo")} {i + 1}
            </button>
          ))}
          {d.canReceive && (
            <button
              type="button"
              className="primary"
              onClick={() => receive(d, r)}
            >
              {t("Receive")}
            </button>
          )}
        </div>
      ))}
      <div className="askFoot">
        <small>
          {[
            t("Need by") + " " + fullDate(r.needBy),
            r.store,
            r.amountPaise ? rupees(r.amountPaise) : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </small>
        {open && r.item && (
          <button type="button" onClick={() => open(r)}>
            {t("Work item")}
          </button>
        )}
        {r.link && (
          <button
            type="button"
            onClick={() => {
              location.hash = "#" + r.link;
            }}
          >
            {t("Open in Stores")}
          </button>
        )}
        <RequestThread {...{ actor, r, t }} />
      </div>
    </article>
  );
}
// The material stands at the work front: one photo and one press.
const receiving = "Received at the work front";
export function ReceiveMaterial({ actor, slip, request, close, done, t }) {
  const { busy, save, error } = useEntry(actor, t),
    [photos, keep] = useState([]);
  return (
    <Overlay title={receiving} close={close} t={t}>
      <form
        className="siteForm"
        onSubmit={(e) => {
          e.preventDefault();
          save(
            {
              path: "inv/issues/" + slip.id + "/acknowledge",
              method: "POST",
              record: "issue/" + slip.id,
              name: slip.reference + " · " + t("Received at the work front"),
              projectId: request.projectId,
              photos,
              body: {},
            },
            done,
          );
        }}
      >
        <p>
          <b>{slip.reference}</b> · {request.reference}
          <small>
            {[request.item?.reference, request.item?.title]
              .filter(Boolean)
              .join(" · ")}
          </small>
        </p>
        <Facts
          rows={slip.lines.map((l) => [
            l.item,
            quantity(l.quantityMilli, l.unit),
          ])}
        />
        <div className="sitePhotoPick">
          <PhotoField
            label={t("Photo of the material")}
            context={{ projectId: request.projectId, purpose: "RECEIVER" }}
            language={actor.language}
            receive={(photo) => keep((list) => [...list, photo])}
          />
          {photos.length > 0 && (
            <span>
              {t("Photos")} {photos.length}
              <button type="button" onClick={() => keep([])}>
                {t("Clear")}
              </button>
            </span>
          )}
        </div>
        {!photos.length && (
          <p className="siteNote">{t("Add a photo of the material first")}</p>
        )}
        {error}
        <div className="siteActs">
          <button type="button" onClick={close}>
            {t("Close")}
          </button>
          <button className="primary" disabled={busy || !photos.length}>
            {t("Acknowledge")}
          </button>
        </div>
      </form>
    </Overlay>
  );
}
// Used against allowed, in one word.
export function MaterialUse({ rows, t }) {
  if (!rows.length) return null;
  return (
    <div className="askUse">
      {rows.map((m) => (
        <div key={m.itemId} data-use={m.item}>
          <span>
            <b>{m.item}</b>
            <small>
              {t("Used")} {quantity(m.usedMilli, m.unit)}
              {m.allowedMilli !== null &&
                " · " +
                  t("Allowed") +
                  " " +
                  quantity(m.allowedMilli, m.unit) +
                  " · " +
                  t("Done") +
                  " " +
                  quantity(m.doneMilli, m.workUnit)}
              {m.reason && " · " + t(m.reason)}
            </small>
            {m.overMilli > 0 && (
              <small className="siteGap">
                {t("Too much")} {quantity(m.overMilli, m.unit)}
                {m.overPaise !== null && " · " + rupees(m.overPaise)}
              </small>
            )}
          </span>
          {m.word && (
            <span
              className="siteState"
              data-tone={m.word === "Excess" ? "bad" : "good"}
            >
              {t(m.word)}
            </span>
          )}
        </div>
      ))}
    </div>
  );
}
// The requisitions of the desk, a page of 50 at a time.
export default function RequestsTab({
  actor,
  project,
  version,
  open,
  refresh,
  t,
}) {
  const [state, pick] = useState("open"),
    [offset, move] = useState(0),
    [taking, take] = useState(null),
    { data, error } = useServerData(
      true,
      "site/requisitions",
      "",
      { projectId: project, state, ...(offset && { offset }) },
      version,
      true,
    ),
    count = (k) => data?.counts[k] ?? 0,
    show = (k) => {
      move(0);
      pick(k);
    };
  return (
    <section className="siteCard" data-requests>
      <DeskSection
        title={t("From Stores")}
        icon={Boxes}
        count={data?.total ?? null}
      >
        <DeskTabs label={t("Requests")}>
          {[
            ["open", t("Open")],
            ...Object.entries(requestStands)
              .filter(([k]) => count(k) || k === state)
              .map(([k, label]) => [k, t(label) + " " + count(k)]),
            ["all", t("All")],
          ].map(([k, label]) => (
            <button
              key={k}
              type="button"
              aria-pressed={state === k}
              data-state={k}
              onClick={() => show(k)}
            >
              {label}
            </button>
          ))}
        </DeskTabs>
        {!data ? (
          <ItemWait error={error} t={t} />
        ) : !data.rows.length ? (
          <p className="siteNote" role="status">
            {t("No requisition here")}
          </p>
        ) : (
          data.rows.map((r) => (
            <RequestCard
              key={r.id}
              {...{ actor, r, open, t }}
              receive={(slip, request) => take({ slip, request })}
              look={null}
            />
          ))
        )}
        {data && (offset > 0 || data.total > offset + data.limit) && (
          <div className="siteActs">
            <button
              type="button"
              disabled={!offset}
              onClick={() => move(Math.max(0, offset - data.limit))}
            >
              {t("Previous")}
            </button>
            <button
              type="button"
              disabled={offset + data.limit >= data.total}
              onClick={() => move(offset + data.limit)}
            >
              {t("Next")}
            </button>
          </div>
        )}
      </DeskSection>
      {taking && (
        <ReceiveMaterial
          {...{ actor, t }}
          {...taking}
          close={() => take(null)}
          done={() => {
            take(null);
            refresh();
          }}
        />
      )}
    </section>
  );
}
// On the page of a work item: every requisition, and what of the material is used.
export function ItemRequests({ actor, d, receive, look, t }) {
  if (!d.requests.length && !d.material.length) return null;
  return (
    <section className="siteCard" data-material>
      <DeskSection
        title={t("Material")}
        icon={PackageCheck}
        count={d.requests.length}
      >
        <MaterialUse rows={d.material} t={t} />
        {d.requests.map((r) => (
          <RequestCard
            key={r.id}
            r={{ ...r, item: null }}
            open={null}
            {...{ actor, receive, look, t }}
          />
        ))}
      </DeskSection>
    </section>
  );
}
