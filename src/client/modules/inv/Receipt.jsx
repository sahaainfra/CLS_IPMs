import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import {
  approvalsPath,
  exceptionType,
  grnPhotos,
  grnType,
  receiptsPath,
} from "../../../shared/stores";
import { ordersPath } from "../../../shared/procurement";
import { cash } from "../../../shared/rupees";
import { api } from "../../platform/api/client";
import { sendFile } from "../../platform/files/upload";
import { PhotoField } from "../../platform/forms/capture";
import { useServerData } from "../../platform/shell/useNavigation";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { fullDate } from "../fin/words";
import { milli, paise, plain, Shell, useSend } from "../proc/parts";
import { PaperProtocol } from "./PaperProtocol";
import { amounts, blank, Photos, Quantities } from "./ReceiptForm";
import { quantity } from "./words";
export function Receipt({ actor, route, go, scope, hasPath, t }) {
  const phone = usePhone(),
    [version, refresh] = useState(0),
    [sheet, show] = useState(""),
    [photoError, fail] = useState(""),
    { busy, send, error: refused } = useSend("inv/grns/" + route.id, t);
  const { data, error } = useServerData(
    true,
    "inv/grns/" + route.id,
    "",
    undefined,
    String(version),
    true,
  );
  const title = t("Goods received"),
    back = () => go(receiptsPath, "All", "", scope, { q: "list" }),
    again = () => {
      show("");
      refresh((n) => n + 1);
    };
  if (!data) return <Shell {...{ title, back, error, t }} />;
  const draft = ["DRAFT", "RETURNED"].includes(data.state),
    waits = data.noPo && data.state === "POSTED" && !data.noPo.settled;
  const act = (path, label, primary = true, disabled = false) => (
    <button
      key={path}
      className={primary ? "primary" : ""}
      disabled={busy || disabled}
      onClick={() => send(path, "POST", {}, again)}
    >
      {t(label)}
    </button>
  );
  const open = (name, label, primary = false) => (
    <button
      key={name}
      className={primary ? "primary" : ""}
      disabled={busy}
      onClick={() => show(name)}
    >
      {t(label)}
    </button>
  );
  const buttons = [
    data.canPost && act("/post", "Post receipt", true, !!data.blocked),
    data.canPost && open("change", "Edit"),
    data.canCheck && act("/check", "Measurement is right"),
    data.canCheck && open("disagree", "Send back"),
    data.canAcceptVendor && act("/vendor-ok", "Receive from this supplier"),
    data.canAskOrder && act("/needs-po", "Needs a PO", false),
    waits && data.canLink && hasPath(ordersPath) && (
      <button
        key="make"
        className="primary"
        onClick={() =>
          go(ordersPath, "All", "new", data.project, { q: "GRN~" + data.id })
        }
      >
        {t("Make the PO")}
      </button>
    ),
    waits && data.canLink && open("link", "Link a PO"),
    data.noPo?.canGive &&
      !data.noPo.settled &&
      open("give", "Give what is missing"),
    waits && data.noPo.canReturn && open("return", "Return"),
    waits && data.noPo.canClose && open("close", "Close without a PO"),
    waits &&
      data.noPo.canStop &&
      (data.noPo.useState === "OPEN"
        ? open("stop", "Stop use")
        : act("/no-po/use-again", "Use again", false)),
  ].filter(Boolean);
  async function add(purpose, photo) {
    fail("");
    const key = crypto.randomUUID();
    try {
      const { id } = await sendFile({ ...photo, key });
      await api("inv/grns/" + data.id + "/files", {
        method: "POST",
        key,
        body: { purpose, fileId: id },
      });
      again();
    } catch (e) {
      fail(e.message);
    }
  }
  const linked = data.links.filter((k) =>
      ["ACTIVE", "PLANNED"].includes(k.state),
    ),
    flow = [
      [grnType, data.waitingWith && !data.checkedBy],
      [exceptionType, !!data.exceptionReason],
    ].find(([, on]) => on)?.[0];
  return (
    <div className="finMaster procPage procOrder storesPage">
      <PageHeader
        t={t}
        title={data.reference}
        parent={title}
        back={back}
        status={t(data.label)}
        primary={buttons.length > 0 && <>{buttons}</>}
        phoneAction
      />
      {route.q === "saved" && waits && (
        <p className="panel padBox" role="status">
          {t(
            "Received. PO awaited. " +
              (data.noPo.whose.join(", ") || "Procurement") +
              " has been told.",
          )}{" "}
          {data.lines
            .map((l) =>
              l.stopped
                ? l.item + ": " + t(l.stopped)
                : t("May be used now") +
                  ": " +
                  quantity(l.leftMilli, t(l.unit)),
            )
            .join(" · ")}
        </p>
      )}
      {data.blocked && (
        <p className="panel padBox storesBand" role="status">
          {t(data.blocked)}
        </p>
      )}
      {data.waitingWith && (
        <p className="panel padBox storesBand">
          {t("Waiting with")} {data.waitingWith.names.join(", ")}
          {data.exceptionReason && <small>{t(data.exceptionReason)}</small>}
        </p>
      )}
      {waits && <Band {...{ data, t }} />}
      {data.noPo?.settled && (
        <p className="panel padBox storesBand">
          <b>{t("Received before the PO")}</b>
        </p>
      )}
      {linked.map((k) => (
        <Linked key={k.id} {...{ k, data, go, hasPath, show, t }} />
      ))}
      {refused}
      {photoError && <p role="alert">{t(photoError)}</p>}
      <Facts {...{ data, go, hasPath, t }} />
      <Lines {...{ data, show, t }} />
      <section className="panel padBox storesStrip">
        <h2>{t("Photos")}</h2>
        {data.photos.length > 0 && (
          <div>
            {data.photos.map((p) => (
              <a
                key={p.id}
                href={p.downloadUrl}
                target="_blank"
                rel="noreferrer"
              >
                <img
                  src={p.previewUrl}
                  alt={t(grnPhotos[p.purpose] ?? "Going out")}
                />
                <small>{t(grnPhotos[p.purpose] ?? "Going out")}</small>
              </a>
            ))}
          </div>
        )}
        {data.canPost && (
          <Photos
            actor={actor}
            project={data.project}
            photos={{}}
            purposes={Object.keys(grnPhotos)}
            add={add}
            t={t}
          />
        )}
        {!draft && !data.photos.length && <small>{t("No photo yet")}</small>}
      </section>
      <div className="finButtons procStart">
        <a
          className="procCall"
          href={"/api/v1/inv/grns/" + data.id + "/print"}
          download
        >
          {t("Goods receipt note")} {t("PDF")}
        </a>
      </div>
      {(flow || hasPath(approvalsPath)) && (
        <PaperProtocol
          key={version}
          docType={flow || grnType}
          docId={data.id}
          language={actor.language}
          onChange={again}
        />
      )}
      {phone && buttons.length > 0 && (
        <PhoneActionBar t={t}>{buttons}</PhoneActionBar>
      )}
      {sheet && (
        <Action
          key={sheet}
          {...{ sheet, data, actor, t }}
          close={() => show("")}
          done={again}
        />
      )}
    </div>
  );
}
function Band({ data, t }) {
  const n = data.noPo;
  return (
    <section className="panel padBox storesBand" data-tone="Waiting">
      <b>
        {t("PO awaited")}, {t("day")} {n.day}
      </b>
      <span>
        {n.usedMilli > 0 &&
          quantity(n.usedMilli, t(n.unit)) + " " + t("used") + " · "}
        {t("The supplier's bill waits for this PO")}
      </span>
      {n.where && (
        <small>
          {t(n.where)}
          {n.whose.length > 0 && " · " + n.whose.join(", ")}
        </small>
      )}
      {data.promisedOn && (
        <small>
          {t("Promised")} {fullDate(data.promisedOn)}
        </small>
      )}
      {n.useState !== "OPEN" && (
        <small className="procLate">
          {n.useState === "STOPPED"
            ? t("Use stopped by the Project Manager") + ": " + n.useReason
            : t("PO awaited, waits for the Project Manager's OK")}
        </small>
      )}
      {n.closing.length > 0 && (
        <small>
          {t("Close without a PO")}: {t("Waiting for approval")}
        </small>
      )}
    </section>
  );
}
const signed = (v) => (v < 0 ? "−" : "+") + cash(Math.abs(v));
function Linked({ k, data, go, hasPath, show, t }) {
  const planned = k.state === "PLANNED";
  return (
    <section
      className="panel padBox storesBand"
      data-tone={planned ? "Waiting" : "Done"}
    >
      <b>
        {t(planned ? "Order waits for approval" : "PO linked")} ·{" "}
        {hasPath(ordersPath) ? (
          <button
            type="button"
            className="finLink"
            onClick={() => go(ordersPath, "All", k.orderId, data.project)}
          >
            {k.reference}
          </button>
        ) : (
          k.reference
        )}
      </b>
      <span>
        {quantity(k.quantityMilli, t(k.unit))}
        {k.counted &&
          " (" + quantity(k.counted.quantityMilli, t(k.counted.unit)) + ")"}
        {" · "}
        {planned
          ? t("Linked by itself when the order is approved")
          : fullDate(k.linkedOn)}
        {!planned &&
          k.orderRatePaise !== undefined &&
          " · " +
            t("Rate") +
            " " +
            cash(k.provisionalRatePaise) +
            (k.counted ? " / " + t(k.unit) : "") +
            " → " +
            cash(k.orderRatePaise) +
            (k.counted ? " / " + t(k.counted.unit) : "")}
      </span>
      {!planned && k.differencePaise !== undefined && (
        <small>
          {t("Difference")} {signed(k.differencePaise)} · {t("To the stock")}{" "}
          {signed(k.stockPaise)} · {t("To the work done")} {signed(k.usedPaise)}
        </small>
      )}
      {k.canReverse && (
        <span>
          <button type="button" onClick={() => show("reverse~" + k.id)}>
            {t("Undo the link")}
          </button>
        </span>
      )}
    </section>
  );
}
function Facts({ data, go, hasPath, t }) {
  const rows = [
    [
      "Supplier",
      data.vendor + (data.vendorToAdd ? " · " + t("Supplier to add") : ""),
    ],
    [
      "Order no.",
      data.order ? (
        data.order.open && hasPath(ordersPath) ? (
          <button
            type="button"
            className="finLink"
            onClick={() => go(ordersPath, "All", data.order.id, data.project)}
          >
            {data.order.reference}
          </button>
        ) : (
          data.order.reference
        )
      ) : data.kind === "CASH" ? (
        t("Cash purchase")
      ) : (
        ""
      ),
    ],
    ["Received on", fullDate(data.receivedOn)],
    ["Store", data.store.name],
    [
      "Challan",
      [data.challanNo, data.challanDate && fullDate(data.challanDate)]
        .filter(Boolean)
        .join(" · "),
    ],
    ["Vehicle no.", data.vehicleNo],
    ["Received by", data.receivedBy],
    [
      "Checked by",
      data.checkedBy && data.checkedBy + " · " + fullDate(data.checkedOn),
    ],
    [
      "Who ordered it",
      data.kind === "AWAITED" && (data.orderedBy ?? t("Not known")),
    ],
    ["Phone on the challan", data.supplierPhone],
    ["Reason", data.kind === "CASH" && data.reason],
    ["Value", data.amountPaise > 0 && cash(data.amountPaise)],
  ];
  return (
    <dl className="panel padBox finDimensions">
      {rows
        .filter(([, v]) => v)
        .map(([label, v]) => (
          <div key={label}>
            <dt>{t(label)}</dt>
            <dd>{v}</dd>
          </div>
        ))}
    </dl>
  );
}
const qualityTone = {
  FAILED: "Late",
  PASSED: "Done",
  HOLD: "Waiting",
  NO_REPORT: "Waiting",
};
function Lines({ data, show, t }) {
  return (
    <ul className="panel procCards storesLines">
      {data.typed.map((x) => (
        <li key={x.id}>
          <div>
            <b>{x.name}</b>
            <span className="status Waiting">{t("Item code to come")}</span>
          </div>
          <span>{quantity(x.acceptedMilli, t(x.unit))}</span>
        </li>
      ))}
      {data.lines.map((l) => (
        <li key={l.id}>
          <div>
            <b>{l.item}</b>
            {l.quality && l.qualityState !== "NO_TEST" && (
              <span className={"status " + qualityTone[l.qualityState]}>
                {t(l.quality)}
              </span>
            )}
          </div>
          <dl className="storesFigures">
            {[
              ["Delivered", l.deliveredMilli, l.counted?.deliveredMilli],
              ["Accepted", l.acceptedMilli, l.counted?.acceptedMilli],
              ["Short", l.shortMilli, l.counted?.shortMilli],
              ["Rejected", l.rejectedMilli, l.counted?.rejectedMilli],
              ["Used", l.usedMilli],
            ]
              .filter(([label, v, n]) => v || n || label === "Accepted")
              .map(([label, v, n]) => (
                <div key={label}>
                  <dt>{t(label)}</dt>
                  <dd>
                    {n != null && (
                      <span className="storesCounted">
                        {quantity(n, t(l.counted.unit))}
                      </span>
                    )}
                    {quantity(v, t(l.unit))}
                  </dd>
                </div>
              ))}
            {l.ratePaise !== null && data.state === "POSTED" && (
              <div>
                <dt>{t(l.rateWord ?? "Rate")}</dt>
                <dd>
                  {l.counted && (
                    <span className="storesCounted">
                      {cash(l.counted.ratePaise)} / {t(l.counted.unit)}
                    </span>
                  )}
                  {cash(l.ratePaise)}
                  {l.counted && " / " + t(l.unit)} · {cash(l.valuePaise)}
                </dd>
              </div>
            )}
          </dl>
          {l.rejectReason && (
            <small>
              {t("Rejected")}: {t(l.rejectReason)}
            </small>
          )}
          {l.schedule && (
            <small>
              {t("Delivery")} {fullDate(l.schedule.dueOn)} ·{" "}
              {t(l.schedule.label)} ·{" "}
              {(l.schedule.receivedMilli / 1000).toFixed(3)} /{" "}
              {quantity(l.schedule.quantityMilli, t(l.schedule.unit))}
            </small>
          )}
          <small>
            {l.wbsCode ?? t("Work to be given")}
            {l.bin && " · " + t("Bin") + " " + l.bin}
            {l.madeOn &&
              " · " +
                t("Made") +
                " " +
                fullDate(l.madeOn) +
                " · " +
                t(`${l.ageDays} days old`)}
          </small>
          {l.qualityBy && (
            <small>
              {[
                l.testReport,
                l.qualityBy,
                fullDate(l.qualityOn),
                l.qualityReason,
              ]
                .filter(Boolean)
                .join(" · ")}
            </small>
          )}
          {l.qualityState === "FAILED" && l.usedIn.length > 0 && (
            <small className="procLate">
              {t("Used already")}:{" "}
              {l.usedIn
                .map((u) =>
                  [u.docNo, u.wbsCode, quantity(u.quantityMilli, t(l.unit))]
                    .filter(Boolean)
                    .join(" · "),
                )
                .join("; ")}
            </small>
          )}
          {((data.canTest &&
            ["HOLD", "NO_REPORT", "PASSED"].includes(l.qualityState)) ||
            (data.canRelease && l.qualityState === "HOLD")) && (
            <div>
              <button type="button" onClick={() => show("quality~" + l.id)}>
                {t(data.canTest ? "Test result" : "Release")}
              </button>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
const titles = {
  change: "Edit",
  disagree: "Send back",
  link: "Link a PO",
  give: "Give what is missing",
  return: "Return",
  close: "Close without a PO",
  stop: "Stop use",
  quality: "Test result",
  reverse: "Undo the link",
};
// Every small form of the receipt opens in one sheet.
function Action({ sheet, data, actor, close, done, t }) {
  const [name, id] = sheet.split("~"),
    base = "inv/grns/" + data.id,
    { busy, send, error } = useSend(
      name === "reverse" ? "inv/grn-links/" + id : base,
      t,
    );
  const Form =
      {
        change: Change,
        link: Link,
        give: Give,
        return: Back,
        close: Back,
        quality: Quality,
      }[name] ?? Why,
    label = t(name === "quality" && !data.canTest ? "Release" : titles[name]);
  return (
    <Sheet {...{ label, close, t }}>
      <Form
        {...{ name, id, data, actor, busy, error, t }}
        send={(path, method, body) => send(path, method, body, done)}
      />
    </Sheet>
  );
}
export function Sheet({ label, close, children, t }) {
  const ref = useRef(null);
  useEffect(() => {
    ref.current.showModal();
  }, []);
  return (
    <dialog ref={ref} className="kitSheet" aria-label={label} onClose={close}>
      <div className="heading">
        <h2>{label}</h2>
        <button
          type="button"
          aria-label={t("Close")}
          onClick={() => ref.current.close()}
        >
          <X size={18} />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export const Fields = ({
  submit,
  busy,
  error,
  label,
  disabled = false,
  children,
  t,
}) => (
  <form
    className="sheetContents procEnd"
    onSubmit={(e) => {
      e.preventDefault();
      submit(Object.fromEntries(new FormData(e.currentTarget)));
    }}
  >
    {children}
    {error}
    <button className="primary" disabled={busy || disabled}>
      {t(label)}
    </button>
  </form>
);
const Reason = ({ t, required = true }) => (
  <label>
    {t("Reason")}
    <textarea
      name="reason"
      rows={2}
      required={required}
      minLength={10}
      maxLength={500}
    />
  </label>
);
function Why({ name, send, busy, error, t }) {
  const run = {
    disagree: (f) =>
      send("/check", "POST", { agree: false, comment: f.reason }),
    stop: (f) => send("/no-po/stop-use", "POST", f),
    reverse: (f) => send("/reverse", "POST", f),
  }[name];
  return (
    <Fields submit={run} label={titles[name]} {...{ busy, error, t }}>
      <Reason t={t} />
    </Fields>
  );
}
function Quality({ id, data, send, busy, error, t }) {
  const line = data.lines.find((l) => l.id === id),
    results = [
      ...(data.canTest
        ? [
            ["PASSED", "Test passed"],
            ["FAILED", "Test failed: do not use"],
          ]
        : []),
      ...(line.qualityState === "HOLD"
        ? [["NO_REPORT", "Release without a report"]]
        : []),
    ],
    [result, choose] = useState(results[0][0]);
  return (
    <Fields
      label="Save"
      {...{ busy, error, t }}
      submit={(f) =>
        send("/lines/" + id + "/release", "POST", { ...f, result })
      }
    >
      <p>{line.item}</p>
      <label>
        {t("Result")}
        <select value={result} onChange={(e) => choose(e.target.value)}>
          {results.map(([key, label]) => (
            <option key={key} value={key}>
              {t(label)}
            </option>
          ))}
        </select>
      </label>
      {result === "NO_REPORT" ? (
        <>
          <p>{t("The line becomes No test report, never Test passed.")}</p>
          <Reason t={t} />
        </>
      ) : (
        <label>
          {t("Test report no.")}
          <input name="testReport" required maxLength={60} />
        </label>
      )}
    </Fields>
  );
}
function Change({ data, send, busy, error, t }) {
  const [lines, set] = useState(() =>
    data.lines.map((l) => {
      // Counted in the order's unit, also when it is changed.
      const n = l.counted ?? l;
      return {
        ...blank,
        id: l.id,
        delivered: plain(n.deliveredMilli, 1000),
        accepted:
          n.acceptedMilli === n.deliveredMilli
            ? ""
            : String(n.acceptedMilli / 1000),
        rest: n.rejectedMilli ? "REJECTED" : "SHORT",
        reason: l.rejectReason ?? "",
        madeOn: l.madeOn ?? "",
        weighed: plain(l.weighedMilli, 1000),
      };
    }),
  );
  return (
    <Fields
      label="Save"
      {...{ busy, error, t }}
      submit={(f) =>
        send("", "PATCH", {
          ...f,
          version: data.version,
          lines: lines.map((l) => ({ id: l.id, ...amounts(l) })),
        })
      }
    >
      {data.lines.map((l, i) => (
        <fieldset key={l.id} className="fields finForm">
          <b className="wide">{l.item}</b>
          <Quantities
            value={lines[i]}
            unit={t(l.counted?.unit ?? l.unit)}
            stock={
              l.counted && {
                unit: l.unit,
                factorMicro: l.counted.factorMicro,
              }
            }
            shelfLifeDays={l.madeOn ? 1e6 : 0}
            today={data.receivedOn}
            change={(next) =>
              set((all) =>
                all.map((x) => (x.id === l.id ? { ...x, ...next } : x)),
              )
            }
            t={t}
          />
        </fieldset>
      ))}
      <label>
        {t("Challan no.")}
        <input
          name="challanNo"
          defaultValue={data.challanNo ?? ""}
          maxLength={40}
        />
      </label>
      <label>
        {t("Challan date")}
        <input
          type="date"
          name="challanDate"
          defaultValue={data.challanDate ?? ""}
        />
      </label>
      <label>
        {t("Vehicle no.")}
        <input
          name="vehicleNo"
          defaultValue={data.vehicleNo ?? ""}
          maxLength={20}
        />
      </label>
    </Fields>
  );
}
// Return to the supplier, or the quantity and rate that may be paid.
function Back({ name, data, actor, send, busy, error, t }) {
  const open = data.lines.filter((l) => name === "close" || l.leftMilli > 0),
    [id, choose] = useState(open[0]?.id ?? ""),
    [photo, keep] = useState(null),
    [failed, fail] = useState(""),
    line = open.find((l) => l.id === id),
    returning = name === "return";
  if (!line)
    return <p className="sheetContents">{t("Nothing is left to go back")}</p>;
  const most = returning
    ? Math.min(line.leftMilli, data.noPo.openMilli)
    : data.noPo.openMilli;
  async function submit(f) {
    fail("");
    const body = {
      lineId: id,
      quantityMilli: milli(f.quantity),
      reason: f.reason,
      vehicleNo: f.vehicleNo,
      ratePaise: returning ? undefined : paise(f.rate),
    };
    try {
      if (returning && !data.photos.some((p) => p.purpose === "GATE")) {
        const key = crypto.randomUUID(),
          file = await sendFile({ ...photo, key });
        await api("inv/grns/" + data.id + "/files", {
          method: "POST",
          key,
          body: { purpose: "GATE", fileId: file.id },
        });
      }
    } catch (e) {
      return fail(e.message);
    }
    send(returning ? "/return" : "/no-po/close", "POST", body);
  }
  return (
    <Fields
      submit={submit}
      label={returning ? "Return" : "Send for approval"}
      disabled={
        returning && !photo && !data.photos.some((p) => p.purpose === "GATE")
      }
      {...{ busy, t }}
      error={error || (failed && <p role="alert">{t(failed)}</p>)}
    >
      {open.length > 1 && (
        <label>
          {t("Item")}
          <select value={id} onChange={(e) => choose(e.target.value)}>
            {open.map((l) => (
              <option key={l.id} value={l.id}>
                {l.item}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        {t("Quantity")} ({t(line.unit)})
        <input
          key={id}
          name="quantity"
          type="number"
          inputMode="decimal"
          required
          min="0.001"
          step="0.001"
          max={most / 1000}
          defaultValue={plain(most, 1000)}
        />
      </label>
      {returning ? (
        <>
          <label>
            {t("Vehicle no.")}
            <input name="vehicleNo" maxLength={20} />
          </label>
          <Photos
            {...{ actor, t }}
            project={data.project}
            purposes={["GATE"]}
            photos={photo ? { GATE: photo } : {}}
            add={(_, p) => keep(p)}
          />
        </>
      ) : (
        <label>
          {t("Rate that may be paid")}
          <input
            name="rate"
            type="number"
            inputMode="decimal"
            required
            min="0"
            step="0.01"
          />
        </label>
      )}
      <Reason t={t} />
    </Fields>
  );
}
function Give({ data, send, busy, error, t }) {
  const start = useServerData(true, "inv/grns/" + data.id + "/missing"),
    lists = start.data;
  if (!lists)
    return (
      <p className="sheetContents">
        {start.error ? t(start.error.message) : t("Loading")}
      </p>
    );
  const chosen = (f, prefix) =>
    Object.entries(f)
      .filter(([k, v]) => k.startsWith(prefix) && v)
      .map(([k, v]) => [k.slice(prefix.length), v]);
  return (
    <Fields
      label="Save"
      {...{ busy, error, t }}
      submit={(f) =>
        send("/no-po", "PATCH", {
          vendorId: f.vendorId || undefined,
          orderedBy: f.orderedBy || undefined,
          promisedOn: f.promisedOn || undefined,
          items: chosen(f, "item:").map(([id, itemCode]) => ({ id, itemCode })),
          work: chosen(f, "work:").map(([lineId, wbsCode]) => ({
            lineId,
            wbsCode,
          })),
          rates: chosen(f, "rate:").map(([lineId, v]) => ({
            lineId,
            ratePaise: paise(v),
          })),
        })
      }
    >
      {lists.vendors && (
        <label>
          {t("Supplier")} · {data.vendor}
          <select name="vendorId">
            <option value="">{t("Choose")}</option>
            {lists.vendors.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {lists.items &&
        data.typed.map((x) => (
          <label key={x.id}>
            {t("Item code")} · {x.name}
            <select name={"item:" + x.id}>
              <option value="">{t("Choose")}</option>
              {lists.items.map((i) => (
                <option key={i.code} value={i.code}>
                  {i.code} · {i.name}
                </option>
              ))}
            </select>
          </label>
        ))}
      {lists.works &&
        data.lines.map((l) => (
          <label key={l.id}>
            {t("For which work")} · {l.item}
            <select name={"work:" + l.id} defaultValue={l.wbsCode ?? ""}>
              <option value="">{t("Work to be given")}</option>
              {lists.works.map((w) => (
                <option key={w}>{w}</option>
              ))}
            </select>
          </label>
        ))}
      {lists.people && (
        <label>
          {t("Who ordered it")}
          <select name="orderedBy">
            <option value="">{data.orderedBy ?? t("Not known")}</option>
            {lists.people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {lists.rates && (
        <>
          {data.state === "POSTED" &&
            data.lines.map((l) => (
              <label key={l.id}>
                {t("Expected rate")} · {l.item}
                <input
                  name={"rate:" + l.id}
                  type="number"
                  inputMode="decimal"
                  min="0.01"
                  step="0.01"
                  placeholder={plain(l.ratePaise, 100)}
                />
              </label>
            ))}
          <label>
            {t("The PO is promised for")}
            <input
              type="date"
              name="promisedOn"
              defaultValue={data.promisedOn ?? ""}
            />
          </label>
        </>
      )}
    </Fields>
  );
}
// The receipt and the order side by side, and what the link will change.
function Link({ data, send, busy, error, t }) {
  const { data: found, error: failed } = useServerData(
      true,
      "inv/grns/" + data.id + "/order-candidates",
    ),
    [picked, choose] = useState("");
  if (!found)
    return (
      <p className="sheetContents">
        {failed ? t(failed.message) : t("Loading")}
      </p>
    );
  const all = found.lines.flatMap((l) =>
      l.orders.map((o) => ({ ...o, line: l })),
    ),
    good = all.filter((o) => !o.differs),
    now = good.find((o) => o.line.lineId + o.orderLineId === picked) ?? good[0],
    p = now?.preview,
    two = now && now.unit.toLowerCase() !== now.line.unit.toLowerCase(),
    perUnit = (n, unit) => cash(n) + (two ? " / " + t(unit) : "");
  if (!all.length)
    return (
      <p className="sheetContents">
        {t("No order of this item yet. Make the PO.")}
      </p>
    );
  return (
    <Fields
      label="Link"
      disabled={!now}
      {...{ busy, error, t }}
      submit={() =>
        send("/link-order", "POST", {
          lineId: now.line.lineId,
          orderLineId: now.orderLineId,
        })
      }
    >
      <label>
        {t("Order")}
        <select
          value={now ? now.line.lineId + now.orderLineId : ""}
          onChange={(e) => choose(e.target.value)}
        >
          {all.map((o) => (
            <option
              key={o.line.lineId + o.orderLineId}
              value={o.line.lineId + o.orderLineId}
              disabled={!!o.differs}
            >
              {o.reference} · {o.vendor}
              {o.differs && " · " + t(o.differs)}
            </option>
          ))}
        </select>
      </label>
      {now && (
        <>
          <table className="storesPair">
            <thead>
              <tr>
                <td />
                <th scope="col">{found.reference}</th>
                <th scope="col">{now.reference}</th>
              </tr>
            </thead>
            <tbody>
              {[
                ["Item", now.line.item, now.line.item],
                [
                  "Quantity",
                  quantity(now.line.openMilli, t(now.line.unit)),
                  quantity(now.quantityMilli, t(now.unit)),
                ],
                now.ratePaise !== null && [
                  "Rate",
                  perUnit(now.line.ratePaise, now.line.unit),
                  perUnit(now.ratePaise, now.unit),
                ],
                p && ["Value", cash(p.fromPaise), cash(p.toPaise)],
              ]
                .filter(Boolean)
                .map(([label, a, b]) => (
                  <tr key={label}>
                    <th scope="row">{t(label)}</th>
                    <td>{a}</td>
                    <td>{b}</td>
                  </tr>
                ))}
            </tbody>
          </table>
          <p>
            {t("Will be linked")}{" "}
            <b>{quantity(now.fitsMilli, t(now.line.unit))}</b>
            {two && (
              <small>
                {t("On the order")} {quantity(now.fitsOrderMilli, t(now.unit))}
              </small>
            )}
            {now.fitsMilli < now.line.openMilli && (
              <small>
                {quantity(now.line.openMilli - now.fitsMilli, t(now.line.unit))}{" "}
                {t("stays PO awaited")}
              </small>
            )}
            {!now.approved && (
              <small>{t("Linked by itself when the order is approved")}</small>
            )}
          </p>
          {p?.stockPaise != null && (
            <p>
              {t("Difference")} <b>{signed(p.differencePaise)}</b>
              <small>
                {t("To the stock")} {signed(p.stockPaise)} ·{" "}
                {t("To the work done")} {signed(p.usedPaise)}
              </small>
            </p>
          )}
        </>
      )}
    </Fields>
  );
}
