import { useState } from "react";
import { costParts, origins, ways } from "../../../../shared/finAssets";
import { todayIST } from "../../../../shared/today";
import { say } from "../../../../shared/words/say";
import { Overlay } from "../../../platform/shell/ShellParts";
import { useServerData } from "../../../platform/shell/useNavigation";
import { useSend } from "../../proc/parts";
import { Loaded } from "../centres/parts";
import { fullDate } from "../words";
import { money } from "./parts";
// The forms of the register. Each is a paper: the server checks it, and nothing
// changes before the Accounts Manager and the CFO approve it.
const rupees = (v) => Math.round(Number(v || 0) * 100);
const Pick = ({ label, options, t, ...own }) => (
  <label>
    {t(label)}
    <select {...own}>
      <option value="">{t("Choose")}</option>
      {options.map(([k, v]) => (
        <option key={k} value={k}>
          {v}
        </option>
      ))}
    </select>
  </label>
);
const Input = ({ label, t, wide = false, ...own }) => (
  <label className={wide ? "centreWide" : undefined}>
    {t(label)}
    <input {...own} />
  </label>
);
const Amount = (own) => (
  <Input type="number" inputMode="decimal" min="0" step="0.01" {...own} />
);
const Reason = ({ t }) => (
  <label className="centreWide">
    {t("Reason")}
    <textarea name="reason" rows={2} required minLength={10} maxLength={500} />
  </label>
);
const Send = ({ busy, error, t }) => (
  <>
    <p className="accNote centreWide">
      {t("The Accounts Manager and the CFO approve it. Then the register and the books change together.")}
    </p>
    <div className="centreWide">{error}</div>
    <button type="submit" className="primary centreWide" disabled={busy}>
      {t("Send for approval")}
    </button>
  </>
);
/** The costs that the books hold and no asset has taken, chosen with their part. */
function CostPicker({ project, newest, costs, set, lang, t }) {
  const [find, look] = useState(""),
    words = find.trim(),
    asked = words.length > 1,
    found = useServerData(asked, "fin/assets/choices", "", { projectId: project, q: words }).data,
    rows = asked ? (found?.sources ?? []) : newest,
    change = (id, more) =>
      set(costs.map((c) => (c.lineId === id ? { ...c, ...more } : c))),
    left = rows.filter((r) => !costs.some((c) => c.lineId === r.id));
  return (
    <fieldset className="centreWide assetCosts">
      <legend>{t("What it cost, from the books")}</legend>
      {costs.map((c) => {
        const r = c.row;
        return (
          <div key={c.lineId} className="assetCost" data-cost={r.sourceNo}>
            <span>
              <b>{r.sourceNo}</b>
              <small>{[fullDate(r.day), r.party, r.account].filter(Boolean).join(" · ")}</small>
            </span>
            <select
              aria-label={say(lang, "What {number} is", { number: r.sourceNo })}
              value={c.part}
              onChange={(e) => change(c.lineId, { part: e.target.value })}
            >
              {Object.entries(costParts).map(([k, v]) => (
                <option key={k} value={k}>
                  {t(v)}
                </option>
              ))}
            </select>
            <input
              aria-label={say(lang, "Amount of {number} (₹)", { number: r.sourceNo })}
              type="number"
              inputMode="decimal"
              min="0.01"
              step="0.01"
              max={r.openPaise / 100}
              required
              value={c.amount}
              onChange={(e) => change(c.lineId, { amount: e.target.value })}
            />
            <button type="button" onClick={() => set(costs.filter((x) => x !== c))}>
              {t("Take out")}
            </button>
          </div>
        );
      })}
      {(newest.length > 0 || costs.length > 0) && (
        <input
          type="search"
          aria-label={t("Find a bill, a receipt or a party")}
          placeholder={t("Find a bill, a receipt or a party")}
          value={find}
          maxLength={80}
          onChange={(e) => look(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
        />
      )}
      {left.length > 0 ? (
        <select
          aria-label={t("Add a cost of the books")}
          value=""
          onChange={(e) => {
            const r = rows.find((x) => x.id === e.target.value);
            set([
              ...costs,
              { row: r, lineId: r.id, part: costs.length ? "FREIGHT" : "PRICE", amount: String(r.openPaise / 100) },
            ]);
            look("");
          }}
        >
          <option value="">{t("Add a cost of the books")}</option>
          {left.map((r) => (
            <option key={r.id} value={r.id}>
              {[r.sourceNo, r.party, money(r.openPaise), fullDate(r.day)].filter(Boolean).join(" · ")}
            </option>
          ))}
        </select>
      ) : (
        (asked ? found : !costs.length) && (
          <p className="accNote">
            {t(asked ? "Nothing found" : "The books of this project have no open cost for an asset")}
          </p>
        )
      )}
      {costs.length > 0 && (
        <p className="assetPair">
          <span>{t("Cost of the asset")}</span>
          <b className="postMoney">{money(costs.reduce((n, c) => n + rupees(c.amount), 0))}</b>
        </p>
      )}
    </fieldset>
  );
}
const costsOf = (costs) =>
  costs.map(({ amount, row, ...c }) => ({ ...c, amountPaise: rupees(amount) }));
export function AssetForm({ scope, close, done, lang, t }) {
  const [project, choose] = useState(scope && scope !== "all" ? scope : ""),
    choices = useServerData(true, "fin/assets/choices", "", { projectId: project || "all" }, "", true),
    { busy, send, error } = useSend("fin/assets", t),
    [origin, from] = useState("BOOKS"),
    [building, build] = useState(false),
    [costs, set] = useState([]),
    opening = origin === "OPENING";
  return (
    <Overlay title={t("New asset")} close={close} t={t}>
      <Loaded of={choices} t={t}>
        {(c) => {
          const at = project || c.project,
            place = c.projects.find((p) => p.code === at);
          return (
            <form
              className="accForm centreForm"
              onSubmit={(e) => {
                e.preventDefault();
                const v = Object.fromEntries(new FormData(e.currentTarget));
                send(
                  "",
                  "POST",
                  {
                    projectId: at,
                    origin,
                    name: v.name,
                    classCode: v.classCode,
                    reason: v.reason,
                    ...(v.machineId && { machineId: v.machineId }),
                    ...(v.parentId && { parentId: v.parentId }),
                    ...(opening
                      ? {
                          usedOn: v.usedOn,
                          openingOn: v.openingOn,
                          costPaise: rupees(v.cost),
                          openingWearPaise: rupees(v.wear),
                          ...(v.tax !== "" && { taxOpeningPaise: rupees(v.tax) }),
                        }
                      : {
                          costs: costsOf(costs),
                          ...(building ? { building: true } : { usedOn: v.usedOn }),
                        }),
                  },
                  done,
                );
              }}
            >
              <Pick
                label="Source of the asset"
                t={t}
                required
                value={origin}
                onChange={(e) => from(e.target.value || "BOOKS")}
                options={Object.entries(origins).map(([k, v]) => [k, t(v)])}
              />
              <Pick
                label="Project"
                t={t}
                required
                value={at}
                onChange={(e) => {
                  choose(e.target.value);
                  set([]);
                }}
                options={c.projects.map((p) => [p.code, p.name])}
              />
              <Input label="Name" t={t} name="name" required minLength={3} maxLength={120} />
              <Pick
                label="Class"
                t={t}
                name="classCode"
                required
                options={c.classes.map((x) => [x.code, t(x.name)])}
              />
              <Pick
                label="Machine of Machinery"
                t={t}
                name="machineId"
                options={(place?.machines ?? []).map((m) => [m.id, m.name + " · " + m.code])}
              />
              <Pick
                label="Component of"
                t={t}
                name="parentId"
                options={c.parents.map((x) => [x.id, x.number + " · " + x.name])}
              />
              {!opening && (
                <label className="finCheck centreWide">
                  <input type="checkbox" checked={building} onChange={(e) => build(e.target.checked)} />
                  {t("It is still being put together")}
                </label>
              )}
              {!(building && !opening) && (
                <Input
                  label="Put to use on"
                  t={t}
                  type="date"
                  name="usedOn"
                  required
                  min={opening ? undefined : c.yearStart}
                  max={todayIST()}
                />
              )}
              {opening ? (
                <>
                  <Input label="Opening balances of" t={t} type="date" name="openingOn" required max={todayIST()} />
                  <Amount label="Cost (₹)" t={t} name="cost" required />
                  <Amount label="Depreciation before (₹)" t={t} name="wear" required />
                  <Amount label="Its part of the tax block (₹)" t={t} name="tax" />
                </>
              ) : (
                <CostPicker key={at} project={at} newest={c.project === at ? c.sources : []} {...{ costs, set, lang, t }} />
              )}
              <Reason t={t} />
              <Send busy={busy || (!opening && !costs.length)} error={error} t={t} />
            </form>
          );
        }}
      </Loaded>
    </Overlay>
  );
}
const titles = {
  COST: "Add a cost",
  USE: "Put to use",
  MOVE: "Move to another project",
  OUT: "Sell, scrap or lost",
};
export function PaperForm({ kind, asset, close, done, lang, t }) {
  const choices = useServerData(true, "fin/assets/choices", "", { projectId: asset.project }, "", true),
    { busy, send, error } = useSend("fin/assets/" + asset.id + "/papers", t),
    [costs, set] = useState([]),
    [to, go] = useState(""),
    [way, leave] = useState("SALE");
  return (
    <Overlay title={t(titles[kind])} close={close} t={t}>
      <Loaded of={choices} t={t}>
        {(c) => (
          <form
            className="accForm centreForm"
            onSubmit={(e) => {
              e.preventDefault();
              const v = Object.fromEntries(new FormData(e.currentTarget));
              send(
                "",
                "POST",
                {
                  kind,
                  version: asset.version,
                  reason: v.reason,
                  ...(v.day && { day: v.day }),
                  ...(kind === "COST" && { costs: costsOf(costs) }),
                  ...(kind === "MOVE" && {
                    toProjectId: to,
                    ...(v.toMachineId && { toMachineId: v.toMachineId }),
                  }),
                  ...(kind === "OUT" && {
                    way,
                    moneyPaise: rupees(v.money),
                    ...(v.partner && { partner: v.partner }),
                    ...(v.gstCode && { gstCode: v.gstCode }),
                  }),
                },
                done,
              );
            }}
          >
            {kind === "OUT" && (
              <Pick
                label="How it left"
                t={t}
                required
                value={way}
                onChange={(e) => leave(e.target.value || "SALE")}
                options={Object.entries(ways).map(([k, v]) => [k, t(v)])}
              />
            )}
            {kind !== "COST" && (
              <Input label="Date" t={t} type="date" name="day" required max={todayIST()} />
            )}
            {kind === "COST" && <CostPicker project={asset.project} newest={c.sources} {...{ costs, set, lang, t }} />}
            {kind === "MOVE" && (
              <>
                <Pick
                  label="To project"
                  t={t}
                  required
                  value={to}
                  onChange={(e) => go(e.target.value)}
                  options={c.projects.filter((p) => p.code !== asset.project).map((p) => [p.code, p.name])}
                />
                <Pick
                  label="Its machine record there"
                  t={t}
                  name="toMachineId"
                  options={(c.projects.find((p) => p.code === to)?.machines ?? []).map((m) => [m.id, m.name + " · " + m.code])}
                />
              </>
            )}
            {kind === "OUT" && (
              <>
                <Amount
                  label={way === "LOSS" ? "Claim of the insurance (₹)" : "Money before GST (₹)"}
                  t={t}
                  name="money"
                  required={way === "SALE"}
                />
                <Pick
                  label="Who pays"
                  t={t}
                  name="partner"
                  required={way === "SALE"}
                  options={c.partners.map((p) => [p.code, p.name])}
                />
                {way !== "LOSS" && (
                  <Pick
                    label="GST code"
                    t={t}
                    name="gstCode"
                    options={c.gst.map((g) => [g.code, g.code + " · " + g.rate + " %"])}
                  />
                )}
                {way !== "LOSS" && (
                  <p className="accNote centreWide">
                    {t("Confirm with the tax adviser whether TCS is collected on this sale.")}
                  </p>
                )}
              </>
            )}
            <Reason t={t} />
            <Send busy={busy || (kind === "COST" && !costs.length)} error={error} t={t} />
          </form>
        )}
      </Loaded>
    </Overlay>
  );
}
