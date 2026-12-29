// One hindrance: the facts, the work that stopped, what stands behind it, what
// stood still, and what it started in Planning, Subcontracts and the letter.
import { useState } from "react";
import {
  Camera,
  Copy,
  FileText,
  History,
  Link2,
  Pencil,
  Printer,
  Users,
} from "lucide-react";
import { hindranceCauses } from "../../../shared/site";
import { fullDate } from "../../../shared/longDate";
import {
  dayCount,
  evidenceKinds,
  indiaDay,
} from "../../../shared/siteHindrance";
import { paperFile, saveBlob } from "../../platform/print/paperFiles";
import { Overlay } from "../../platform/shell/ShellParts";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { DrawingRefChips } from "../../platform/workdesk/DrawingRefPicker";
import { usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { ItemWait } from "./DeskItem";
import { daysWord, HindranceState, stateWord, toldOf } from "./hindranceParts";
import { IdleFields, idleBody, indiaTime, localTime } from "./HindranceForm";
import { Photos } from "./measureParts";
import {
  clock,
  Facts,
  PhotoPick,
  rupees,
  shortDay,
  useEntry,
} from "./deskParts";
const moment = (at) => at && fullDate(indiaDay(at)) + ", " + clock(at);
export function HindranceDetail({ actor, d, t, go, hasPath, refresh, edit }) {
  const phone = usePhone(1023),
    [open, show] = useState(""),
    [told, tell] = useState(""),
    { busy, save, error } = useEntry(actor, t),
    done = (answer) => {
      show("");
      tell(toldOf(answer));
      refresh();
    },
    post = (step, name) =>
      save(
        {
          path: "site/hindrances/" + d.id + "/" + step,
          method: "POST",
          record: "hindrance/" + d.id + "/" + step,
          name: d.reference + " · " + t(name),
          projectId: d.projectId,
          body: { version: d.version },
        },
        done,
      );
  async function print() {
    tell("");
    try {
      const { blob } = await paperFile("site/hindrances/" + d.id + "/print");
      saveBlob(blob, d.reference + ".pdf");
    } catch (e) {
      tell(e.message);
    }
  }
  const buttons = [
    d.can.close && (
      <button key="close" type="button" className="primary" onClick={() => show("close")}>
        {t("Work started again")}
      </button>
    ),
    d.can.edit && (
      <button key="edit" type="button" className="primary" onClick={edit}>
        <Pencil size={15} aria-hidden="true" />
        {t("Change and send")}
      </button>
    ),
    d.can.photo && (
      <button key="photo" type="button" onClick={() => show("photo")}>
        <Camera size={15} aria-hidden="true" />
        {t("Add photo")}
      </button>
    ),
  ].filter(Boolean);
  return (
    <>
      <div className="siteList siteScroll" data-hindrance={d.reference}>
        <section className="siteCard">
          <DeskSection
            title={d.reference}
            icon={FileText}
            summary={t(hindranceCauses[d.cause])}
          >
            <div className="siteHead">
              <h3>
                {d.title}
                <small>{d.project}</small>
              </h3>
              <HindranceState row={d} t={t} />
            </div>
            {d.detail && <p className="siteNote">{d.detail}</p>}
            {d.sentBack && (
              <p className="siteWarn" role="note">
                {t("Sent back")} · {d.sentBack}
              </p>
            )}
            {told && (
              <p className="siteNote" role="status">
                {t(told)}
              </p>
            )}
            <Facts
              rows={[
                [t("Days lost"), <b key="days">{daysWord(d.daysMilli, t)}</b>],
                [t("Working days"), dayCount(d.workingMilli)],
                [t("From"), moment(d.from)],
                [t("To"), moment(d.to) ?? t("Not ended")],
                [t("Cause"), t(hindranceCauses[d.cause])],
                [t("Responsible"), d.responsible],
                [t("Work order"), d.orderNo],
                [t("Place"), d.location],
                [t("Made by"), d.maker + " · " + shortDay(d.madeAt)],
                [t("Without signal"), d.offline ? moment(d.madeAt) : null],
                [t("Approved by"), d.approvedBy.join(", ")],
              ]}
            />
            <div className="siteButtons">
              {!phone && buttons}
              <button type="button" onClick={print}>
                <Printer size={15} aria-hidden="true" />
                {t("PDF")}
              </button>
            </div>
            {error}
          </DeskSection>
        </section>
        <section className="siteCard">
          <DeskSection title={t("Work affected")} icon={Link2} count={d.works.length}>
            {d.works.length ? (
              <ul className="siteChanges">
                {d.works.map((w) => (
                  <li key={w.code}>
                    <span>
                      <b>{w.title || w.code}</b>
                      <small>{w.code}</small>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="siteNote">{t("No activity is named")}</p>
            )}
            {d.workItem && (
              <Facts
                rows={[
                  [t("Work item"), d.workItem.reference + " · " + d.workItem.title],
                ]}
              />
            )}
          </DeskSection>
        </section>
        <section className="siteCard">
          <DeskSection
            title={t("Evidence")}
            icon={Camera}
            count={d.photoIds.length + d.evidence.length + d.drawings.length}
          >
            <Photos ids={d.photoIds} photos={d.photos} t={t} />
            {d.evidence.length > 0 && (
              <Facts rows={d.evidence.map((e) => [t(evidenceKinds[e.kind]), e.number])} />
            )}
            {d.drawings.length > 0 && <DrawingRefChips refs={d.drawings} actor={actor} />}
            {!d.photoIds.length && !d.evidence.length && !d.drawings.length && (
              <p className="siteNote">{t("No photo or paper yet")}</p>
            )}
          </DeskSection>
        </section>
        <section className="siteCard" data-idle>
          <DeskSection title={t("Idle labour and machines")} icon={Users} count={d.idle.length}>
            <Idle d={d} t={t} />
          </DeskSection>
        </section>
        <Links {...{ d, t, go, hasPath, busy }} make={() => post("delay", "Draft delay")} show={show} />
        {d.inApproval && (
          <ApprovalProtocol
            docType={d.docType}
            docId={d.id}
            language={actor.language}
            onChange={refresh}
          />
        )}
        <section className="siteCard">
          <DeskSection title={t("History")} icon={History} initial={false}>
            <Steps d={d} t={t} />
          </DeskSection>
        </section>
      </div>
      {phone && buttons.length > 0 && <PhoneActionBar t={t}>{buttons}</PhoneActionBar>}
      {open === "close" && (
        <CloseForm {...{ actor, d, t, done }} close={() => show("")} />
      )}
      {open === "photo" && (
        <PhotoForm {...{ actor, d, t, done }} close={() => show("")} />
      )}
      {open === "letter" && <Letter {...{ d, t }} close={() => show("")} />}
    </>
  );
}
const rateWords = {
  WAGE_RATE: "Approved wage rate",
  HIRE: "Hire agreement",
  RATE_LIBRARY: "Rate library",
};
const nameOf = (l) =>
  l.machine ?? [l.trade, l.skill, l.contractor].filter(Boolean).join(" · ");
function Idle({ d, t }) {
  const money = "idlePaise" in d;
  if (!d.idle.length)
    return <p className="siteNote">{d.idleNote || t("Nobody and nothing stood idle")}</p>;
  return (
    <>
      <ul className="siteChanges">
        {d.idle.map((l) => (
          <li key={nameOf(l)}>
            <span>
              <b>{nameOf(l)}</b>
              <small>
                {l.count} × {daysWord(l.daysMilli, t)}
                {l.rateSource &&
                  " · " +
                    t(rateWords[l.rateSource]) +
                    (money ? " " + rupees(l.ratePaise) : "")}
              </small>
            </span>
            {l.rateSource === null ? (
              <span className="siteState">{t("No approved rate")}</span>
            ) : (
              money && <b className="hindMoney">{rupees(l.amountPaise)}</b>
            )}
          </li>
        ))}
      </ul>
      {d.idleNote && <p className="siteNote">{d.idleNote}</p>}
      {money && (
        <Facts
          rows={[
            [
              t("Idle cost"),
              <b key="cost">
                {d.idleMissing === d.idle.length ? "—" : rupees(d.idlePaise)}
              </b>,
            ],
          ]}
        />
      )}
      {d.idleMissing > 0 && (
        <p className="siteNote" role="note">
          {t("Without an approved rate nothing is added to the cost")}
        </p>
      )}
    </>
  );
}
// What it started elsewhere, and what this person may start now.
function Links({ d, t, go, hasPath, busy, make, show }) {
  const debit = d.debit,
    facts = [
      [
        t("Delay in Planning"),
        d.delay && d.delay.reference + " · " + d.delay.days + " " + t("days"),
      ],
      [t("Debit note"), debit?.note?.reference],
    ].filter(([, v]) => v),
    buttons = [
      d.delay && hasPath("/plan/delays") && (
        <button
          key="delay"
          type="button"
          onClick={() => go("/plan/delays", "All", "", d.projectId)}
        >
          {t("Open the delay")}
        </button>
      ),
      d.can.delay && (
        <button key="make" type="button" disabled={busy} onClick={make}>
          {t("Draft delay")}
        </button>
      ),
      d.can.letter && (
        <button key="letter" type="button" onClick={() => show("letter")}>
          {t("Draft letter to the client")}
        </button>
      ),
      d.workOrderId && hasPath("/ctr/work-orders") && (
        <button
          key="order"
          type="button"
          onClick={() => go("/ctr/work-orders", "All", d.workOrderId, d.projectId)}
        >
          {t("Open the work order")}
        </button>
      ),
      debit?.note && hasPath("/ctr/debit-notes") && (
        <button
          key="note"
          type="button"
          onClick={() => go("/ctr/debit-notes", "All", debit.note.id, d.projectId)}
        >
          {t("Open the debit note")}
        </button>
      ),
      debit?.raises && !debit.why && (
        <button
          key="raise"
          type="button"
          onClick={() =>
            go("/ctr/debit-notes/new", "All", d.workOrderId, d.projectId, {
              q: "hindrance:" + d.id,
            })
          }
        >
          {t("Raise debit note")}
        </button>
      ),
    ].filter(Boolean),
    notes = [
      ["CLIENT", "WEATHER"].includes(d.cause) && d.noDelay,
      debit?.raises && debit.why,
    ].filter(Boolean);
  if (!facts.length && !buttons.length && !notes.length) return null;
  return (
    <section className="siteCard" data-links>
      <DeskSection title={t("Delay, letter and penalty")} icon={Link2}>
        {facts.length > 0 && <Facts rows={facts} />}
        {notes.map((n) => (
          <p key={n} className="siteNote" role="note">
            {t(n)}
          </p>
        ))}
        {buttons.length > 0 && <div className="siteButtons">{buttons}</div>}
      </DeskSection>
    </section>
  );
}
function Steps({ d, t }) {
  const { data, error } = useServerData(
    true,
    "site/hindrances/" + d.id + "/history",
    "",
    undefined,
    String(d.version),
    true,
  );
  if (!data) return <ItemWait error={error} t={t} />;
  return (
    <ul className="siteChanges">
      {data.map((x, i) => (
        <li key={i}>
          <span>
            <b>{stateWord(x.state, t)}</b>
            {x.note && <small>{x.note}</small>}
          </span>
          <span className="hindEnd">
            <small>{x.by}</small>
            <small>
              {shortDay(x.at)} · {clock(x.at)}
            </small>
          </span>
        </li>
      ))}
    </ul>
  );
}
function CloseForm({ actor, d, t, close, done }) {
  const [to, set] = useState(() => localTime(Date.now())),
    [idle, change] = useState(null),
    form = useServerData(
      d.can.idle && idle !== null,
      "site/hindrances/idle",
      "",
      { projectId: d.projectId },
      "",
      true,
    ),
    { busy, save, error } = useEntry(actor, t);
  function submit(e) {
    e.preventDefault();
    save(
      {
        path: "site/hindrances/" + d.id + "/close",
        method: "POST",
        record: "hindrance/" + d.id + "/close",
        name: d.reference + " · " + t("Work started again"),
        projectId: d.projectId,
        body: {
          version: d.version,
          to: indiaTime(to),
          ...(idle && { idle: idleBody(idle) }),
        },
      },
      done,
    );
  }
  return (
    <Overlay title={t("Work started again")} close={close} t={t}>
      <form className="siteForm" onSubmit={submit} data-close>
        <p>
          <b>{d.reference}</b> · {d.title}
        </p>
        <label>
          {t("When did the work start again")}
          <input
            type="datetime-local"
            required
            value={to}
            min={localTime(Date.parse(d.from))}
            max={localTime(Date.now())}
            onChange={(e) => set(e.target.value)}
          />
        </label>
        <p className="siteNote">{t("The days are final after this")}</p>
        {d.can.idle &&
          (idle === null ? (
            <button
              type="button"
              onClick={() =>
                change(
                  d.idle.map((l) => ({
                    ...l,
                    days: l.ownDaysMilli ? String(l.ownDaysMilli / 1000) : "",
                  })),
                )
              }
            >
              {t("Change the idle labour and machines")}
            </button>
          ) : (
            <IdleFields {...{ t, idle, change }} form={form.data} />
          ))}
        {error}
        <div className="siteActs">
          <button type="submit" className="primary" disabled={busy}>
            {t("Close hindrance")}
          </button>
        </div>
      </form>
    </Overlay>
  );
}
function PhotoForm({ actor, d, t, close, done }) {
  const [photos, change] = useState([]),
    { busy, save, error } = useEntry(actor, t);
  return (
    <Overlay title={t("Add photo")} close={close} t={t}>
      <div className="siteForm">
        <PhotoPick {...{ actor, photos, change, t }} projectId={d.projectId} />
        {error}
        <div className="siteActs">
          <button
            type="button"
            className="primary"
            disabled={busy || !photos.length}
            onClick={() =>
              save(
                {
                  path: "site/hindrances/" + d.id + "/photos",
                  method: "POST",
                  record: "hindrance/" + d.id + "/photos/" + crypto.randomUUID(),
                  name: d.reference + " · " + t("Photos"),
                  projectId: d.projectId,
                  photos,
                  body: {},
                },
                done,
              )
            }
          >
            {t("Save")}
          </button>
        </div>
      </div>
    </Overlay>
  );
}
function Letter({ d, t, close }) {
  const { data, error } = useServerData(true, "site/hindrances/" + d.id + "/letter"),
    [told, tell] = useState("");
  const words =
    data &&
    [
      fullDate(data.on),
      t("To") + ": " + data.to,
      t("Subject") + ": " + data.subject,
      data.reference + " · " + data.project,
      ...data.paragraphs,
    ].join("\n\n");
  async function pdf() {
    try {
      const { blob } = await paperFile("site/hindrances/" + d.id + "/letter", {
        format: "pdf",
      });
      saveBlob(blob, d.reference + "-letter.pdf");
    } catch (e) {
      tell(e.message);
    }
  }
  return (
    <Overlay title={t("Draft letter to the client")} close={close} t={t}>
      <div className="siteAbout hindLetter">
        {!data ? (
          <ItemWait error={error} t={t} />
        ) : (
          <>
            <p className="siteNote" role="note">
              {t("This is a draft. It has no number and is not sent from here.")}
            </p>
            <p>
              <small>{fullDate(data.on)}</small>
            </p>
            <p>
              {t("To")}: <b>{data.to}</b>
            </p>
            <p>
              {t("Subject")}: <b>{data.subject}</b>
            </p>
            {data.paragraphs.map((p) => (
              <p key={p}>{p}</p>
            ))}
            <div className="siteActs">
              <button
                type="button"
                className="primary"
                onClick={() =>
                  navigator.clipboard
                    .writeText(words)
                    .then(() => tell("Copied"))
                    .catch(() => tell("Copy did not work"))
                }
              >
                <Copy size={15} aria-hidden="true" />
                {t("Copy")}
              </button>
              <button type="button" onClick={pdf}>
                {t("PDF")}
              </button>
            </div>
            {told && <p role="status">{t(told)}</p>}
          </>
        )}
      </div>
    </Overlay>
  );
}
