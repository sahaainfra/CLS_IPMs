import { DeskTabs } from "../../platform/workdesk/DeskParts";
import { useState } from "react";
import { FileSpreadsheet, FileText } from "lucide-react";
import {
  countsPath,
  reconPhotos,
  reconsPath,
  reconType,
} from "../../../shared/stores";
import { cash } from "../../../shared/rupees";
import { longDateTime } from "../../../shared/longDate";
import { PrintSheet } from "../../platform/print/PrintSheet";
import { paperFile, saveBlob } from "../../platform/print/paperFiles";
import { useServerData } from "../../platform/shell/useNavigation";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { TreeTable } from "../../platform/workdesk/TreeTable";
import { fullDate } from "../fin/words";
import { milli, Shell, useSend } from "../proc/parts";
import { signed } from "./Count";
import { Shots } from "./Counts";
import { PhotoRow, sendPhotos, takePhoto } from "./Documents";
import { Facts } from "./Issue";
import { PaperProtocol } from "./PaperProtocol";
import { Fields, Sheet } from "./Receipt";
import { quantity, storesText } from "./words";
import "../fin/finance.css";
import "../proc/proc.css";
import "./stores.css";
const tone = (state) =>
  state === "APPROVED"
    ? "Done"
    : ["RETURNED", "REJECTED", "WITHDRAWN"].includes(state)
      ? "Late"
      : "Waiting";
const wordTone = { WITHIN: "Done", OVER: "Late" };
const percent = (n) => (Number.isInteger(n) ? n : n.toFixed(2)) + " %";
const days = (r) => fullDate(r.from) + " – " + fullDate(r.to);
// What a store had, what came and went, and what the work should have used.
export default function Reconciliations(props) {
  const t = storesText(props.actor.language);
  return props.route.id ? (
    <Document key={props.route.id} {...props} t={t} />
  ) : (
    <Register {...props} t={t} />
  );
}
function Register({ route, go, scope, t }) {
  const phone = usePhone(),
    // Another page asks for a new one: new~store~item.
    [asked, storeId, itemId] = (route.q ?? "").split("~"),
    [open, show] = useState(asked === "new"),
    { data, error } = useServerData(
      true,
      "inv/reconciliations",
      "",
      { projectId: scope || "all" },
      "",
      true,
    ),
    title = t("Material reconciliation"),
    back = () => go("/inv", "All", "", scope);
  if (!data) return <Shell {...{ title, back, error, t }} />;
  const create = data.canCreate.length > 0 && (
    <button type="button" className="primary" onClick={() => show(true)}>
      {t("Create material reconciliation")}
    </button>
  );
  return (
    <div className="finMaster procPage storesPage">
      <PageHeader
        t={t}
        title={title}
        parent={t("Stores")}
        back={back}
        primary={create || null}
        phoneAction
      />
      {data.rows.length ? (
        <TreeTable
          columns={[
            "Reference",
            "Project",
            "Store",
            "Items",
            "Period",
            "Made by",
            "Waiting with",
            "Status",
          ].map(t)}
          selected=""
          select={(id) =>
            go(
              reconsPath,
              "All",
              id,
              data.rows.find((r) => r.id === id).project,
            )
          }
          groups={[
            {
              id: "reconciliations",
              label: "",
              flat: true,
              items: data.rows.map((r) => ({
                id: r.id,
                title: phone ? r.reference + " · " + r.title : r.reference,
                detail: [r.project, days(r), ...r.waitingWith].join(" · "),
                status: t(r.label),
                tone: tone(r.state),
                cells: [
                  r.project,
                  t(r.store),
                  r.title,
                  days(r),
                  r.madeBy,
                  r.waitingWith.join(", ") || "—",
                  <span key="status" className={"status " + tone(r.state)}>
                    {t(r.label)}
                  </span>,
                ],
              })),
            },
          ]}
        />
      ) : (
        <p className="panel padBox">{t("No reconciliation yet")}</p>
      )}
      {phone && create && <PhoneActionBar t={t}>{create}</PhoneActionBar>}
      {open && create && (
        <Create
          {...{ data, scope, t }}
          first={{ storeId, itemId }}
          close={() => show(false)}
          done={(r) => go(reconsPath, "All", r.id, r.project)}
        />
      )}
    </div>
  );
}
function Create({ data, scope, first, close, done, t }) {
  const mine = data.canCreate,
    start = data.stores.find((s) => s.id === first.storeId),
    [project, setProject] = useState(
      start?.project ?? (mine.includes(scope) ? scope : mine[0]),
    ),
    [storeId, choose] = useState(start?.id ?? "ALL"),
    [all, pick] = useState(!first.itemId),
    [items, take] = useState(first.itemId ? [first.itemId] : []),
    { busy, send, error } = useSend("inv/reconciliations", t),
    stores = data.stores.filter((s) => s.project === project),
    // An item that stands in two stores is one line.
    offered = [
      ...new Map(
        stores
          .filter((s) => storeId === "ALL" || s.id === storeId)
          .flatMap((s) => s.items)
          .map((i) => [i.id, i]),
      ).values(),
    ];
  return (
    <Sheet label={t("Create material reconciliation")} {...{ close, t }}>
      <Fields
        {...{ busy, error, t }}
        label="Create draft"
        disabled={!all && !items.length}
        submit={(f) =>
          send(
            "",
            "POST",
            {
              projectId: project,
              storeId,
              from: f.from,
              to: f.to,
              items: all ? "ALL" : items,
            },
            done,
          )
        }
      >
        {mine.length > 1 && (
          <label>
            {t("Project")}
            <select
              value={project}
              onChange={(e) => {
                setProject(e.target.value);
                choose("ALL");
                take([]);
              }}
            >
              {data.projects
                .filter((p) => mine.includes(p.code))
                .map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.name}
                  </option>
                ))}
            </select>
          </label>
        )}
        <label>
          {t("Store")}
          <select
            value={storeId}
            onChange={(e) => {
              choose(e.target.value);
              take([]);
            }}
          >
            <option value="ALL">{t("All stores")}</option>
            {stores.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <div className="storesTwo">
          <label>
            {t("From")}
            <input
              type="date"
              name="from"
              required
              max={data.day}
              defaultValue={data.day.slice(0, 8) + "01"}
            />
          </label>
          <label>
            {t("To")}
            <input
              type="date"
              name="to"
              required
              max={data.day}
              defaultValue={data.day}
            />
          </label>
        </div>
        <DeskTabs>
          {[true, false].map((x) => (
            <button
              key={String(x)}
              type="button"
              aria-pressed={all === x}
              className={all === x ? "active" : ""}
              onClick={() => pick(x)}
            >
              {t(x ? "All items that moved" : "Chosen items")}
            </button>
          ))}
        </DeskTabs>
        {!all &&
          offered.map((i) => (
            <label key={i.id} className="storesTick">
              <input
                type="checkbox"
                checked={items.includes(i.id)}
                onChange={() =>
                  take(
                    items.includes(i.id)
                      ? items.filter((x) => x !== i.id)
                      : [...items, i.id],
                  )
                }
              />
              {i.name}
            </label>
          ))}
        <p>{t("The figures come from the stock ledger. No stock changes.")}</p>
      </Fields>
    </Sheet>
  );
}
function Document({ actor, route, go, scope, hasPath, t }) {
  const phone = usePhone(),
    [version, refresh] = useState(0),
    [answer, keep] = useState(null),
    [printing, print] = useState(false),
    [failed, fail] = useState(""),
    // What a person changed and has not saved, by line.
    [edits, edit] = useState({}),
    { data, error } = useServerData(
      true,
      "inv/reconciliations/" + route.id,
      "",
      undefined,
      String(version),
      true,
    ),
    {
      busy,
      send,
      error: refused,
    } = useSend("inv/reconciliations/" + route.id, t),
    [sending, lock] = useState(false),
    title = t("Material reconciliation"),
    r = answer ?? data,
    back = () => go(reconsPath, "All", "", scope);
  if (!r) return <Shell {...{ title, back, error, t }} />;
  const again = (next) => {
      edit({});
      keep(next);
      refresh((n) => n + 1);
    },
    changed = Object.keys(edits).length > 0,
    waiting = busy || sending;
  // The photos go first. The server keeps the lines together.
  async function save(then) {
    lock(true);
    fail("");
    try {
      const lines = await Promise.all(
        Object.entries(edits).map(async ([id, { photos, ...x }]) => ({
          id,
          ...x,
          ...(photos && { photos: await sendPhotos(photos) }),
        })),
      );
      await send("", "PATCH", { lines }, then);
    } catch (e) {
      fail(e.message);
    } finally {
      lock(false);
    }
  }
  const submit = () => send("/submit", "POST", {}, again);
  async function excel() {
    fail("");
    try {
      const { blob } = await paperFile(
        "inv/reconciliations/" + r.id + "/print",
        { format: "xlsx" },
      );
      saveBlob(blob, r.reference + ".xlsx");
    } catch (e) {
      fail(e.message);
    }
  }
  const main = r.canEdit && (
      <button
        type="button"
        className="primary"
        disabled={waiting}
        onClick={() => (changed ? save(submit) : submit())}
      >
        {t("Submit")}
      </button>
    ),
    draft = r.canEdit && (
      <button
        type="button"
        disabled={waiting || !changed}
        onClick={() => save(again)}
      >
        {t("Save draft")}
      </button>
    );
  return (
    <div className="finMaster procPage storesPage">
      <PageHeader
        t={t}
        title={r.reference}
        parent={title}
        back={back}
        status={t(r.label)}
        primary={main || null}
        secondary={draft || null}
        phoneAction
      />
      {refused}
      {failed && <p role="alert">{t(failed)}</p>}
      {r.waitingWith.length > 0 && (
        <p className="panel padBox storesBand" data-tone="Waiting">
          {t("Waiting with")} {r.waitingWith.join(", ")}
        </p>
      )}
      <Facts
        t={t}
        rows={[
          ["Store", r.project + " · " + t(r.store)],
          ["Period", days(r)],
          ["Made by", r.madeBy],
          ["Figures taken", longDateTime(r.pulledAt)],
          r.approvedOn && ["Approved on", fullDate(r.approvedOn)],
          r.excessPaise > 0 && ["Above the allowance", cash(r.excessPaise)],
          r.recoveryPaise > 0 && [
            "To recover from subcontractors",
            cash(r.recoveryPaise),
          ],
        ].filter(Boolean)}
      />
      <div className="chips downloads">
        {r.canRefresh && (
          <button
            type="button"
            disabled={waiting}
            onClick={() =>
              changed
                ? save(() => send("/refresh", "POST", {}, again))
                : send("/refresh", "POST", {}, again)
            }
          >
            {t("Refresh figures")}
          </button>
        )}
        <button type="button" onClick={() => print(true)}>
          <FileText size={16} aria-hidden />
          {t("Print")}
        </button>
        <button type="button" onClick={excel}>
          <FileSpreadsheet size={16} aria-hidden />
          {t("Excel")}
        </button>
      </div>
      <ul className="panel procCards storesLines storesRecon">
        {r.lines.map((l) => (
          <Line
            key={l.id + version}
            {...{ r, l, actor, phone, t }}
            photos={edits[l.id]?.photos ?? []}
            write={(x) => edit((e) => ({ ...e, [l.id]: { ...e[l.id], ...x } }))}
            count={
              r.canCount &&
              hasPath(countsPath) &&
              l.physicalFrom === "ENTERED" &&
              l.gapMilli !== 0 &&
              (() =>
                go(countsPath, "All", "", r.project, {
                  q: ["new", r.storeId ?? "", l.itemId, l.physicalMilli].join(
                    "~",
                  ),
                }))
            }
          />
        ))}
      </ul>
      {r.state !== "DRAFT" && (
        <PaperProtocol
          key={version}
          docType={reconType}
          docId={r.id}
          language={actor.language}
          onChange={() => {
            keep(null);
            refresh((n) => n + 1);
          }}
        />
      )}
      {printing && (
        <PrintSheet
          path={"inv/reconciliations/" + r.id + "/print"}
          fileName={r.reference + ".pdf"}
          language={actor.language}
          close={() => print(false)}
          t={t}
        />
      )}
      {phone && main && (
        <PhoneActionBar t={t}>
          {main}
          {draft}
        </PhoneActionBar>
      )}
    </div>
  );
}
function Line({ r, l, actor, phone, photos, write, count, t }) {
  const [all, show] = useState(false),
    unit = t(l.unit),
    q = (v) => (v === null ? "—" : quantity(v, unit)),
    // A plant may have no quantity to compare. Its word says why.
    first = [
      ["Net used", q(l.netMilli)],
      ["Allowed use", q(l.allowedMilli)],
      [
        l.excessMilli < 0 ? "Saving" : "Excess",
        l.excessMilli === null
          ? "—"
          : q(Math.abs(l.excessMilli)) +
            (l.excessPaise ? " · " + cash(Math.abs(l.excessPaise)) : ""),
      ],
      [
        "Physical less book",
        l.gapMilli === null
          ? "—"
          : signed(l.gapMilli, unit) +
            (l.gapPercent ? " (" + percent(Math.abs(l.gapPercent)) + ")" : ""),
      ],
    ],
    rest = [
      ["Opening", q(l.opening.quantityMilli)],
      ["Received", q(l.received.quantityMilli)],
      ["Transfers in", q(l.transferIn.quantityMilli)],
      ["Transfers out", q(l.transferOut.quantityMilli)],
      ["Issued", q(l.issued.quantityMilli)],
      ["Returned", q(l.returned.quantityMilli)],
      ["Adjusted", signed(l.adjusted.quantityMilli, unit)],
      ["Book closing", q(l.closing.quantityMilli)],
      ["Physical closing", q(l.physicalMilli)],
      ["Should have used", q(l.shouldMilli)],
      ["Allowance", percent(l.allowancePercent)],
      r.values && ["Average rate", cash(l.ratePaise)],
      r.values && ["Closing value", cash(l.closing.valuePaise)],
      r.values && l.gapPaise && ["Difference value", cash(l.gapPaise)],
    ].filter(Boolean);
  return (
    <li>
      <div>
        <b>{l.item}</b>
        <span className={"status " + (wordTone[l.word] ?? "Waiting")}>
          {t(l.words)}
        </span>
      </div>
      <dl className="storesFigures storesFour">
        {(phone && !all
          ? first
          : phone
            ? [...first, ...rest]
            : [...rest, ...first]
        ).map(([label, value]) => (
          <div key={label}>
            <dt>{t(label)}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {l.road.map((x) => (
        <small key={x.reference}>
          {x.reference}: {q(x.milli)}{" "}
          {t(
            x.incoming
              ? "on the way here, not counted"
              : "on the way out, not counted",
          )}{" "}
          · {x.from} → {x.to}
        </small>
      ))}
      {l.counts.length > 0 && (
        <small>
          {t("Physical stock from the count")} {l.counts.join(", ")}
        </small>
      )}
      {l.allowanceReason && (
        <small className="procLate">
          {t("Allowance")} {percent(l.allowancePercent)} ({t("usual")}{" "}
          {percent(l.usualPercent)}): {l.allowanceReason}
        </small>
      )}
      {l.recoveries.map((c) => (
        <small key={c.id} className="procLate">
          {t("To recover from")} {c.name}: {q(c.milli)}
          {c.paise ? " · " + cash(c.paise) : ""}
        </small>
      ))}
      {(!phone || all) &&
        l.parts.map((p) => (
          <small key={p.id}>
            {p.name}: {t("used")} {q(p.netMilli)}
            {p.why
              ? " · " + t(p.words)
              : " · " +
                t("should have used") +
                " " +
                q(p.shouldMilli) +
                " (" +
                quantity(p.how.doneMilli, t(p.how.unit)) +
                ")"}
          </small>
        ))}
      {!r.canEdit && l.remarks && <small>{l.remarks}</small>}
      <Shots photos={l.photos} t={t} />
      {(phone || count) && (
        <div className="finButtons procStart">
          {phone && (
            <button
              type="button"
              aria-expanded={all}
              onClick={() => show(!all)}
            >
              {t(all ? "Show less" : "Show all")}
            </button>
          )}
          {count && (
            <button type="button" onClick={count}>
              {t("Start a count adjustment")}
            </button>
          )}
        </div>
      )}
      {r.canEdit && <Entry {...{ r, l, unit, actor, photos, write, t }} />}
    </li>
  );
}
function Entry({ r, l, unit, actor, photos, write, t }) {
  const [allowance, set] = useState(l.allowancePercent);
  return (
    <form
      className="storesEntry storesReconEntry"
      onSubmit={(e) => e.preventDefault()}
    >
      {!l.counts.length && (
        <label>
          {t("Physical closing")} ({unit})
          <input
            type="number"
            inputMode="decimal"
            min="0"
            step="0.001"
            defaultValue={
              l.physicalMilli === null ? "" : l.physicalMilli / 1000
            }
            onChange={({ target: { value } }) =>
              write({ physicalMilli: value === "" ? null : milli(value) })
            }
          />
        </label>
      )}
      <label>
        {t("Allowance")} %
        <input
          type="number"
          inputMode="decimal"
          min="0"
          max="100"
          step="0.01"
          value={allowance}
          onChange={({ target: { value } }) => {
            set(value);
            write({ allowancePercent: value === "" ? null : Number(value) });
          }}
        />
      </label>
      {Number(allowance) !== l.usualPercent && allowance !== "" && (
        <label>
          {t("Reason for this allowance")}
          <input
            maxLength={500}
            required
            defaultValue={l.allowanceReason ?? ""}
            onChange={(e) => write({ allowanceReason: e.target.value })}
          />
        </label>
      )}
      <label className="storesRemarks">
        {t("Remarks")}
        <input
          maxLength={500}
          defaultValue={l.remarks ?? ""}
          onChange={(e) => write({ remarks: e.target.value })}
        />
      </label>
      {!l.counts.length && (
        <PhotoRow
          {...{ actor, t }}
          project={r.project}
          purposes={Object.entries(reconPhotos)}
          taken={{
            photos,
            add: (purpose, photo) =>
              write({ photos: [...photos, takePhoto(purpose, photo)] }),
          }}
        />
      )}
    </form>
  );
}
