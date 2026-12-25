import { useState } from "react";
import { Printer } from "lucide-react";
import {
  costSources,
  settledWords,
  transferCosts,
  transfersPath,
  transferType,
} from "../../../shared/stores";
import { cash } from "../../../shared/rupees";
import { PrintSheet } from "../../platform/print/PrintSheet";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { fullDate } from "../fin/words";
import { gateTone, milli, paise, Shell, useSend } from "../proc/parts";
import { PhotoRow, usePhotos } from "./Documents";
import { Facts } from "./Issue";
import { Fields, Sheet } from "./Receipt";
import { quantity } from "./words";
export function Transfer({ actor, route, go, scope, t }) {
  const phone = usePhone(),
    [version, refresh] = useState(0),
    [sheet, show] = useState(""),
    { busy, send, error: refused } = useSend("inv/transfers/" + route.id, t);
  const { data, error } = useServerData(
    true,
    "inv/transfers/" + route.id,
    "",
    undefined,
    String(version),
    true,
  );
  const title = t("Transfers and gate passes"),
    back = () =>
      go(transfersPath, route.chip || "All", "", scope, {
        tab: route.tab || "in",
      });
  if (!data) return <Shell {...{ title, back, error, t }} />;
  const again = () => {
      show("");
      refresh((n) => n + 1);
    },
    open = (name, label, primary) => (
      <button
        key={name}
        type="button"
        className={primary ? "primary" : ""}
        disabled={busy}
        onClick={() => show(name)}
      >
        {t(label)}
      </button>
    );
  const buttons = [
      data.canDispatch && open("dispatch", "Dispatch", true),
      data.canReceive && open("receive", "Receive", true),
      data.canCheck && (
        <button
          key="check"
          type="button"
          className="primary"
          disabled={busy}
          onClick={() => send("/check", "POST", {}, again)}
        >
          {t("Checked")}
        </button>
      ),
      data.canAddCosts && open("costs", "Add transfer costs"),
    ].filter(Boolean),
    shut = () => show(""),
    settling = sheet.startsWith("settle:") && sheet.split(":");
  return (
    <div className="finMaster procPage storesPage">
      <PageHeader
        t={t}
        title={data.reference}
        parent={title}
        back={back}
        status={t(data.label)}
        primary={buttons.length > 0 && <>{buttons}</>}
        phoneAction
      />
      <Steps {...{ data, t }} />
      {data.waitingWith && (
        <p className="panel padBox storesBand" data-tone="Waiting">
          {t("Waiting with")} {data.waitingWith.names.join(", ")}
        </p>
      )}
      {refused}
      <Facts
        t={t}
        rows={[
          ["From store", data.from.name],
          ["To store", data.to.name],
          ["Reason", data.reason],
          ["Need by", data.needBy && fullDate(data.needBy)],
          ["Value", data.amountPaise !== null && cash(data.amountPaise)],
          ["Challan", data.truck.dispatchedAt && data.truck.challanNo],
          ["Vehicle", data.truck.vehicleNo],
          [
            "Driver",
            [data.truck.driverName, data.truck.driverPhone]
              .filter(Boolean)
              .join(" · "),
          ],
          ["E-way bill", data.truck.ewayBillNo],
          [
            "Checked by",
            data.checked && data.checked.by + " · " + fullDate(data.checked.at),
          ],
        ]}
      />
      <ul className="panel procCards storesLines">
        {data.lines.map((l) => (
          <Line key={l.id} {...{ l, data, show, t }} />
        ))}
      </ul>
      {(data.truck.dispatchedAt || data.photos.length > 0) && (
        <Papers {...{ data, actor, t }} />
      )}
      {data.lines.some((l) => l.costing) && <Costing {...{ data, t }} />}
      {data.sent && (
        <section className="panel padBox">
          <ApprovalProtocol
            docType={transferType}
            docId={data.id}
            language={actor.language}
            onChange={again}
          />
        </section>
      )}
      {phone && buttons.length > 0 && (
        <PhoneActionBar t={t}>{buttons}</PhoneActionBar>
      )}
      {sheet === "dispatch" && (
        <Dispatch {...{ data, actor, t }} close={shut} done={again} />
      )}
      {sheet === "receive" && (
        <Receive {...{ data, actor, t }} close={shut} done={again} />
      )}
      {sheet === "costs" && (
        <LateCosts {...{ data, t }} close={shut} done={again} />
      )}
      {settling && (
        <Settle
          id={data.id}
          line={data.lines.find((l) => l.id === settling[2])}
          part={settling[1]}
          t={t}
          close={shut}
          done={again}
        />
      )}
    </div>
  );
}
// Requested, Approved, Dispatched, Received.
const Steps = ({ data, t }) => (
  <ol className="panel storesSteps">
    {data.steps.map((x) => (
      <li key={x.label} data-done={x.done}>
        <b>{t(x.label)}</b>
        <small>{x.by && t(x.by)}</small>
        <small>{x.at ? fullDate(x.at) : !x.done && t("Not yet")}</small>
      </li>
    ))}
  </ol>
);
function Line({ l, data, show, t }) {
  const q = (v) => quantity(v, t(l.unit)),
    sent = data.truck.dispatchedAt ? l.dispatchedMilli : l.quantityMilli,
    parts = [
      ["Good", l.goodMilli],
      ["Damaged", l.damagedMilli],
      ["Short", l.shortMilli],
    ].filter(([, v]) => v > 0);
  const settle = (part, label) => (
    <button type="button" onClick={() => show(`settle:${part}:${l.id}`)}>
      {t(label)}
    </button>
  );
  return (
    <li>
      <div>
        <b>{l.item}</b>
        <span>{q(sent)}</span>
      </div>
      <small>
        {[
          l.toItem !== l.item && t("Received as") + " " + l.toItem,
          l.toWbsCode,
          l.toWbsName,
          sent !== l.quantityMilli && t("Asked") + " " + q(l.quantityMilli),
          ...l.words.map(t),
        ]
          .filter(Boolean)
          .join(" · ")}
      </small>
      {l.gateWords && (
        <small className="procGate" data-tone={gateTone(l.gateResult)}>
          {t(l.gateWords)}
        </small>
      )}
      {parts.length > 0 && (
        <dl className="storesFigures">
          {parts.map(([label, v]) => (
            <div key={label}>
              <dt>{t(label)}</dt>
              <dd>{q(v)}</dd>
            </div>
          ))}
        </dl>
      )}
      {l.note && <small>{l.note}</small>}
      {["short", "damaged"].map((part) => {
        const x = l.settled[part],
          off = part === "short" ? l.writeOff : l.damageOff;
        return (
          x && (
            <small key={part} className={x.how ? "" : "procLate"}>
              {t(part === "short" ? "Lost in transit" : "In the Damaged bin")}
              {": "}
              {x.how
                ? [t(x.words), fullDate(x.on), x.note].join(" · ")
                : off
                  ? off.reference + " " + t("waits for its approval")
                  : t("To settle")}
            </small>
          )
        );
      })}
      {(l.canClaimShort ||
        l.canWriteOff ||
        l.canClaimDamaged ||
        l.canWriteOffDamaged) && (
        <div className="finButtons procStart">
          {l.canClaimShort && settle("SHORT-CLAIM", "Claim what is short")}
          {l.canWriteOff &&
            settle("SHORT-WRITE_OFF", "Write off what is short")}
          {l.canClaimDamaged &&
            settle("DAMAGED-CLAIM", "Claim what is damaged")}
          {l.canWriteOffDamaged &&
            settle("DAMAGED-WRITE_OFF", "Write off what is damaged")}
        </div>
      )}
    </li>
  );
}
function Papers({ data, actor, t }) {
  const [printing, print] = useState(false),
    counts = [
      ["Photos at dispatch", "DISPATCH", data.photoCounts.dispatch],
      ["Photos at arrival", "ARRIVAL", data.photoCounts.arrival],
    ];
  return (
    <section className="panel padBox storesDocs">
      <h2>{t("Documents")}</h2>
      <ul>
        {data.truck.dispatchedAt && data.amountPaise !== null && (
          <li>
            <b>{t("Delivery challan")}</b>
            <small>{data.truck.challanNo}</small>
            <div>
              <button type="button" onClick={() => print(true)}>
                <Printer size={16} aria-hidden="true" /> {t("Print")}
              </button>
            </div>
          </li>
        )}
        {counts
          .filter(([, , n]) => n > 0)
          .map(([label, purpose, n]) => {
            const seen = data.photos.filter((p) => p.purpose === purpose);
            return (
              <li key={purpose}>
                <b>{t(label)}</b>
                <small>
                  {n} {!seen.length && "· " + t("Kept by the other site")}
                </small>
                <div>
                  {seen.map((p, i) => (
                    <a
                      key={p.id}
                      className="procCall"
                      href={p.previewUrl}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {t("Open")} {seen.length > 1 && i + 1}
                    </a>
                  ))}
                </div>
              </li>
            );
          })}
      </ul>
      {printing && (
        <PrintSheet
          path={"inv/transfers/" + data.id + "/challan"}
          fileName={data.reference + "-challan.pdf"}
          language={actor.language}
          close={() => print(false)}
          t={t}
        />
      )}
    </section>
  );
}
// "Site expense voucher SEV-01": the kind of paper in the person's language.
const paper = (source, t) => {
  const kind = Object.values(costSources).find((x) => source.startsWith(x));
  return kind ? source.replace(kind, t(kind)) : source;
};
// The costing rule with the figures of this transfer.
function Costing({ data, t }) {
  const gst = data.gst;
  return (
    <section className="panel padBox storesCosting">
      <h2>{t("How this is costed")}</h2>
      <p>
        {t(
          "The average rate of the sending store at dispatch, plus the transfer costs. No mark-up.",
        )}
      </p>
      {data.lines
        .filter((l) => l.costing)
        .map((l) => {
          const c = l.costing,
            q = (v) => quantity(v, t(l.unit)),
            each = " " + t("per") + " " + t(l.unit);
          return (
            <dl key={l.id} aria-label={l.item}>
              {data.lines.length > 1 && <h3>{l.item}</h3>}
              {[
                [
                  data.truck.dispatchedAt
                    ? "Value at dispatch"
                    : "Value at today's average",
                  c.valuePaise,
                  q(c.sentMilli) + " × " + cash(c.ratePaise),
                ],
                [
                  "Transfer costs",
                  c.costPaise,
                  data.borneBy === data.toProject
                    ? t("Borne by the receiving project")
                    : t("Borne by the sending project"),
                ],
                ["Landed value", c.landedPaise, cash(c.landedRatePaise) + each],
                c.good.milli > 0 && [
                  "Good, into the store",
                  c.good.paise,
                  q(c.good.milli),
                ],
                c.damaged.milli > 0 && [
                  "Damaged, into the Damaged bin",
                  c.damaged.paise,
                  q(c.damaged.milli),
                ],
                c.short.milli > 0 && [
                  "Short, lost in transit",
                  c.short.paise,
                  q(c.short.milli),
                ],
                [
                  "Receiving store before",
                  c.before.paise,
                  q(c.before.milli) + " · " + cash(c.before.ratePaise) + each,
                ],
                [
                  c.expected
                    ? "Receiving store if all arrives"
                    : "Receiving store after",
                  c.after.paise,
                  q(c.after.milli) + " · " + cash(c.after.ratePaise) + each,
                ],
              ]
                .filter(Boolean)
                .map(([label, amount, how]) => (
                  <div key={label}>
                    <dt>
                      {t(label)}
                      <small>{how}</small>
                    </dt>
                    <dd>{cash(amount)}</dd>
                  </div>
                ))}
            </dl>
          );
        })}
      {data.costs.length > 0 && (
        <Rows
          title="Transfer costs entered"
          rows={data.costs.map((c) => [
            c.id,
            t(c.label),
            paper(c.source, t) + " · " + fullDate(c.on),
            c.amountPaise,
          ])}
          t={t}
        />
      )}
      {data.ledger.length > 0 ? (
        <Rows
          title="Entries in the project cost"
          rows={data.ledger.map((e) => [
            e.id,
            t(e.words),
            [e.project, e.wbsCode, e.item].filter(Boolean).join(" · "),
            e.amountPaise,
          ])}
          t={t}
        />
      ) : (
        <p>{t("The cost of both projects changes on receipt.")}</p>
      )}
      {gst && (
        <p>
          {gst.supply
            ? [
                t("Stock transfer invoice"),
                cash(gst.valuePaise) +
                  " + " +
                  gst.kind +
                  " " +
                  gst.percent.join(", ") +
                  "% " +
                  cash(gst.taxPaise),
                t(gst.drafted ? "Draft with Finance" : "Made at dispatch"),
                t("GST is not part of the stock cost"),
              ].join(" · ")
            : t(gst.words)}
        </p>
      )}
    </section>
  );
}
const Rows = ({ title, rows, t }) => (
  <>
    <h3>{t(title)}</h3>
    <dl>
      {rows.map(([id, label, how, amount]) => (
        <div key={id}>
          <dt>
            {label}
            <small>{how}</small>
          </dt>
          <dd>{cash(amount)}</dd>
        </div>
      ))}
    </dl>
  </>
);
const useSheetSend = (path, photos, done, t) => {
  const { busy, send, error } = useSend(path, t),
    [failed, fail] = useState("");
  return {
    busy,
    error: error || (failed && <p role="alert">{t(failed)}</p>),
    async submit(to, body) {
      fail("");
      try {
        const sent = await photos.send();
        await send(to, "POST", { ...body, photos: sent }, done);
      } catch (e) {
        fail(e.message);
      }
    },
  };
};
function Dispatch({ data, actor, close, done, t }) {
  const photos = usePhotos(),
    { busy, error, submit } = useSheetSend(
      "inv/transfers/" + data.id,
      photos,
      done,
      t,
    );
  return (
    <Sheet label={t("Dispatch")} {...{ close, t }}>
      <Fields
        {...{ busy, error, t }}
        label="Dispatch"
        disabled={!photos.photos.length}
        submit={(f) =>
          submit("/dispatch", {
            challanNo: f.challanNo,
            vehicleNo: f.vehicleNo,
            driverName: f.driverName,
            driverPhone: f.driverPhone || undefined,
            ewayBillNo: f.ewayBillNo || undefined,
            lines: data.lines.map((l) => ({
              lineId: l.id,
              quantityMilli: milli(f[l.id] || 0),
            })),
          })
        }
      >
        {data.lines.map((l) => (
          <label key={l.id}>
            {l.item} ({t(l.unit)}) · {t("Approved")}{" "}
            {quantity(l.quantityMilli, t(l.unit))}
            <input
              name={l.id}
              type="number"
              inputMode="decimal"
              required
              min="0"
              step="0.001"
              max={l.quantityMilli / 1000}
              defaultValue={l.quantityMilli / 1000}
            />
          </label>
        ))}
        <label>
          {t("Challan number")}
          <input
            name="challanNo"
            maxLength={40}
            defaultValue={data.truck.challanNo}
          />
        </label>
        <label>
          {t("Vehicle number")}
          <input name="vehicleNo" required maxLength={20} />
        </label>
        <label>
          {t("Name of the driver")}
          <input name="driverName" required maxLength={80} />
        </label>
        <label>
          {t("Mobile of the driver")}
          <input
            name="driverPhone"
            type="tel"
            inputMode="numeric"
            pattern="[0-9]{10}"
            maxLength={10}
          />
        </label>
        <label>
          {t(
            data.gst?.eway
              ? "E-way bill number, needed for this value"
              : "E-way bill number",
          )}
          <input
            name="ewayBillNo"
            inputMode="numeric"
            pattern="[0-9]{12}"
            maxLength={12}
            required={!!data.gst?.eway}
          />
        </label>
        <PhotoRow
          {...{ actor, t }}
          project={data.project}
          taken={photos}
          purposes={[["DISPATCH", "Photo of the loaded truck"]]}
        />
      </Fields>
    </Sheet>
  );
}
const blankCost = () => ({
  key: crypto.randomUUID(),
  kind: "FREIGHT",
  amount: "",
  sourceType: "VOUCHER",
  sourceId: "",
});
const costsBody = (costs) =>
  costs
    .filter((c) => Number(c.amount) > 0)
    .map(({ kind, amount, sourceType, sourceId }) => ({
      kind,
      amountPaise: paise(amount),
      sourceType,
      sourceId,
    }));
// Freight, loading and the like, each with the paper it comes from.
function Costs({ costs, change, t }) {
  const set = (key, next) =>
    change(costs.map((c) => (c.key === key ? { ...c, ...next } : c)));
  return (
    <fieldset className="storesCosts">
      <legend>{t("Transfer costs")}</legend>
      {costs.map((c, i) => (
        <div
          key={c.key}
          className="storesPairs"
          role="group"
          aria-label={t("Transfer cost") + " " + (i + 1)}
        >
          <label>
            {t("Cost for")}
            <select
              value={c.kind}
              onChange={(e) => set(c.key, { kind: e.target.value })}
            >
              {Object.entries(transferCosts).map(([key, label]) => (
                <option key={key} value={key}>
                  {t(label)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("Amount ₹")}
            <input
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              value={c.amount}
              onChange={(e) => set(c.key, { amount: e.target.value })}
            />
          </label>
          <label>
            {t("Paper")}
            <select
              value={c.sourceType}
              onChange={(e) => set(c.key, { sourceType: e.target.value })}
            >
              {Object.entries(costSources).map(([key, label]) => (
                <option key={key} value={key}>
                  {t(label)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("Paper number")}
            <input
              value={c.sourceId}
              maxLength={60}
              required={Number(c.amount) > 0}
              onChange={(e) => set(c.key, { sourceId: e.target.value })}
            />
          </label>
        </div>
      ))}
      <button type="button" onClick={() => change([...costs, blankCost()])}>
        {t("Add a cost")}
      </button>
    </fieldset>
  );
}
function Receive({ data, actor, close, done, t }) {
  const photos = usePhotos(),
    lines = data.lines.filter((l) => l.dispatchedMilli),
    [costs, change] = useState(() => [blankCost()]),
    [given, give] = useState(() =>
      Object.fromEntries(
        lines.map((l) => [
          l.id,
          { good: String(l.dispatchedMilli / 1000), damaged: "", short: "" },
        ]),
      ),
    ),
    { busy, error, submit } = useSheetSend(
      "inv/transfers/" + data.id,
      photos,
      done,
      t,
    );
  const of = (l, part) => milli(given[l.id][part] || 0),
    all = (l) => of(l, "good") + of(l, "damaged") + of(l, "short"),
    fits = lines.every((l) => all(l) === l.dispatchedMilli);
  // Good is what is left of the load until the person says otherwise.
  const set = (l, part, value) => {
    const next = { ...given[l.id], [part]: value };
    if (part !== "good")
      next.good = String(
        Math.max(
          0,
          l.dispatchedMilli - milli(next.damaged || 0) - milli(next.short || 0),
        ) / 1000,
      );
    give({ ...given, [l.id]: next });
  };
  return (
    <Sheet label={t("Receive")} {...{ close, t }}>
      <Fields
        {...{ busy, error, t }}
        label="Receive"
        disabled={!photos.photos.length || !fits}
        submit={(f) =>
          submit("/receive", {
            lines: lines.map((l) => ({
              lineId: l.id,
              goodMilli: of(l, "good"),
              damagedMilli: of(l, "damaged"),
              shortMilli: of(l, "short"),
              note: f[l.id] || undefined,
            })),
            costs: costsBody(costs),
          })
        }
      >
        {lines.map((l) => (
          <div key={l.id} className="storesWhat">
            <b>{l.toItem}</b>
            <small>
              {t("Dispatched")} {quantity(l.dispatchedMilli, t(l.unit))}
            </small>
            <div className="storesThree">
              {[
                ["good", "Good"],
                ["damaged", "Damaged"],
                ["short", "Short"],
              ].map(([part, label]) => (
                <label key={part}>
                  {t(label)}
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.001"
                    max={l.dispatchedMilli / 1000}
                    value={given[l.id][part]}
                    onChange={(e) => set(l, part, e.target.value)}
                  />
                </label>
              ))}
            </div>
            {all(l) !== l.dispatchedMilli && (
              <small className="procLate" role="status">
                {t("Good, damaged and short together must be")}{" "}
                {quantity(l.dispatchedMilli, t(l.unit))}
              </small>
            )}
            {of(l, "damaged") + of(l, "short") > 0 && (
              <label>
                {t("What is damaged or short")}
                <input name={l.id} required maxLength={300} />
              </label>
            )}
          </div>
        ))}
        <PhotoRow
          {...{ actor, t }}
          project={data.toProject}
          taken={photos}
          purposes={[["ARRIVAL", "Photo of the material"]]}
        />
        <Costs {...{ costs, change, t }} />
        <small>{t("Costs can also be added up to 30 days later.")}</small>
      </Fields>
    </Sheet>
  );
}
function LateCosts({ data, close, done, t }) {
  const { busy, error, send } = useSend("inv/transfers/" + data.id, t),
    [costs, change] = useState(() => [blankCost()]);
  return (
    <Sheet label={t("Add transfer costs")} {...{ close, t }}>
      <Fields
        {...{ busy, error, t }}
        label="Save"
        disabled={!costsBody(costs).length}
        submit={() => send("/costs", "POST", { costs: costsBody(costs) }, done)}
      >
        <p>
          {t("Until")} {fullDate(data.costsUntil)}.{" "}
          {t(
            "The stock takes its share. The share of what was issued goes to the works it was issued to.",
          )}
        </p>
        <Costs {...{ costs, change, t }} />
      </Fields>
    </Sheet>
  );
}
function Settle({ id, line, part: chosen, close, done, t }) {
  const { busy, error, send } = useSend("inv/transfers/" + id, t),
    [part, how] = chosen.split("-");
  return (
    <Sheet label={t(settledWords[how])} {...{ close, t }}>
      <Fields
        {...{ busy, error, t }}
        label="Save"
        submit={(f) =>
          send(
            "/settle",
            "POST",
            { lineId: line.id, part, how, note: f.note },
            done,
          )
        }
      >
        <p>
          {line.item} · {t(part === "SHORT" ? "Short" : "Damaged")}{" "}
          {quantity(
            part === "SHORT" ? line.shortMilli : line.damagedMilli,
            t(line.unit),
          )}
        </p>
        {how === "WRITE_OFF" && (
          <p>
            {t(
              part === "SHORT"
                ? "An adjustment goes for approval. The loss is a cost of the sending project."
                : "An adjustment goes for approval. The loss is a cost of the receiving project.",
            )}
          </p>
        )}
        <label>
          {t("Reason")}
          <input name="note" required minLength={3} maxLength={300} />
        </label>
      </Fields>
    </Sheet>
  );
}
