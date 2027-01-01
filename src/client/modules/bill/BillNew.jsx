// A new bill, or the draft made again: the server collects what is eligible up to the last
// day of the period. This page chooses the days and what stays for a later bill; it never
// types a quantity, a rate or an amount.
import { useEffect, useState } from "react";
import { CircleAlert, ListChecks, ReceiptIndianRupee } from "lucide-react";
import { billKinds, billsPath, measurePath } from "../../../shared/bill";
import { checklistPath } from "../../../shared/billRa";
import { api } from "../../platform/api/client";
import { ApiState } from "../../platform/workdesk/ApiState";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { LinkButton } from "../qa/rfiParts";
import { useSend } from "../qa/testParts";
import { money, much } from "./bookParts";
import { Deductions } from "./deductionParts";
import { CheckRows, Held, MissingLines, Parts, revisionOf, Tiles } from "./raParts";
import { raText } from "./raWords";
export default function BillNew({ actor, go, route, scope }) {
  const t = raText(actor.language),
    project = scope && scope !== "all" ? scope : "";
  return (
    <div className="sitePage bookPage cbPage">
      {project ? (
        <Plan key={project + (route.id ?? "")} {...{ go, project, t }} bill={route.id} />
      ) : (
        <>
          <PageHeader title={t("New bill")} parent={t("Client billing")} glyph={<ReceiptIndianRupee />} t={t} back={() => go(billsPath, "All", "", scope)} />
          <p className="siteCard siteNote" role="status">
            {t("Choose one project")}
          </p>
        </>
      )}
    </div>
  );
}
function Plan({ go, project, bill: named, t }) {
  const phone = usePhone(),
    [ask, set] = useState(/** @type {any} */ ({ projectId: project, billId: named || undefined, leaveOut: [], claims: [] })),
    [{ view, error, asked }, show] = useState({ view: null, error: null, asked: null }),
    { busy, run, error: refused } = useSend(t),
    waits = asked !== ask;
  useEffect(() => {
    let on = true;
    api("bill/client-bills/preview", { method: "POST", body: ask })
      .then((v) => on && show({ view: v, error: null, asked: ask }))
      .catch((e) => on && show((old) => ({ view: old.view, error: e, asked: ask })));
    return () => {
      on = false;
    };
  }, [ask]);
  const change = (more) => set((old) => ({ ...old, ...more })),
    days = (more) => change({ periodFrom: view.periodFrom, periodTo: view.periodTo, ...more }),
    head = (
      <PageHeader
        title={view ? t(view.draft ? "Draft bill" : "New bill") + " · " + revisionOf({ ...view, revision: view.draft?.revision }) : t("New bill")}
        parent={t("Bills (RA and stage)")}
        glyph={<ReceiptIndianRupee />}
        t={t}
        back={() => go(billsPath, "All", "", project)}
      />
    );
  if (!view)
    return (
      <>
        {head}
        {error ? <ApiState error={error} t={t} /> : <p role="status">{t("Loading")}</p>}
      </>
    );
  const nothing = !view.lines.length && !view.held.length,
    make = () =>
      run(
        (send) =>
          send(view.draft ? "bill/client-bills/" + view.draft.id : "bill/client-bills", {
            ...ask,
            periodFrom: view.periodFrom,
            periodTo: view.periodTo,
            ...(view.partId && view.series.length && { partId: view.partId }),
            ...(view.draft && { version: view.draft.version }),
          }, view.draft ? { method: "PUT" } : {}),
        (bill) => go(billsPath, "All", bill.id, project),
      ),
    buttons = [
      <button key="make" type="button" className="primary" disabled={busy || waits || nothing} onClick={make}>
        {t(view.draft ? "Update the draft" : "Make the draft")}
      </button>,
      view.draft && (
        <button key="open" type="button" onClick={() => go(billsPath, "All", view.draft.id, project)}>
          {t("Open the draft")}
        </button>
      ),
    ].filter(Boolean),
    later = (l) => (
      <button type="button" className="siteView" onClick={() => change({ leaveOut: [...ask.leaveOut, ...l.ids] })}>
        {t("Leave for later")}
      </button>
    ),
    claim = (l) =>
      view.partClaim && l.kind === "STAGE" ? (
        <label className="cbClaim">
          {t("Claim (%)")}
          <input
            type="number"
            min="1"
            max={100 - l.previousBp / 100}
            step="0.01"
            defaultValue={l.claimedBp / 100}
            onBlur={(e) => {
              const bp = Math.round(Number(e.target.value) * 100);
              if (bp && bp !== l.claimedBp)
                change({ claims: [...ask.claims.filter((c) => c.stageId !== l.ids[0]), { stageId: l.ids[0], claimedBp: bp }] });
            }}
          />
        </label>
      ) : null;
  return (
    <>
      {head}
      <div className="siteScroll siteList" data-preview={view.reference} aria-busy={waits}>
        <p className="siteNote">
          {[view.contractNo, t(billKinds[view.kind]), view.draft && t("This is the draft that is open")].filter(Boolean).join(" · ")}
        </p>
        <form className="siteForm cbDays" onSubmit={(e) => e.preventDefault()}>
          {view.series.length > 0 && !named && (
            <label>
              {t("Part of the contract")}
              <select value={view.partId} onChange={(e) => set({ projectId: project, partId: e.target.value, leaveOut: [], claims: [] })}>
                {view.series.map((p) => (
                  <option key={p.id} value={p.id}>
                    {t(p.name)}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            {t("From")}
            <input type="date" required value={ask.periodFrom ?? view.periodFrom} onChange={(e) => e.target.value && days({ periodFrom: e.target.value })} />
          </label>
          <label>
            {t("Until")}
            <input type="date" required value={ask.periodTo ?? view.periodTo} onChange={(e) => e.target.value && days({ periodTo: e.target.value })} />
          </label>
          <label className="cbFinal">
            <input type="checkbox" checked={!!ask.final} onChange={(e) => change({ final: e.target.checked })} />
            {t("Final bill")}
          </label>
        </form>
        {error && <ApiState error={error} t={t} />}
        {refused}
        <Tiles
          list={[
            [t("In this bill"), money(view.grossPaise)],
            [t("Held"), money(view.heldPaise), view.heldPaise ? "bad" : undefined],
            [t("Deductions"), money(view.grossPaise - (view.netPaise ?? 0))],
            [t("Net of this bill"), money(view.netPaise)],
          ]}
        />
        {nothing && (
          <p className="siteCard siteNote" role="status">
            {t("Nothing is ready to be billed up to this day")}
          </p>
        )}
        <Parts
          view={view}
          t={t}
          tool={(l) => (
            <>
              {claim(l)}
              {later(l)}
            </>
          )}
        />
        <Held lines={view.held} t={t} />
        {view.grossPaise > 0 && <Deductions view={view} t={t} />}
        <NotYet {...{ view, t }} back={(id) => change({ leaveOut: ask.leaveOut.filter((x) => x !== id) })} open={(q) => go(measurePath, "All", "", project, { q })} />
        <section className="siteCard" data-list={view.missing}>
          <DeskSection title={t("Bill checklist")} icon={ListChecks} count={view.checklist.length - view.missing + " / " + view.checklist.length} initial={view.missing > 0}>
            <MissingLines lines={view.checklist} t={t} />
            <CheckRows lines={view.checklist} t={t} />
            {view.draft && (
              <div className="siteButtons">
                <LinkButton onClick={() => go(checklistPath(view.draft.id), "All", "", project)}>{t("Open the checklist")}</LinkButton>
              </div>
            )}
          </DeskSection>
        </section>
        {!phone && <div className="siteButtons">{buttons}</div>}
      </div>
      {phone && <PhoneActionBar t={t}>{buttons}</PhoneActionBar>}
    </>
  );
}
// So that nothing is missed: what the site measured and the book does not have, what waits
// for its approval, and what this bill leaves out.
function NotYet({ view, back, open, t }) {
  const count = view.left.length + view.site.length + (view.waiting.count ? 1 : 0);
  return count ? (
    <section className="siteCard" data-not-yet={count}>
      <DeskSection title={t("Not in this bill yet")} icon={CircleAlert} count={count}>
        <ul className="bookDays">
          {view.waiting.count > 0 && (
            <li data-waiting={view.waiting.count}>
              <span>
                <b>{t("Entries that wait for approval")}</b>
                <small>{view.waiting.count}</small>
                <LinkButton onClick={() => open(view.periodTo.slice(0, 7))}>{t("Open the measurement book")}</LinkButton>
              </span>
              <span className="bookFigure">
                <b>{money(view.waiting.amountPaise)}</b>
              </span>
            </li>
          )}
          {view.site.map((x, i) => (
            <li key={i} data-site-open={x.place}>
              <span>
                <b>{[x.itemCode, x.description].filter(Boolean).join(" · ")}</b>
                <small>{[x.place, much(x.quantityMilli, x.unit)].join(" · ")}</small>
                <small data-tone={x.stop ? "bad" : undefined}>{t(x.stop ?? "Measured by the site, not in the measurement book")}</small>
              </span>
              <span className="bookFigure">
                <b>{money(x.amountPaise)}</b>
              </span>
            </li>
          ))}
          {view.left.map((x, i) => (
            <li key={"left" + i} data-left={x.code ?? ""}>
              <span>
                <b>{[x.code, x.name && t(x.name)].filter(Boolean).join(" · ")}</b>
                <small>{t(x.reason)}</small>
                {x.count > 0 && (
                  <small>
                    {t("Stages")} {x.count}
                  </small>
                )}
                {x.reason === "Left out of this bill" && (
                  <button type="button" className="siteView" onClick={() => back(x.id)}>
                    {t("Take it in")}
                  </button>
                )}
              </span>
              <span className="bookFigure">
                <b>{x.amountPaise ? money(x.amountPaise) : ""}</b>
              </span>
            </li>
          ))}
        </ul>
        {view.site.length > 0 && (
          <div className="siteButtons">
            <LinkButton onClick={() => open("site." + view.periodTo.slice(0, 7))}>{t("From site")}</LinkButton>
          </div>
        )}
      </DeskSection>
    </section>
  ) : null;
}
