// The daily progress report on A4: every section of the page, the photos with
// their time and place, and the sign-off of the site.
import {
  dprSections,
  dprType,
  drawingName,
  materialWords,
  qualityWords,
  weathers,
} from "../../../shared/siteDpr.js";
import { labourCategories } from "../../../shared/site.js";
import { fullDate, longDateTime } from "../../../shared/longDate.js";
import { printPaper } from "../core/documentFormats.js";
import { files } from "../core/files/service.js";
import { signPeople } from "../ctr/protocolPrint.js";
import { drawingRefsBlock } from "../engg/drawingRefs.js";
import { store } from "../updates/store.js";
const pendingWords = {
  MISSING: "not entered",
  DRAFT: "not sent",
  SUBMITTED: "waits for approval",
  NOT_RECEIVED: "not taken over yet",
};
const num = (k, label) => ({ k, label, type: "qty" });
const text = (k, label, more = {}) => ({ k, label, min: 24, ...more });
const amount = (milli, unit) =>
  milli === null || milli === undefined
    ? "—"
    : (milli / 1000).toLocaleString("en-IN", {
        minimumFractionDigits: 3,
        maximumFractionDigits: 3,
      }) + (unit ? " " + unit : "");
const percent = (bp) => (bp / 100).toFixed(bp % 100 ? 2 : 0) + " %";
const place = (p) =>
  p.lat === null || p.lng === null
    ? "no place"
    : (p.lat / 1e6).toFixed(5) + ", " + (p.lng / 1e6).toFixed(5);
function partsOf(d) {
  const waiting = (section) =>
      d.pending
        .filter((p) => p.section === section)
        .map(
          (p) =>
            [p.ref ?? p.label, pendingWords[p.state]].join(": ") +
            (p.with.length ? " (" + p.with.join(", ") + ")" : ""),
        ),
    remarks = (section) => [
      ...waiting(section),
      ...d.supervisors
        .filter((n) => n.section === section)
        .map((n) => n.by + " (" + n.source.ref + "): " + n.text),
      ...(d.remarks[section] ? ["Remarks: " + d.remarks[section]] : []),
    ],
    part = (section, columns, lines, none) => ({
      title: dprSections[section],
      columns,
      lines,
      text: lines.length ? null : none,
      remarks: remarks(section),
    });
  return [
    part(
      "WORK",
      [
        text("activity", "Activity", { min: 46, weight: 2 }),
        num("planned", "Planned"),
        num("done", "Done"),
        text("word", "Status", { min: 16 }),
        text("drawing", "Drawing", { min: 30 }),
        text("from", "From", { nowrap: true }),
      ],
      d.work.map((r) => ({
        activity: [
          { t: r.work },
          { t: [r.work === r.activity ? null : r.activity, r.location, r.firm ?? "Our gang"].filter(Boolean).join(" · "), soft: true },
        ],
        planned: amount(r.plannedMilli, r.unit),
        done: amount(r.doneMilli, r.unit),
        word: r.word ?? "—",
        drawing: r.drawingRefs.map(drawingName).join(", ") || "—",
        from: r.source.ref,
      })),
      "No measured work.",
    ),
    part(
      "LABOUR",
      [
        text("who", "Who", { min: 40 }),
        text("trades", "Trades", { min: 50, weight: 2 }),
        num("people", "People"),
        num("promised", "Promised"),
        text("word", "Status", { min: 26 }),
      ],
      d.labourSums.map((x) => ({
        who: x.firm ?? labourCategories[x.category],
        trades: x.trades
          .filter((t) => x.category !== "STAFF" || x.trades.length > 1)
          .map((t) => t.trade + " " + t.people)
          .join(", "),
        people: String(x.people),
        promised: x.promised ? String(x.promised) : "—",
        word: x.word
          ? x.word + (x.short ? " " + percent(x.short.bp) : "")
          : "—",
      })),
      "No labour.",
    ),
    part(
      "MATERIAL",
      [
        text("way", "Direction", { min: 20 }),
        text("item", "Material", { min: 50, weight: 2 }),
        num("quantity", "Quantity"),
        text("party", "From or to", { min: 34 }),
        text("from", "From", { nowrap: true }),
      ],
      d.materials.map((r) => ({
        way: materialWords[r.direction],
        item: r.item,
        quantity: amount(r.quantityMilli, r.unit),
        party: r.party ?? "—",
        from: r.source.ref,
      })),
      "No material received, and none issued to the work.",
    ),
    part(
      "MACHINES",
      [
        text("machine", "Machine", { min: 46, weight: 2 }),
        num("working", "Working h"),
        num("idle", "Idle h"),
        num("down", "Breakdown h"),
        text("reason", "Reason", { min: 28 }),
        text("from", "From", { nowrap: true }),
      ],
      d.equipment.map((r) => ({
        machine: r.machine + " · " + r.code + " · " + r.shift,
        working: amount(r.workingMilli),
        idle: amount(r.idleMilli),
        down: amount(r.breakdownMilli),
        reason: r.idleReason ?? "—",
        from: r.source.ref,
      })),
      "No machine log.",
    ),
    part(
      "HINDRANCES",
      [
        text("ref", "Number", { nowrap: true }),
        text("title", "Why the work stopped", { min: 70, weight: 2 }),
        text("since", "Since", { nowrap: true }),
        num("days", "Days"),
        text("state", "Status", { min: 18 }),
      ],
      d.hindrances.map((h) => ({
        ref: h.source.ref,
        title: [
          { t: h.text },
          ...(h.location ? [{ t: h.location, soft: true }] : []),
        ],
        since: fullDate(h.from),
        days: String(h.days),
        state: h.open ? "Open" : "Closed",
      })),
      "No hindrance.",
    ),
    part(
      "QUALITY",
      [
        text("ref", "Number", { nowrap: true }),
        text("title", "What", { min: 70, weight: 2 }),
        text("state", "Status", { min: 40 }),
      ],
      d.quality.map((q) => ({
        ref: q.source.ref,
        title: [
          { t: q.text },
          ...(q.location ? [{ t: q.location, soft: true }] : []),
        ],
        state: qualityWords(q).join(", "),
      })),
      d.qualityOpen
        ? "No request, inspection or NCR."
        : "Quality is not open to the person who printed this.",
    ),
    part(
      "NEXT_DAY",
      [
        text("ref", "Number", { nowrap: true }),
        text("title", "Planned work", { min: 70, weight: 2 }),
        num("planned", "Planned"),
      ],
      d.next.map((n) => ({
        ref: n.source.ref,
        title: [
          { t: n.text },
          { t: [fullDate(n.day), n.location].filter(Boolean).join(" · "), soft: true },
        ],
        planned: amount(n.plannedMilli, n.unit),
      })),
      "No planned work.",
    ),
    ...(remarks("GENERAL").length
      ? [part("GENERAL", [], [], null)]
      : []),
  ];
}
export const dprPrint = (getDpr) => async (deps, r) => {
  const { actor } = r,
    d = getDpr(deps, r),
    issued = d.state === "APPROVED",
    pictures = {},
    photos = [];
  for (const p of d.photos.filter((x) => x.large)) {
    const name = "photo" + photos.length,
      { bytes } = files(deps).download(
        actor,
        p.id,
        Object.fromEntries(new URL(p.large, "http://erp").searchParams),
      );
    pictures[name] = new Uint8Array(bytes);
    photos.push({
      name,
      caption: p.caption + " · " + p.source.ref,
      when: (p.takenAt ? longDateTime(p.takenAt) : "no time") + " · " + place(p),
    });
  }
  const s = store(deps, actor),
    pm = s.role("PM", d.projectId),
    maker = {
      role: "Generated by",
      name: d.maker,
      designation: "",
      state: "none",
      at: "",
    },
    people = [
      ...(d.inApproval
        ? signPeople(deps, actor, dprType, d.id).map((x, n) => ({
            ...x,
            ...(n && { role: d.scope === "SITE" ? "Approved by" : "Checked by" }),
            ...(!n && { at: longDateTime(d.sentAt) }),
            ...(n && x.state === "signed" && issued && { at: longDateTime(d.approvedAt) }),
          }))
        : [maker]),
      // The third box of the sign-off of the site is signed on paper.
      ...(d.scope === "SITE"
        ? [
            {
              role: "Authorised by",
              designation: [pm?.name, "Project Manager"]
                .filter(Boolean)
                .join(" · "),
              state: "none",
            },
          ]
        : []),
    ];
  return printPaper(deps, actor, {
    formatNo: "CLS/SIT/F-01",
    docType: dprType,
    docId: d.id,
    projectId: d.projectId,
    issued,
    q: r.query,
    pictures,
    data: {
      ...drawingRefsBlock({
        deps,
        actor,
        projectId: d.projectId,
        refs: d.work.flatMap((x) => x.drawingRefs),
      }),
      number: d.reference,
      date: fullDate(d.day),
      boxes: [
        [
          {
            title: "PROJECT",
            name: d.project,
            rows: [
              ["Site", d.site ?? "The whole project"],
              ["Number", d.reference],
            ],
          },
          {
            title: "DETAILS",
            region: "number",
            rows: [
              ["Date", fullDate(d.day)],
              [
                "Weather",
                d.weather
                  ? weathers[d.weather] +
                    (d.temperatureC === null ? "" : ", " + d.temperatureC + " °C")
                  : "—",
              ],
              [
                "Contract",
                d.contractDay === null
                  ? "—"
                  : `Day ${d.contractDay} of ${d.contractDays}, ${Math.max(0, d.daysLeft)} days left`,
              ],
            ],
          },
        ],
      ],
      parts: partsOf(d),
      photos,
      people,
    },
  });
};
