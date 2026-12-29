import { useEffect, useRef, useState } from "react";
import {
  bidTypes,
  clientKinds,
  ohpPath,
  profileStates,
} from "../../../shared/ohp";
import { authorityKinds } from "../../../shared/rateSchedules";
import { cash } from "../../../shared/rupees";
import { say, texts } from "../../../shared/words/say";
import { day } from "../../../shared/words/format";
import { api } from "../../platform/api/client";
import { DeskTabs } from "../../platform/workdesk/DeskParts";
import { Row, Word } from "../ctr/labourParts";
import { rateTabs } from "../mdm/ratePaths";
import "../ctr/measurements.css";
import "../ctr/debitNotes.css";
import "../ctr/subLabour.css";
import "../ctr/closing.css";
import "./ohp.css";
// What the pages of overheads and profit say, and the dates of the reader.
export const useWords = (actor) => ({
  t: (key, values = {}) => say(actor.language, key, values),
  dates: (x) => (x ? day(x.slice(0, 10), actor.language) : "—"),
});
const shown = (milli, most) =>
  (milli / 1000).toLocaleString("en-IN", {
    minimumFractionDigits: Math.min(2, most),
    maximumFractionDigits: most,
  }) + "\u00a0%";
// A typed percentage keeps its third place, a worked one has two.
export const typed = (milli) => shown(milli, 3);
export const worked = (milli) => shown(milli, 2);
export const nearly = (milli) => shown(milli, 1);
export const State = ({ status, t }) => (
  <Word
    t={t}
    text={profileStates[status]}
    good={status === "RELEASED"}
    bad={["RETURNED", "REJECTED"].includes(status)}
  />
);
// Which tenders a profile is for, in one line.
export function tenders(x, t) {
  const from = x.valueFromPaise,
    to = x.valueToPaise;
  return (
    [
      x.disciplineName && t(x.disciplineName),
      x.bidType && t(bidTypes[x.bidType]),
      x.authorityKind && t(authorityKinds[x.authorityKind]),
      x.clientKind && t(clientKinds[x.clientKind]),
      from && to
        ? t("{from} to {to}", { from: cash(from), to: cash(to) })
        : from
          ? t("From {amount}", { amount: cash(from) })
          : to && t("Below {amount}", { amount: cash(to) }),
    ]
      .filter(Boolean)
      .join(" · ") || t("Every tender")
  );
}
// The tab row of the rate pages.
export function RateBar({ go, scope, hasPath, t }) {
  const tabs = rateTabs.filter(([path]) => hasPath(path));
  return (
    tabs.length > 1 && (
      <DeskTabs navigation label={t("Rate tools")}>
        {tabs.map(([path, label]) => (
          <button
            key={path}
            type="button"
            aria-current={path === ohpPath ? "page" : undefined}
            onClick={() => go(path, "All", "", scope)}
          >
            {t(label)}
          </button>
        ))}
      </DeskTabs>
    )
  );
}
export const Problem = ({ words, t }) =>
  words ? (
    <p role="alert" className="noteError noteWords">
      {texts.has(words) ? t(words) : words}
    </p>
  ) : null;
// Sends once per press. The same request goes again only when its answer is lost.
export function useSend(done) {
  const request = useRef(crypto.randomUUID()),
    [busy, lock] = useState(false),
    [error, fail] = useState("");
  async function send(path, body) {
    lock(true);
    fail("");
    try {
      const answer = await api(path, {
        method: "POST",
        key: request.current,
        body,
      });
      request.current = crypto.randomUUID();
      lock(false);
      done(answer);
    } catch (x) {
      if (x.status) request.current = crypto.randomUUID();
      fail(x.message);
      lock(false);
    }
  }
  return { busy, error, send, fail };
}
// The server works out lines that are not saved yet, a moment after the last key.
export function useWaterfall(lines) {
  const [result, set] = useState({ data: null, error: "" }),
    asked = JSON.stringify(lines);
  useEffect(() => {
    const controller = new AbortController(),
      timer = setTimeout(
        () =>
          api("bd/ohp/waterfall", {
            query: { lines: asked },
            signal: controller.signal,
          }).then(
            (data) => set({ data, error: "" }),
            (e) =>
              controller.signal.aborted ||
              set({ data: null, error: e.message }),
          ),
        300,
      );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [asked]);
  return result;
}
export const inPercent = (l, t) =>
  l.pctMilli == null ? t("Worked per tender") : typed(l.pctMilli);
export const Waterfall = ({ d, t }) => (
  <div className="ohpSteps">
    <Row label={t("Direct cost")}>{cash(d.directPaise)}</Row>
    {d.steps.map((x) => (
      <Row key={x.kind} label={"+ " + t(x.name) + " " + inPercent(x, t)}>
        {cash(x.totalPaise)}
      </Row>
    ))}
    <div className="noteRow noteTotal">
      <span>{t("Rate before taxes")}</span>
      <b>{cash(d.totalPaise)}</b>
    </div>
  </div>
);
// The figures of the last closed year and the percentage they give.
export function Suggestion({ d, t, uses = undefined }) {
  const f = d.figures;
  if (!f)
    return (
      <p className="noteEmpty">
        {d.year
          ? t("The figures of {year} are not here yet", { year: d.year })
          : t("No closed year yet")}
      </p>
    );
  return (
    <>
      <Row label={t("Head office")}>{cash(f.headOfficePaise)}</Row>
      <Row label={t("Tendering")}>{cash(f.tenderingPaise)}</Row>
      <Row label={t("Turnover")}>{cash(f.turnoverPaise)}</Row>
      <div className="noteRow">
        <span>{t("Head office overhead of {year}", { year: d.year })}</span>
        <b data-figure="books">{worked(d.pctMilli)}</b>
      </div>
      {uses != null && <Row label={t("This profile uses")}>{typed(uses)}</Row>}
      <p className="noteWords muted">
        <small>
          {f.source} · {f.by}
        </small>
        <small>{t("A suggestion. It changes no profile by itself.")}</small>
      </p>
    </>
  );
}
