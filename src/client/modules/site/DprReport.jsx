// One daily progress report: every section filled from the records of the day with
// the number of the record beside it, the words of the maker, what is not in yet,
// and the approval.
import { useEffect, useState } from "react";
import {
  Camera,
  CalendarClock,
  FileText,
  Hammer,
  MessageSquareText,
  Package,
  Printer,
  Share2,
  ShieldCheck,
  TriangleAlert,
  Users,
  Wrench,
} from "lucide-react";
import {
  dprSections,
  dprType,
  materialWords,
  ownSections,
  qualityWords,
  weathers,
} from "../../../shared/siteDpr";
import { hindranceCauses, labourCategories } from "../../../shared/site";
import { fullDate, longDateTime } from "../../../shared/longDate";
import { api } from "../../platform/api/client";
import { PrintSheet } from "../../platform/print/PrintSheet";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { DrawingRefChips } from "../../platform/workdesk/DrawingRefPicker";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { ItemWait } from "./DeskItem";
import { Remark, useWords, Weather } from "./DprWords";
import {
  amount,
  Facts,
  quantity,
  shortDay,
  SiteQueue,
  useEntry,
} from "./deskParts";
import { DprState, Records } from "./dprParts";
import { ShortWord } from "./labourParts";
import { Photos } from "./measureParts";
const pendingWords = {
  MISSING: "Not entered",
  DRAFT: "Not sent",
  SUBMITTED: "Waits for approval",
  NOT_RECEIVED: "Not taken over yet",
};
const icons = {
  WORK: Hammer,
  LABOUR: Users,
  MATERIAL: Package,
  MACHINES: Wrench,
  HINDRANCES: TriangleAlert,
  QUALITY: ShieldCheck,
  PHOTOS: Camera,
  NEXT_DAY: CalendarClock,
  GENERAL: MessageSquareText,
};
// One section with its rows, what is not in yet, the words of the supervisors and
// the remark. `none` stands where there is no row.
function Part({
  code,
  d,
  count,
  none,
  open = true,
  writer,
  records,
  sources = [],
  t,
  children = null,
}) {
  const waiting = d.pending.filter((p) => p.section === code),
    said = d.supervisors.filter((n) => n.section === code),
    text = d.remarks[code];
  return (
    <section className="siteCard" data-section={code}>
      <DeskSection
        title={t(dprSections[code])}
        icon={icons[code]}
        count={count}
        initial={open}
      >
        {count === 0 && none ? (
          <p className="siteNote" role="status">
            {t(none)}
          </p>
        ) : (
          children
        )}
        {waiting.length > 0 && (
          <ul className="siteChanges dprPending">
            {waiting.map((p) => (
              <li key={p.id ?? p.state} data-pending={p.ref ?? p.label}>
                <span>
                  <b>{p.ref ?? t(p.label)}</b>
                  {p.with.length > 0 && <small>{p.with.join(", ")}</small>}
                </span>
                <span
                  className="siteState"
                  data-tone={p.counted ? undefined : "bad"}
                >
                  {t(pendingWords[p.state])}
                </span>
              </li>
            ))}
          </ul>
        )}
        {said.map((n) => (
          <p key={n.source.id + n.text} className="dprSaid">
            {n.text}
            <small>
              {n.by} · {n.source.ref}
            </small>
          </p>
        ))}
        {records([...sources, ...waiting, ...said.map((n) => n.source)])}
        {writer ? (
          <Remark section={code} {...writer} t={t} />
        ) : (
          text && (
            <p className="dprSaid" data-remark={code}>
              {text}
              <small>
                {t("Remarks")} · {d.maker}
              </small>
            </p>
          )
        )}
      </DeskSection>
    </section>
  );
}
export function DprReport({ id, actor, t, go, back, hasPath }) {
  const [version, bump] = useState(0),
    [printing, print] = useState(false),
    [told, tell] = useState(""),
    phone = usePhone(699),
    { data: d, error } = useServerData(
      true,
      "site/dprs/" + id,
      "",
      undefined,
      String(version),
      true,
    ),
    { words, change, remark, body, reset } = useWords(d),
    { busy, save, error: refused } = useEntry(actor, t),
    refresh = () => bump((n) => n + 1);
  const failed = !!refused;
  // A refused report shows the records as they are now; the words stay.
  useEffect(() => {
    if (failed) bump((n) => n + 1);
  }, [failed]);
  useEffect(() => {
    const again = () => bump((n) => n + 1);
    window.addEventListener("cls-files-synced", again);
    return () => window.removeEventListener("cls-files-synced", again);
  }, []);
  const store = (send) =>
    save(
      {
        path: "site/dprs/" + id,
        method: "PUT",
        record: "dpr/" + id,
        name: t("Daily progress report") + " · " + shortDay(d.day),
        projectId: d.projectId,
        body: {
          version: d.version,
          ...body(),
          // With signal the person sends the figures of this page and no others.
          ...(send && { send: true, ...(navigator.onLine && { digest: d.digest }) }),
        },
      },
      (r) => {
        if (r.conflict) return;
        tell(r.queued ? "It waits on this phone and goes with the signal." : "Saved");
        if (!r.queued) {
          reset();
          refresh();
        }
      },
    );
  async function share() {
    tell("");
    try {
      const { title, text } = await api("site/dprs/" + id + "/share-text");
      if (navigator.share) await navigator.share({ title, text });
      else {
        await navigator.clipboard.writeText(text);
        tell("The text is copied. Paste it into your message.");
      }
    } catch (e) {
      // The person closed the share window.
      if (e.name !== "AbortError") tell(e.message);
    }
  }
  const papers = d && (
      <button type="button" className="siteView" onClick={() => print(true)}>
        <Printer size={16} aria-hidden="true" />
        {t("Print A4")}
      </button>
    ),
    actions = d?.canEdit
      ? [
          <button
            key="send"
            type="button"
            className="primary"
            disabled={busy}
            onClick={() => store(true)}
          >
            {t(d.scope === "SITE" ? "Send to CM" : "Send for check")}
          </button>,
          <button
            key="save"
            type="button"
            disabled={busy}
            onClick={() => store(false)}
          >
            {t("Save")}
          </button>,
        ]
      : [],
    records = (sources) => (
      <Records {...{ sources, hasPath, go, t }} projectId={d.projectId} />
    ),
    writer = d?.canEdit ? { words, remark } : null,
    part = (code, rows = []) => ({
      code,
      sources: rows.map((r) => r.source),
      d,
      t,
      records,
      writer,
      open: !phone || ["WORK", "LABOUR"].includes(code),
    }),
    site = d?.scope === "SITE",
    has = (code) => site || ownSections.includes(code);
  return (
    <div className="sitePage">
      <PageHeader
        title={d?.reference ?? t("Daily progress report")}
        parent={t("Daily progress report")}
        glyph={<FileText />}
        t={t}
        back={back}
        primary={papers || null}
        secondary={
          d && (
            <button type="button" className="siteView" onClick={share}>
              <Share2 size={16} aria-hidden="true" />
              {t("Share")}
            </button>
          )
        }
      />
      <SiteQueue actor={actor} project={d?.projectId} />
      {!d ? (
        <ItemWait error={error} t={t} />
      ) : (
        <>
          <div className="siteSplit siteLabourSplit siteScroll">
            <div className="siteList">
              <section className="siteCard labourHead" data-paper={d.reference}>
                <div className="siteHead">
                  <h3>
                    {fullDate(d.day)}
                    <small>
                      {[
                        d.project,
                        d.site,
                        !site && t("Part of the supervisor"),
                        d.maker,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </small>
                  </h3>
                  <DprState row={d} t={t} />
                </div>
                {d.sentBack && d.state === "DRAFT" && (
                  <p className="siteWarn" role="note">
                    {t("Sent back")} · {d.sentBack}
                  </p>
                )}
                {!d.fillsItself && (
                  <p className="siteWarn" role="note">
                    {t("The report does not fill itself in this project.")}
                  </p>
                )}
                {d.moved?.changed.length > 0 && (
                  <p className="siteWarn" role="note" data-changed>
                    {t("Changed after the report")} ·{" "}
                    {d.moved.changed.map((x) => x.ref).join(", ")}
                  </p>
                )}
                {d.moved?.later.length > 0 && (
                  <p className="siteNote" role="note" data-later>
                    {t("Came in after the report")} ·{" "}
                    {d.moved.later.map((x) => x.ref).join(", ")}
                  </p>
                )}
                <Facts
                  rows={[
                    [
                      t("Weather"),
                      writer || !d.weather
                        ? null
                        : t(weathers[d.weather]) +
                          (d.temperatureC === null
                            ? ""
                            : ", " + d.temperatureC + " °C"),
                    ],
                    [
                      t("Day of the contract"),
                      d.contractDay === null
                        ? null
                        : d.contractDay + " / " + d.contractDays,
                    ],
                    [
                      t("Days left"),
                      d.contractDay === null ? null : Math.max(0, d.daysLeft),
                    ],
                    [t("Entered"), d.offline ? t("Without signal") : null],
                  ]}
                />
                {writer && <Weather {...{ words, change, t }} />}
                {refused}
                {told && (
                  <p className="siteNote" role="status">
                    {t(told)}
                  </p>
                )}
                {!phone && actions.length > 0 && (
                  <div className="siteButtons">{actions}</div>
                )}
              </section>
              <Part
                {...part("WORK", d.work)}
                count={d.work.length}
                none="No measured work"
              >
                <ul className="siteChanges dprRows">
                  {d.work.map((r) => (
                    <li key={r.id} data-work={r.location}>
                      <span>
                        <b>{r.work}</b>
                        <small>
                          {[r.work !== r.activity && r.activity, r.location]
                            .filter(Boolean)
                            .join(" · ")}
                        </small>
                        <small>
                          {r.firm ?? t("Our gang")} · {r.source.ref}
                        </small>
                      </span>
                      <span className="labourEnd">
                        <b>{quantity(r.doneMilli, r.unit)}</b>
                        {r.plannedMilli && (
                          <small>
                            {t("Planned")} {quantity(r.plannedMilli, r.unit)}
                          </small>
                        )}
                        {r.word && (
                          <span
                            className="siteState"
                            data-tone={r.word === "Behind" ? undefined : "good"}
                            data-word={r.word}
                          >
                            {t(r.word)}
                          </span>
                        )}
                      </span>
                      {r.drawingRefs.length > 0 && (
                        <div className="dprDrawings">
                          <DrawingRefChips refs={r.drawingRefs} actor={actor} />
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              </Part>
              <Part
                {...part("LABOUR", d.labour)}
                count={d.labourSums.reduce((n, x) => n + x.people, 0)}
                none="No labour"
              >
                <ul className="siteChanges dprRows">
                  {d.labourSums.map((x) => (
                    <li key={x.key} data-who={x.firm ?? x.category}>
                      <span>
                        <b>{x.firm ?? t(labourCategories[x.category])}</b>
                        {x.category !== "STAFF" && (
                          <small>
                            {x.trades
                              .map((g) => g.trade + " " + g.people)
                              .join(" · ")}
                          </small>
                        )}
                        <ShortWord row={x} t={t} />
                      </span>
                      <b>
                        {x.people}
                        {x.promised ? " / " + x.promised : ""}
                      </b>
                    </li>
                  ))}
                </ul>
              </Part>
              {has("MATERIAL") && (
                <Part
                  {...part("MATERIAL", d.materials)}
                  count={d.materials.length}
                  none="No material received, and none issued to the work"
                >
                  <ul className="siteChanges dprRows">
                    {d.materials.map((r) => (
                      <li key={r.id} data-material={r.item}>
                        <span>
                          <b>{r.item}</b>
                          <small>
                            {[t(materialWords[r.direction]), r.party]
                              .filter(Boolean)
                              .join(" · ")}{" "}
                            · {r.source.ref}
                          </small>
                        </span>
                        <b>{quantity(r.quantityMilli, r.unit)}</b>
                      </li>
                    ))}
                  </ul>
                </Part>
              )}
              {has("MACHINES") && (
                <Part
                  {...part("MACHINES", d.equipment)}
                  count={d.equipment.length}
                  none="No machine log"
                >
                  <ul className="siteChanges dprRows">
                    {d.equipment.map((r) => (
                      <li key={r.id} data-machine={r.code}>
                        <span>
                          <b>{r.machine}</b>
                          <small>
                            {[r.code, t(r.shift), r.operator]
                              .filter(Boolean)
                              .join(" · ")}{" "}
                            · {r.source.ref}
                          </small>
                          {(r.idleMilli > 0 || r.breakdownMilli > 0) && (
                            <small>
                              {[
                                r.idleMilli > 0 &&
                                  t("Idle hours") + " " + amount(r.idleMilli),
                                r.breakdownMilli > 0 &&
                                  t("Breakdown hours") +
                                    " " +
                                    amount(r.breakdownMilli),
                                r.idleReason,
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </small>
                          )}
                        </span>
                        <span className="labourEnd">
                          <b>{amount(r.workingMilli)}</b>
                          <small>{t("Working hours")}</small>
                        </span>
                      </li>
                    ))}
                  </ul>
                </Part>
              )}
            </div>
            <div className="siteList">
              <Part
                {...part("HINDRANCES", d.hindrances)}
                count={d.hindrances.length}
                none="No hindrance on this day"
              >
                <ul className="siteChanges dprRows">
                  {d.hindrances.map((h) => (
                    <li key={h.source.id} data-hindrance={h.source.ref}>
                      <span>
                        <b>{h.text}</b>
                        <small>
                          {[t(hindranceCauses[h.cause]), h.location]
                            .filter(Boolean)
                            .join(" · ")}{" "}
                          · {h.source.ref}
                        </small>
                        <small>
                          {t("Since")} {fullDate(h.from)} · {t("Days")} {h.days}
                        </small>
                      </span>
                      <span
                        className="siteState"
                        data-tone={h.open ? "bad" : "good"}
                      >
                        {t(h.open ? "Open" : "Closed")}
                      </span>
                    </li>
                  ))}
                </ul>
              </Part>
              {has("QUALITY") && (
                <Part
                  {...part("QUALITY", d.quality)}
                  count={d.quality.length}
                  none={
                    d.qualityOpen
                      ? "No request, inspection or NCR on this day"
                      : "Quality is not open to you"
                  }
                >
                  <ul className="siteChanges dprRows">
                    {d.quality.map((q) => (
                      <li key={q.source.id} data-quality={q.source.ref}>
                        <span>
                          <b>{q.text}</b>
                          <small>
                            {q.location} · {q.source.ref}
                          </small>
                        </span>
                        <span
                          className="siteState"
                          data-tone={
                            q.ncr || q.result === "REJECTED"
                              ? "bad"
                              : q.result
                                ? "good"
                                : undefined
                          }
                        >
                          {t(qualityWords(q).at(-1))}
                        </span>
                      </li>
                    ))}
                  </ul>
                </Part>
              )}
              <Part {...part("PHOTOS")} count={d.photos.length} none="No photos">
                <Photos
                  ids={d.photos.map((p) => p.id)}
                  photos={Object.fromEntries(
                    d.photos.map((p) => [
                      p.id,
                      {
                        ...p,
                        by: [
                          p.caption,
                          p.takenAt && longDateTime(p.takenAt),
                          p.lat !== null &&
                            (p.lat / 1e6).toFixed(5) +
                              ", " +
                              (p.lng / 1e6).toFixed(5),
                        ]
                          .filter(Boolean)
                          .join(" · "),
                      },
                    ]),
                  )}
                  t={t}
                />
              </Part>
              {has("NEXT_DAY") && (
                <Part
                  {...part("NEXT_DAY", d.next)}
                  count={d.next.length}
                  none="No planned work"
                >
                  <ul className="siteChanges dprRows">
                    {d.next.map((n) => (
                      <li key={n.source.id} data-next={n.source.ref}>
                        <span>
                          <b>{n.text}</b>
                          <small>
                            {[fullDate(n.day), n.location]
                              .filter(Boolean)
                              .join(" · ")}{" "}
                            · {n.source.ref}
                          </small>
                        </span>
                        {n.plannedMilli !== null && (
                          <b>{quantity(n.plannedMilli, n.unit)}</b>
                        )}
                      </li>
                    ))}
                  </ul>
                </Part>
              )}
              {(writer ||
                d.remarks.GENERAL ||
                [...d.pending, ...d.supervisors].some(
                  (x) => x.section === "GENERAL",
                )) && <Part {...part("GENERAL")} count={null} none={null} />}
              {d.inApproval && (
                <ApprovalProtocol
                  docType={dprType}
                  docId={d.id}
                  language={actor.language}
                  onChange={refresh}
                />
              )}
            </div>
          </div>
          {phone && actions.length > 0 && (
            <PhoneActionBar t={t}>{actions}</PhoneActionBar>
          )}
          {printing && (
            <PrintSheet
              path={"site/dprs/" + id + "/print-a4"}
              fileName={d.reference + ".pdf"}
              language={actor.language}
              t={t}
              close={() => print(false)}
            />
          )}
        </>
      )}
    </div>
  );
}
