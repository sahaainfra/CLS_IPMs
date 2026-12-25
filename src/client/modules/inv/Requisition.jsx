import { useState } from "react";
import {
  issuesPath,
  reqType,
  requisitionsPath,
  transfersPath,
} from "../../../shared/stores";
import { cash } from "../../../shared/rupees";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { fullDate } from "../fin/words";
import { gateTone, milli, ReviseBudget, Shell, useSend } from "../proc/parts";
import { Fields, Sheet } from "./Receipt";
import { FindStock } from "./StockBySite";
import { StockWords } from "./RequisitionForm";
import { quantity } from "./words";
export function Requisition({ actor, route, go, scope, hasPath, t }) {
  const phone = usePhone(),
    [version, refresh] = useState(0),
    [sheet, show] = useState(""),
    [told, tell] = useState(""),
    [seeking, seek] = useState(null),
    { busy, send, error: refused } = useSend("inv/requisitions/" + route.id, t);
  const { data, error } = useServerData(
    true,
    "inv/requisitions/" + route.id,
    "",
    undefined,
    String(version),
    true,
  );
  const title = t("Requisitions"),
    back = () => go(requisitionsPath, route.chip || "All", "", scope);
  if (!data) return <Shell {...{ title, back, error, t }} />;
  const again = () => {
    show("");
    refresh((n) => n + 1);
  };
  const buttons = [
    data.canIssue && (
      <button
        key="issue"
        className="primary"
        onClick={() =>
          go(issuesPath, "All", "", data.project, {
            q: "new~" + data.reference,
          })
        }
      >
        {t("Issue")}
      </button>
    ),
    data.canAllocate && (
      <button
        key="allocate"
        className="primary"
        disabled={busy}
        onClick={() => show("allocate")}
      >
        {t("Allocate")}
      </button>
    ),
  ].filter(Boolean);
  const link = (c) =>
    hasPath(c.path) ? (
      <button
        type="button"
        className="finLink"
        onClick={() => go(c.path, "All", c.id, data.project)}
      >
        {c.reference}
      </button>
    ) : (
      c.reference
    );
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
      {data.waitingWith && (
        <p className="panel padBox storesBand" data-tone="Waiting">
          {t("Waiting with")} {data.waitingWith.names.join(", ")}
          <small>{data.approval.map(t).join(" · ")}</small>
        </p>
      )}
      {told && (
        <p className="panel padBox storesBand" data-tone="Done" role="status">
          {told}
        </p>
      )}
      {refused}
      <dl className="panel padBox finDimensions">
        {[
          ["Purpose", data.purpose],
          ["Raised by", data.raisedBy + " · " + fullDate(data.raisedOn)],
          ["Need by", fullDate(data.needBy)],
          ["Store", data.store.name],
          ["Amount at budget rate", cash(data.amountPaise)],
          [
            "Approval",
            !data.sent &&
              data.approval.length > 0 &&
              t("Not needed") + ": " + t(data.approval[0]),
          ],
        ]
          .filter(([, v]) => v)
          .map(([label, value]) => (
            <div key={label}>
              <dt>{t(label)}</dt>
              <dd>{value}</dd>
            </div>
          ))}
      </dl>
      {data.lines.map((l) => (
        <Line
          key={l.id}
          {...{ l, data, busy, link, go, t }}
          find={hasPath(transfersPath) && l.restMilli > 0 && (() => seek(l))}
          release={() => send("/lines/" + l.id + "/release", "POST", {}, again)}
          ask={() =>
            send("/lines/" + l.id + "/ask-procurement", "POST", {}, (r) => {
              tell(
                r.indent.reference + " · " + t("Draft") + " · " + r.indent.with,
              );
              again();
            })
          }
        />
      ))}
      {data.canCancel && (
        <div className="finButtons procStart">
          <button type="button" disabled={busy} onClick={() => show("cancel")}>
            {t("Cancel the requisition")}
          </button>
        </div>
      )}
      {data.sent && (
        <section className="panel padBox">
          <ApprovalProtocol
            docType={reqType}
            docId={data.id}
            language={actor.language}
            onChange={again}
          />
        </section>
      )}
      {phone && buttons.length > 0 && (
        <PhoneActionBar t={t}>{buttons}</PhoneActionBar>
      )}
      {sheet === "allocate" && (
        <Allocate {...{ data, t }} close={() => show("")} done={again} />
      )}
      {seeking && (
        <FindStock
          line={seeking}
          milli={seeking.restMilli}
          toStoreId={data.store.id}
          project={data.project}
          {...{ go, t }}
          close={() => seek(null)}
        />
      )}
      {sheet === "cancel" && (
        <Sheet label={t("Cancel the requisition")} close={() => show("")} t={t}>
          <Fields
            {...{ busy, t }}
            error={refused}
            label="Cancel the requisition"
            submit={() => send("/cancel", "POST", {}, again)}
          >
            <p>{t("What is reserved goes back to the free stock.")}</p>
          </Fields>
        </Sheet>
      )}
    </div>
  );
}
function Line({ l, data, busy, link, find, release, ask, go, t }) {
  const q = (v) => quantity(v, t(l.unit));
  return (
    <section className="panel padBox procLine">
      <header>
        <b>{l.item}</b>
        <span>{q(l.quantityMilli)}</span>
      </header>
      <small>
        {[l.wbsCode, l.wbsName, l.itemCode, l.costCode]
          .filter(Boolean)
          .join(" · ")}
      </small>
      <div className="procGate" data-tone={gateTone(l.gateResult)}>
        <b>{t(l.gateWords)}</b>
        <small>{t(l.planWords)}</small>
        {l.revision?.canAmend && (
          <div className="finButtons">
            <ReviseBudget
              revision={l.revision}
              project={data.project}
              go={go}
              t={t}
            />
          </div>
        )}
        {l.revision && !l.revision.canAmend && l.revision.ask && (
          <small>
            {t("Ask for a budget revision")}: {l.revision.ask}
          </small>
        )}
      </div>
      <dl className="storesFigures">
        {[
          ["Allocated", l.allocatedMilli],
          ["Issued", l.issuedMilli],
          ["Still to allocate", l.restMilli],
        ].map(([label, v]) => (
          <div key={label}>
            <dt>{t(label)}</dt>
            <dd>{q(v)}</dd>
          </div>
        ))}
      </dl>
      {l.stock && l.restMilli > 0 && (
        <div className="storesWhat">
          <StockWords
            facts={l}
            store={data.store.name}
            {...{ unit: l.unit, link, t }}
          />
        </div>
      )}
      {(l.canAsk || l.canRelease || find) && (
        <div className="finButtons procStart">
          {find && (
            <button type="button" onClick={find}>
              {t("Find stock")}
            </button>
          )}
          {l.canAsk && (
            <button type="button" disabled={busy} onClick={ask}>
              {t("Ask Procurement")}
            </button>
          )}
          {l.canRelease && (
            <button type="button" disabled={busy} onClick={release}>
              {t("Release")} {q(l.reservedMilli)}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
// Each line starts with the most that it can take.
function Allocate({ data, close, done, t }) {
  const { busy, send, error } = useSend("inv/requisitions/" + data.id, t),
    // Lines of the same item share the free stock, in their order.
    open = data.lines.reduce((rows, l) => {
      const taken = rows
        .filter((x) => x.itemId === l.itemId)
        .reduce((n, x) => n + x.most, 0);
      return [
        ...rows,
        {
          ...l,
          most: Math.max(
            0,
            Math.min(l.restMilli, (l.stock?.freeMilli ?? 0) - taken),
          ),
        },
      ];
    }, []);
  return (
    <Sheet label={t("Allocate")} {...{ close, t }}>
      <Fields
        {...{ busy, error, t }}
        label="Allocate"
        submit={(f) =>
          send(
            "/allocate",
            "POST",
            {
              lines: open
                .map((l) => ({
                  lineId: l.id,
                  quantityMilli: milli(f[l.id] || 0),
                }))
                .filter((l) => l.quantityMilli > 0),
            },
            done,
          )
        }
      >
        {open
          .filter((l) => l.restMilli > 0)
          .map((l) => (
            <div key={l.id} className="storesWhat">
              <b>{l.item}</b>
              <small>
                {[
                  ["Free", l.stock.freeMilli],
                  ["On hold", l.stock.heldMilli],
                  ["Reserved", l.stock.reservedMilli],
                ]
                  .map(([label, v]) => t(label) + " " + quantity(v, t(l.unit)))
                  .join(" · ")}
              </small>
              <label>
                {t("Quantity")} ({t(l.unit)})
                <input
                  type="number"
                  inputMode="decimal"
                  name={l.id}
                  min="0"
                  max={l.most / 1000}
                  step="0.001"
                  defaultValue={l.most / 1000}
                />
              </label>
            </div>
          ))}
      </Fields>
    </Sheet>
  );
}
