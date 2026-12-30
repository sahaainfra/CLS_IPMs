// The request for material of one piece of work. The lines come filled from the picked
// elements and from the norms of the activity; the person looks at them, changes what
// is by norm, adds what is missing and sends. Nothing is asked for before that. The
// form comes with the work item, so it opens without signal too, and the entry then
// waits on the phone.
import { useState } from "react";
import { Search, Send, X } from "lucide-react";
import { Overlay } from "../../platform/shell/ShellParts";
import { useServerData } from "../../platform/shell/useNavigation";
import { useSend } from "../proc/parts";
import { ItemWait } from "./DeskItem";
import { Facts, quantity, rupees, useEntry } from "./deskParts";
import { compareWith } from "./SiteQueue";
import "./requests.css";
const milli = (text) => Math.round(Number(text) * 1000);
const toneOf = (result) =>
  ({ Allowed: "good", Blocked: "bad", Warning: undefined })[result];
const nameOf = (l) =>
  [l.code, l.item, quantity(l.milli, l.unit)].filter(Boolean).join(" · ");
compareWith("*/requisition", (mine, now, t) => [
  [
    t("Material"),
    (mine.seen ?? []).map(nameOf).join(", ") || "—",
    (now.lines ?? []).map(nameOf).join(", ") || "—",
  ],
]);
// What the budget, the plan and the store say of a line.
function Gate({ gate, unit, free = true, t }) {
  if (!gate) return null;
  return (
    <div className="askGate">
      <span
        className="siteState"
        data-gate={gate.result}
        data-tone={toneOf(gate.result)}
      >
        {t(gate.words)}
      </span>
      <small>
        {t(gate.planWords)}
        {free &&
          gate.freeMilli !== null &&
          " · " + t("Free in the store") + " " + quantity(gate.freeMilli, unit)}
      </small>
      {gate.blocked && gate.ask && (
        <small className="siteGap">
          {t("Ask for a budget revision")}: {gate.ask}
        </small>
      )}
    </div>
  );
}
const Line = ({ l, children }) => (
  <li className="askLine" data-ask={l.item}>
    <div className="askName">
      <b>{l.item}</b>
      <small>{[l.itemCode, l.wbsCode].filter(Boolean).join(" · ")}</small>
    </div>
    {children}
  </li>
);
// A line whose quantity the person writes. The words come again with each quantity.
function OwnLine({ l, base, storeId, needBy, moved, change, drop, t }) {
  const value = milli(l.text),
    good = Number.isSafeInteger(value) && value > 0,
    { data } = useServerData(
      good && (moved || value !== l.quantityMilli),
      base + "/line",
      "",
      {
        wbsCode: l.wbsCode,
        itemId: l.itemId,
        quantityMilli: value,
        storeId,
        needBy,
      },
      "",
      true,
    ),
    gate = !good
      ? null
      : !moved && value === l.quantityMilli
        ? l.gate
        : data?.gate;
  return (
    <Line l={l}>
      <label className="askQuantity">
        <span>
          {t("Quantity")} · {l.unit}
        </span>
        <input
          type="number"
          inputMode="decimal"
          min="0"
          step="0.001"
          aria-label={l.item + " · " + l.unit}
          value={l.text}
          onChange={(e) => change({ ...l, text: e.target.value })}
        />
      </label>
      {l.workMilli && (
        <small className="askNorm">
          {t("From the norm")} {quantity(l.normMilli, l.unit)} /{" "}
          {quantity(l.workMilli, l.workUnit)} · {t("Work left")}{" "}
          {quantity(l.leftMilli, l.workUnit)}
          {l.openMilli > 0 &&
            " · " +
              t("Asked for, still to come") +
              " " +
              quantity(l.openMilli, l.unit)}
        </small>
      )}
      <Gate gate={gate} unit={l.unit} t={t} />
      {drop && (
        <button type="button" onClick={drop}>
          <X size={14} aria-hidden="true" /> {t("Take off")}
        </button>
      )}
    </Line>
  );
}
// Another material: what the budget has for this work, also without signal, and the
// whole item master.
function AddMaterial({ f, taken, add, t }) {
  const [text, find] = useState(""),
    [asked, ask] = useState(false),
    { data } = useServerData(
      text.trim().length > 1,
      "inv/requisitions/search",
      "",
      {
        projectId: f.item.projectId,
        kind: "item",
        wbsCode: f.item.wbsCode ?? "",
        q: text,
      },
      "",
      true,
    ),
    has = (l) => taken.includes(l.wbsCode + "|" + l.itemId),
    match = (l) =>
      (l.item + l.itemCode).toLowerCase().includes(text.trim().toLowerCase()),
    near = f.materials.filter((l) => match(l) && !has(l)),
    far = (text.trim().length > 1 ? (data ?? []) : [])
      .map((i) => ({
        itemId: i.id,
        item: i.name,
        itemCode: i.code,
        unit: i.unit,
        wbsCode: f.item.wbsCode,
      }))
      .filter(
        (l) => l.wbsCode && !has(l) && !near.some((n) => n.itemId === l.itemId),
      );
  if (!asked)
    return (
      <div className="siteButtons">
        <button type="button" onClick={() => ask(true)}>
          {t("Add material")}
        </button>
      </div>
    );
  return (
    <div className="askFind">
      <label>
        <span>
          <Search size={14} aria-hidden="true" /> {t("Find the material")}
        </span>
        <input
          type="search"
          value={text}
          maxLength={80}
          onChange={(e) => find(e.target.value)}
        />
      </label>
      <ul className="siteRows siteFound">
        {[...near, ...far].slice(0, 12).map((l) => (
          <li key={l.wbsCode + l.itemId}>
            <button
              type="button"
              className="workRow sitePick deskRow"
              onClick={() => {
                add({
                  ...l,
                  key: l.wbsCode + "|" + l.itemId,
                  text: "",
                  own: true,
                });
                find("");
                ask(false);
              }}
            >
              <span>
                <b>{l.item}</b>
                <small>
                  {[l.itemCode, l.unit, l.wbsCode].filter(Boolean).join(" · ")}
                </small>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {!near.length && !far.length && (
        <p role="status">{t("No material found")}</p>
      )}
    </div>
  );
}
function LeftOut({ f, body, t }) {
  const { busy, send, error } = useSend("site/", t),
    [asked, add] = useState([]);
  if (!f.left.length) return null;
  return (
    <details className="askLeft">
      <summary>
        {t("Lines left out")} {f.left.length}
      </summary>
      <ul className="siteChanges">
        {f.left.map((l) => (
          <li key={l.key} data-left={l.elementCode}>
            <span>
              <b>
                {l.elementCode} · {l.item}
              </b>
              <small>
                {quantity(l.milli, l.unit)}
                {l.grade && " · " + l.grade}
              </small>
              {l.reasons.map((x) => (
                <small key={x} className={l.canAsk ? "siteGap" : undefined}>
                  {t(x)}
                </small>
              ))}
            </span>
            {l.canAsk &&
              (asked.includes(l.key) ? (
                <span className="siteState">{t("Asked")}</span>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    send(
                      "requisitions/ask",
                      "POST",
                      { ...body, key: l.key },
                      () => add((list) => [...list, l.key]),
                    )
                  }
                >
                  {t("Ask the Quantity Surveyor")}
                </button>
              ))}
          </li>
        ))}
      </ul>
      {error}
    </details>
  );
}
const title = "Ask for material";
export function AskMaterial({
  actor,
  itemId,
  day = "",
  form = null,
  close,
  done,
  t,
}) {
  const base = "site/desk/" + itemId + "/requisition",
    loaded = useServerData(!form, base, "", day ? { day } : undefined),
    f = form ?? loaded.data;
  return (
    <Overlay title={title} close={close} t={t}>
      {f ? (
        <Form {...{ actor, f, base, close, done, t }} />
      ) : (
        <ItemWait error={loaded.error} t={t} />
      )}
    </Overlay>
  );
}
const ownOf = (n) => ({
  ...n,
  key: n.wbsCode + "|" + n.itemId,
  text: String(n.quantityMilli / 1000),
});
function Form({ actor, f, base, close, done, t }) {
  const { busy, save, error } = useEntry(actor, t),
    [storeId, keepIn] = useState(f.storeId ?? ""),
    [needBy, due] = useState(f.needBy),
    [purpose, say] = useState(f.purpose),
    [off, leave] = useState([]),
    // Concrete goes to the batching plant only when the person says so.
    [plant, askPlant] = useState(false),
    [own, set] = useState(() =>
      f.norms.filter((n) => n.quantityMilli > 0).map(ownOf),
    ),
    // Another store or day than the one that the words were made for.
    moved = storeId !== f.storeId || needBy !== f.needBy,
    blocked = f.notReady.length > 0,
    keyOf = (l) => l.wbsCode + "|" + l.itemId,
    lines = blocked ? [] : f.lines.filter((l) => !off.includes(keyOf(l))),
    typed = own.filter((l) => milli(l.text) > 0),
    known = [
      ...lines,
      ...typed.filter((l) => milli(l.text) === l.quantityMilli),
    ],
    unplanned = known.some((l) => l.gate && !l.gate.inPlan),
    amount =
      known.length === lines.length + typed.length &&
      known.length > 0 &&
      known.every((l) => l.gate?.amountPaise != null)
        ? known.reduce((n, l) => n + l.gate.amountPaise, 0)
        : null,
    mix = f.concrete.rows,
    clearMix = mix.filter((l) => l.cleared && l.restMilli > 0),
    pour = f.concrete.canAsk && plant && !blocked ? clearMix : [],
    sumOf = (rows) => rows.reduce((n, l) => n + l.restMilli, 0);
  function submit(e) {
    e.preventDefault();
    const parts = lines.flatMap((l) =>
      l.parts.map((p) => ({
        code: p.elementCode,
        item: l.item,
        milli: p.milli,
        unit: p.unit,
      })),
    );
    save(
      {
        path: base,
        method: "POST",
        record: "desk/" + f.item.id + "/requisition/" + crypto.randomUUID(),
        name: f.item.reference + " · " + t("Ask for material"),
        projectId: f.item.projectId,
        body: {
          storeId,
          needBy,
          purpose,
          day: f.day,
          shift: f.shift,
          ...(parts.length && {
            version: f.version,
            elements: lines.flatMap((l) => l.parts.map((p) => p.key)),
            // For the person, where the server has other quantities by then.
            seen: parts,
          }),
          ...(pour.length && {
            concrete: pour.map((l) => l.key),
            seenConcrete: pour.map((l) => l.elementCode),
          }),
          lines: typed.map((l) => ({
            wbsCode: l.wbsCode,
            itemId: l.itemId,
            quantityMilli: milli(l.text),
          })),
        },
      },
      done,
    );
  }
  return (
    <form className="siteForm askForm" onSubmit={submit}>
      <p>
        <b>{f.item.reference}</b> · {f.item.title}
        <small>
          {[f.item.wbsCode, f.item.location].filter(Boolean).join(" · ")}
        </small>
      </p>
      {blocked && (
        <p className="siteWarn" role="note">
          {f.notReady.map((x) => t(x)).join(". ")}.{" "}
          {t("Pick the elements again.")}
        </p>
      )}
      {!blocked && f.lines.length > 0 && (
        <section data-part="elements">
          <h3>
            {t("From the picked elements")} · {f.elements.join(", ")}
          </h3>
          <ul>
            {f.lines.map((l) => {
              const without = off.includes(keyOf(l));
              return (
                <Line key={keyOf(l)} l={l}>
                  <b className="askSum">{quantity(l.quantityMilli, l.unit)}</b>
                  {!without && (
                    <>
                      <small className="askNorm">
                        {l.parts
                          .map(
                            (p) =>
                              p.elementCode + " " + quantity(p.milli, p.unit),
                          )
                          .join(" · ")}
                      </small>
                      {l.openMilli > 0 && (
                        <small className="askNorm siteGap">
                          {t("Asked for without elements, still to come")}{" "}
                          {quantity(l.openMilli, l.unit)}
                        </small>
                      )}
                      <Gate gate={l.gate} unit={l.unit} free={!moved} t={t} />
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      leave(
                        without
                          ? off.filter((k) => k !== keyOf(l))
                          : [...off, keyOf(l)],
                      )
                    }
                  >
                    {t(without ? "Put back" : "Take off")}
                  </button>
                </Line>
              );
            })}
          </ul>
        </section>
      )}
      <LeftOut
        f={f}
        body={{ workItemId: f.item.id, day: f.day, shift: f.shift }}
        t={t}
      />
      <section data-part="own">
        {own.length > 0 && (
          <ul>
            {own.map((l) => (
              <OwnLine
                key={l.key}
                {...{ l, base, storeId, needBy, moved, t }}
                change={(next) =>
                  set(own.map((x) => (x.key === l.key ? next : x)))
                }
                drop={() => set(own.filter((x) => x.key !== l.key))}
              />
            ))}
          </ul>
        )}
        {f.norms
          .filter((n) => n.reason || !n.quantityMilli)
          .map((n) => (
            <p key={n.material ?? n.item} className="siteNote">
              {n.item}:{" "}
              {t(
                n.reason ??
                  (n.openMilli
                    ? "Everything is asked for or came already"
                    : "No work is left"),
              )}
            </p>
          ))}
        <AddMaterial
          f={f}
          taken={[...lines, ...own].map(keyOf)}
          add={(l) => set([...own, l])}
          t={t}
        />
      </section>
      {mix.length > 0 && (
        <section data-part="concrete">
          <h3>{t("Ready concrete")}</h3>
          <Facts
            rows={[
              [
                t("Can be asked for"),
                quantity(sumOf(mix.filter((l) => l.cleared)), mix[0].unit),
              ],
              [
                t("Held back"),
                quantity(sumOf(mix.filter((l) => !l.cleared)), mix[0].unit),
              ],
            ]}
          />
          <ul className="siteChanges">
            {mix.map((l) => (
              <li key={l.key} data-mix={l.elementCode}>
                <span>
                  <b>{l.elementCode}</b> {l.grade} · {quantity(l.restMilli, l.unit)}
                </span>
                <small className={l.cleared ? undefined : "siteGap"}>
                  {[t(l.cleared && !l.restMilli ? "Asked for already" : l.word), !l.cleared && t(l.reason), l.responsible].filter(Boolean).join(" · ")}
                </small>
              </li>
            ))}
          </ul>
          {f.concrete.canAsk && clearMix.length > 0 ? (
            <label className="askPlant">
              <input type="checkbox" checked={plant} onChange={(e) => askPlant(e.target.checked)} />
              <span>
                {t("Make a concrete request for the cleared elements")}
                <small>{t("It stays a draft at the batching plant until you add the time and send it.")}</small>
              </span>
            </label>
          ) : (
            <p className="siteNote">
              {t(
                "Concrete is not part of this request. It waits for the inspection of each element.",
              )}
            </p>
          )}
        </section>
      )}
      <div className="sitePair">
        <label>
          {t("Store")}
          <select
            value={storeId}
            required
            onChange={(e) => keepIn(e.target.value)}
          >
            {f.stores.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("Need by")}
          <input
            type="date"
            required
            min={f.today}
            value={needBy}
            onChange={(e) => due(e.target.value)}
          />
        </label>
      </div>
      <label>
        {t("Purpose")}
        <input
          required
          minLength={3}
          maxLength={200}
          value={purpose}
          onChange={(e) => say(e.target.value)}
        />
      </label>
      {amount !== null && (
        <Facts rows={[[t("Value at budget rate"), rupees(amount)]]} />
      )}
      {unplanned && (
        <p className="siteNote" role="note">
          {t(
            "A line that is not in the plan of the month needs the Project Manager.",
          )}
        </p>
      )}
      {!f.stores.length && (
        <p className="siteWarn" role="note">
          {t("This project has no open store")}
        </p>
      )}
      {error}
      <div className="siteActs">
        <button type="button" onClick={close}>
          {t("Close")}
        </button>
        <button
          className="primary"
          disabled={busy || !(lines.length + typed.length + pour.length) || (!storeId && lines.length + typed.length > 0)}
        >
          <Send size={15} aria-hidden="true" /> {t("Send request")}
        </button>
      </div>
    </form>
  );
}
