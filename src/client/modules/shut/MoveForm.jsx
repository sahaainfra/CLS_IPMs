import { useState } from "react";
import { ArrowLeftRight, Camera, ListChecks, MapPin, UserRound } from "lucide-react";
import {
  count,
  moveKinds,
  movesPath,
  outcomes,
  ownerships,
  pieceStates,
  sources,
} from "../../../shared/shuttering";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { useServerData } from "../../platform/shell/useNavigation";
import { PhotoRow, usePhotos } from "../inv/Documents";
import { Draft, saveDraft, useDrafts } from "../inv/Drafts";
import { milli, paise } from "../proc/parts";
import { Page } from "./parts";
import "../inv/stores.css";
// What a kind takes pieces out of, and the places they may go to.
const takes = {
    ISSUE: ["READY"],
    DESHUTTER: ["IN_USE"],
    SHIFT: ["READY", "REPAIR", "SCRAP"],
    TRANSFER: ["READY", "REPAIR"],
    REPAIR: ["READY"],
    REPAIRED: ["REPAIR"],
    LOSS: ["READY", "REPAIR", "IN_USE"],
    RETURN: ["READY", "REPAIR", "SCRAP"],
  },
  gives = {
    RECEIVE: ["YARD", "SITE"],
    ISSUE: ["AREA", "SITE"],
    DESHUTTER: ["YARD", "SITE", "AREA"],
    SHIFT: ["YARD", "SITE", "AREA"],
  },
  bad = ["SCRAP", "LOST"];
export const Choice = ({ label, value, change, options, empty = "", ...more }) => (
  <label>
    {label}
    {/* The name alone: the options inside the label are no part of it. */}
    <select
      aria-label={label}
      value={value}
      onChange={(e) => change(e.target.value)}
      {...more}
    >
      {empty && <option value="">{empty}</option>}
      {options.map(([key, words]) => (
        <option key={key} value={key}>
          {words}
        </option>
      ))}
    </select>
  </label>
);
// The person or the subcontractor who answers for a damage or a loss.
export const Answers = ({ people, value, change, t }) => (
  <label>
    {t("Who answers for it")}
    <select required value={value} onChange={(e) => change(e.target.value)}>
      <option value="">{t("Choose")}</option>
      <optgroup label={t("Subcontractors")}>
        {people.partners.map((p) => (
          <option key={p.id} value={"P" + p.id}>
            {p.name}
          </option>
        ))}
      </optgroup>
      <optgroup label={t("People")}>
        {people.users.map((p) => (
          <option key={p.id} value={"U" + p.id}>
            {p.name}
          </option>
        ))}
      </optgroup>
    </select>
  </label>
);
export const answerOf = (v) =>
  v.startsWith("P")
    ? { responsiblePartnerId: v.slice(1) }
    : { responsibleUserId: v.slice(1) };
export const Quantity = ({ label, unit, max = undefined, value, change }) => (
  <input
    type="number"
    inputMode={unit === "M2" ? "decimal" : "numeric"}
    aria-label={label}
    placeholder="0"
    min="0"
    max={max}
    step={unit === "M2" ? "0.001" : "1"}
    value={value ?? ""}
    onChange={(e) => change(e.target.value)}
  />
);
// Good, to repair, damaged and missing of one row.
export const Conditions = ({ row, value, set, t }) => (
  <div className="shutParts">
    {Object.entries(outcomes).map(([k, w]) => (
      <label key={k}>
        {t(w)}
        <Quantity
          label={row.name + ", " + t(w)}
          unit={row.unit}
          max={row.max / 1000}
          value={value?.[k]}
          change={(v) => set({ ...value, [k]: v })}
        />
      </label>
    ))}
  </div>
);
export function NewMove({ actor, route, go, scope, t }) {
  const [project, choose] = useState(scope || "all"),
    back = () => go(movesPath, "All", "", scope),
    { data, error } = useServerData(
      true,
      "shut/moves/start",
      "",
      { projectId: project },
    );
  return (
    <Page
      title={t("New movement")}
      parent={t("Shuttering movements")}
      glyph={<ArrowLeftRight />}
      back={back}
      {...{ t, data, error }}
      project={
        data?.projects.length > 1 && (
          <select
            className="singleProject"
            aria-label={t("Project")}
            value={data.project}
            onChange={(e) => choose(e.target.value)}
          >
            {data.projects.map((p) => (
              <option key={p.code} value={p.code}>
                {p.name}
              </option>
            ))}
          </select>
        )
      }
    >
      {data &&
        (data.enabled ? (
          // Another project starts with an empty form.
          <Form
            key={data.project}
            {...{ data, actor, t, back }}
            first={route.q.split("~")[1]}
            done={(r) => go(movesPath, "All", r.id, r.project)}
          />
        ) : (
          <p className="enggNote" role="status">
            {t("The shuttering register is switched off for this project")}
          </p>
        ))}
    </Page>
  );
}
function Form({ data, actor, first, back, done, t }) {
  const phone = usePhone(),
    photos = usePhotos(),
    drafts = useDrafts(actor, data.project, "shut/moves", done),
    [kind, pick] = useState(Object.hasOwn(moveKinds, first) ? first : "ISSUE"),
    [day, date] = useState(data.day),
    [from, leave] = useState(""),
    [to, arrive] = useState(""),
    [component, stand] = useState(""),
    [setId, fill] = useState(""),
    [source, come] = useState("HIRE"),
    [vendor, hire] = useState(""),
    [storeId, shop] = useState(data.stores[0]?.id ?? ""),
    [partner, give] = useState(""),
    [other, send] = useState(data.otherProjects[0]?.code ?? ""),
    [counts, write] = useState({}),
    [who, answer] = useState(""),
    [f, note] = useState({ challan: "", vehicle: "", reason: "" }),
    [busy, lock] = useState(false),
    [failed, fail] = useState("");
  const clean = (set) => (v) => {
      set(v);
      write({});
      fill("");
    },
    // Only a place that holds what this kind takes is offered.
    here = data.here.filter((h) => takes[kind]?.includes(h.state)),
    fromPlaces = data.places.filter((p) => here.some((h) => h.placeId === p.id)),
    fromId = fromPlaces.some((p) => p.id === from) ? from : (fromPlaces[0]?.id ?? ""),
    toPlaces = data.places.filter(
      (p) => gives[kind]?.includes(p.kind) && (p.id !== fromId || kind === "DESHUTTER"),
    ),
    toId = toPlaces.some((p) => p.id === to) ? to : (toPlaces[0]?.id ?? ""),
    area = kind === "ISSUE" ? toId : "",
    components = data.components.filter((c) => c.placeId === area),
    hirers = [
      ...new Map(
        data.items.filter((i) => i.vendorId).map((i) => [i.vendorId, i.vendor]),
      ),
    ],
    hirer = hirers.some(([id]) => id === vendor) ? vendor : (hirers[0]?.[0] ?? ""),
    store = data.stores.find((x) => x.id === storeId);
  const byItem = new Map(data.items.map((i) => [i.id, i])),
    byComponent = new Map(data.components.map((c) => [c.id, c]));
  const rows =
    kind === "RECEIVE"
      ? data.items
          .filter((i) =>
            source === "HIRE" ? i.vendorId === hirer : i.ownership === "OWN",
          )
          .map((i) => ({ ...i, key: i.id, itemId: i.id, max: null }))
      : here
          .filter((h) => h.placeId === fromId)
          .map((h) => ({ ...h, ...byItem.get(h.itemId), itemId: h.itemId, max: h.milli }))
          .filter(
            (r) =>
              r.name &&
              (kind !== "RETURN" || (r.ownership === "RENTED" && r.vendorId === hirer)) &&
              (kind !== "TRANSFER" || r.ownership === "OWN"),
          )
          .map((r) => ({
            ...r,
            key: [r.itemId, r.componentId, r.state].join("|"),
          }));
  const split = kind === "DESHUTTER",
    lines = rows.flatMap((r) => {
      const v = counts[r.key] ?? {},
        base = {
          itemId: r.itemId,
          ...(r.max !== null && { state: r.state }),
          ...(r.componentId && { componentId: r.componentId }),
          ...(kind === "ISSUE" && component && { componentId: component }),
        };
      return split
        ? Object.keys(outcomes)
            .filter((k) => Number(v[k]) > 0)
            .map((k) => ({ ...base, outcome: k, quantityMilli: milli(v[k]) }))
        : Number(v.n) > 0
          ? [
              {
                ...base,
                quantityMilli: milli(v.n),
                ...(kind === "LOSS" && { outcome: v.outcome ?? "SCRAP" }),
                ...(kind === "REPAIRED" && v.repair && { repairPaise: paise(v.repair) }),
                ...(source === "STORES" && kind === "RECEIVE" && { stockItemId: v.stock }),
              },
            ]
          : [];
    }),
    broken = lines.some((l) => bad.includes(l.outcome)),
    hired = kind === "RETURN" || (kind === "RECEIVE" && source === "HIRE"),
    asks = broken || kind === "TRANSFER";
  async function submit(e) {
    e.preventDefault();
    if (busy || drafts.length) return;
    lock(true);
    fail("");
    try {
      await saveDraft(
        actor,
        data.project,
        "shut/moves",
        {
          projectId: data.project,
          kind,
          day,
          ...(takes[kind] && { fromPlaceId: fromId }),
          ...(gives[kind] && { toPlaceId: toId }),
          ...(kind === "TRANSFER" && { toProjectId: other }),
          ...(kind === "RECEIVE" && {
            source,
            ...(source === "STORES" && { storeId }),
          }),
          ...(kind === "ISSUE" && {
            setId: setId || undefined,
            partnerId: partner || undefined,
          }),
          challanNo: f.challan || undefined,
          vehicleNo: f.vehicle || undefined,
          reason: f.reason || undefined,
          ...(broken && answerOf(who)),
          lines,
        },
        photos.photos,
      );
    } catch (x) {
      fail(x.message);
    } finally {
      lock(false);
    }
  }
  // The pieces of a set, as many as lie here.
  const takeSet = (id) => {
    fill(id);
    const set = data.sets.find((s) => s.id === id);
    if (set)
      write(
        Object.fromEntries(
          rows.map((r) => {
            const l = set.lines.find((x) => x.itemId === r.itemId);
            return [
              r.key,
              l ? { n: String(Math.min(l.milli, r.max) / 1000) } : {},
            ];
          }),
        ),
      );
  };
  const buttons = [
    <button key="close" type="button" onClick={back}>
      {t("Cancel")}
    </button>,
    <button
      key="save"
      className="primary"
      form="shutMove"
      disabled={busy || !lines.length || drafts.length > 0}
    >
      {t(broken && kind === "LOSS" || kind === "TRANSFER" ? "Send for approval" : "Post movement")}
    </button>,
  ];
  const label = (r) =>
    [r.state && kind !== "ISSUE" && t(pieceStates[r.state]), byComponent.get(r.componentId)?.code]
      .filter(Boolean)
      .join(" · ");
  return (
    <form id="shutMove" className="shutForm enggForm" onSubmit={submit}>
      {drafts.map((item) => (
        <Draft
          key={item.key}
          {...{ item, t }}
          words="Draft on this device. Not yet posted."
        />
      ))}
      <section className="enggCard">
        <DeskSection title={t("What happens")} icon={MapPin}>
          <div className="shutFields">
            <Choice
              label={t("Kind")}
              value={kind}
              change={clean(pick)}
              options={Object.entries(moveKinds).map(([k, w]) => [k, t(w)])}
            />
            <label>
              {t("Date")}
              <input
                type="date"
                required
                max={data.day}
                value={day}
                onChange={(e) => date(e.target.value)}
              />
            </label>
            {kind === "RECEIVE" && (
              <Choice
                label={t("Comes from")}
                value={source}
                change={clean(come)}
                options={Object.entries(sources).map(([k, w]) => [k, t(w)])}
              />
            )}
            {kind === "RECEIVE" && source === "STORES" && (
              <Choice
                label={t("Store")}
                value={storeId}
                change={clean(shop)}
                options={data.stores.map((x) => [x.id, x.name])}
              />
            )}
            {hired && hirers.length > 0 && (
              <Choice
                label={t("Hirer")}
                value={hirer}
                change={clean(hire)}
                options={hirers}
              />
            )}
            {takes[kind] && (
              <Choice
                label={t("From")}
                value={fromId}
                change={clean(leave)}
                required
                options={fromPlaces.map((p) => [p.id, p.name])}
              />
            )}
            {gives[kind] && (
              <Choice
                label={t("To")}
                value={toId}
                change={(v) => {
                  arrive(v);
                  stand("");
                }}
                required
                options={toPlaces.map((p) => [p.id, p.name])}
              />
            )}
            {kind === "TRANSFER" && (
              <Choice
                label={t("Receiving project")}
                value={other}
                change={send}
                required
                options={data.otherProjects.map((p) => [p.code, p.name])}
              />
            )}
            {kind === "ISSUE" && components.length > 0 && (
              <Choice
                label={t("Component")}
                value={component}
                change={stand}
                empty={t("Whole area")}
                options={components.map((c) => [c.id, c.code + " · " + c.name])}
              />
            )}
            {kind === "ISSUE" && data.sets.length > 0 && (
              <Choice
                label={t("Formwork set")}
                value={setId}
                change={takeSet}
                empty={t("None")}
                options={data.sets.map((s) => [s.id, s.code + " · " + s.name])}
              />
            )}
            {kind === "ISSUE" && (
              <Choice
                label={t("Subcontractor who uses it")}
                value={partner}
                change={give}
                empty={t("Our own gang")}
                options={data.partners.map((p) => [p.id, p.name])}
              />
            )}
          </div>
        </DeskSection>
      </section>
      <section className="enggCard">
        <DeskSection title={t("Count by item")} icon={ListChecks} count={lines.length}>
          {rows.length ? (
            <div className="shutLines">
              {rows.map((r) => {
                const v = counts[r.key] ?? {},
                  set = (next) => write({ ...counts, [r.key]: next });
                return (
                  <div className="shutCount" key={r.key} data-item={r.code}>
                    <span>
                      <b>{r.name}</b>
                      <small>
                        {[t(ownerships[r.ownership]), label(r)]
                          .filter(Boolean)
                          .join(" · ")}
                      </small>
                    </span>
                    {split ? (
                      <button
                        type="button"
                        onClick={() => set({ READY: String(r.max / 1000) })}
                      >
                        {t("All good")} {count(r.max)}
                      </button>
                    ) : (
                      <span>
                        <Quantity
                          label={r.name + ", " + t("Quantity")}
                          unit={r.unit}
                          max={r.max === null ? undefined : r.max / 1000}
                          value={v.n}
                          change={(n) => set({ ...v, n })}
                        />
                        {r.max !== null && (
                          <small>
                            {t("of")} {count(r.max)} {t(r.unitLabel)}
                          </small>
                        )}
                      </span>
                    )}
                    {split && <Conditions {...{ t, set }} row={r} value={v} />}
                    {kind === "LOSS" && Number(v.n) > 0 && (
                      <select
                        aria-label={r.name + ", " + t("Condition")}
                        value={v.outcome ?? "SCRAP"}
                        onChange={(e) => set({ ...v, outcome: e.target.value })}
                      >
                        {bad.map((k) => (
                          <option key={k} value={k}>
                            {t(outcomes[k])}
                          </option>
                        ))}
                      </select>
                    )}
                    {kind === "REPAIRED" && r.ownership === "OWN" && Number(v.n) > 0 && (
                      <label className="shutRepair">
                        {t("Repair cost")}
                        <input
                          type="number"
                          inputMode="decimal"
                          min="0"
                          step="0.01"
                          aria-label={r.name + ", " + t("Repair cost")}
                          value={v.repair ?? ""}
                          onChange={(e) => set({ ...v, repair: e.target.value })}
                        />
                      </label>
                    )}
                    {kind === "RECEIVE" && source === "STORES" && Number(v.n) > 0 && (
                      <select
                        required
                        aria-label={r.name + ", " + t("Item of the store")}
                        value={v.stock ?? ""}
                        onChange={(e) => set({ ...v, stock: e.target.value })}
                      >
                        <option value="">{t("Item of the store")}</option>
                        {store?.items.map((i) => (
                          <option key={i.id} value={i.id}>
                            {i.name} · {count(i.milli)} {i.unit}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="enggNote shutEmpty">
              {t(takes[kind] ? "No pieces for this movement" : "No material here yet")}
            </p>
          )}
        </DeskSection>
      </section>
      {(hired || asks || kind === "SHIFT") && (
        <section className="enggCard">
          <DeskSection title={t("Paper")} icon={UserRound}>
            <div className="shutFields">
              {broken && (
                <Answers people={data} value={who} change={answer} t={t} />
              )}
              {hired && (
                <label>
                  {t("Challan number")}
                  <input
                    required
                    maxLength={40}
                    value={f.challan}
                    onChange={(e) => note({ ...f, challan: e.target.value })}
                  />
                </label>
              )}
              {!broken && (
                <label>
                  {t("Vehicle number")}
                  <input
                    maxLength={20}
                    value={f.vehicle}
                    onChange={(e) => note({ ...f, vehicle: e.target.value })}
                  />
                </label>
              )}
              {kind === "RETURN" && (
                <label className="wide">
                  {t("Condition of the pieces")}
                  <input
                    maxLength={300}
                    value={f.reason}
                    onChange={(e) => note({ ...f, reason: e.target.value })}
                  />
                </label>
              )}
              {asks && (
                <label className="wide">
                  {t(broken ? "What happened" : "Reason")}
                  <input
                    required
                    maxLength={300}
                    value={f.reason}
                    onChange={(e) => note({ ...f, reason: e.target.value })}
                  />
                </label>
              )}
            </div>
          </DeskSection>
        </section>
      )}
      <section className="enggCard">
        <DeskSection title={t("Photos")} icon={Camera} count={photos.photos.length || null}>
          <div className="shutPhotoRow">
            <PhotoRow
              {...{ actor, t }}
              project={data.project}
              taken={photos}
              purposes={[
                ["SHUT_PIECES", "Photo of the pieces"],
                ...(broken ? [["SHUT_DAMAGE", "Photo of the damage"]] : []),
              ]}
            />
          </div>
        </DeskSection>
      </section>
      {failed && <p role="alert">{t(failed)}</p>}
      {!phone && <div className="shutActs">{buttons}</div>}
      {phone && <PhoneActionBar t={t}>{buttons}</PhoneActionBar>}
    </form>
  );
}
