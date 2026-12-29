import { useRef, useState } from "react";
import { disciplines, versionStates } from "../../../shared/bim.js";
import "../../../shared/words/bim.js";
import { day } from "../../../shared/words/format";
import { say } from "../../../shared/words/say";
import { ApiState } from "../../platform/workdesk/ApiState";
import "../engg/engg.css";
import "./bim.css";
export const useWords = (actor) => ({
  t: (key, values = {}) => say(actor.language, key, values),
  dates: (x) => (x ? day(x.slice(0, 10), actor.language) : "—"),
});
// The time of a record is kept in UTC, the reader wants the day in India.
export const indianDay = (at) =>
  at ? new Date(Date.parse(at) + 19800000).toISOString() : null;
export const disciplineOf = (t, key) => t(disciplines[key]);
const good = ["RELEASED", "READY"],
  bad = ["FAILED"];
export function State({ state, sent = false, t }) {
  const word = sent ? "Waiting for release" : versionStates[state];
  return (
    <span
      className="enggState"
      data-tone={good.includes(state) && !sent ? "good" : bad.includes(state) ? "bad" : undefined}
    >
      {word ? t(word) : t("No file yet")}
    </span>
  );
}
export const Row = ({ label, children }) => (
  <div className="bimRow">
    <span>{label}</span>
    <b>{children}</b>
  </div>
);
export const Waiting = ({ error, t }) =>
  error ? <ApiState error={error} t={t} /> : <p role="status">{t("Loading…")}</p>;
export const Failed = ({ words, t }) =>
  words ? (
    <p role="alert" className="bimError">
      {t(words)}
    </p>
  ) : null;
// One request at a time, and one key until it succeeds.
export function useSend() {
  const [busy, lock] = useState(false),
    [error, fail] = useState(""),
    key = useRef("");
  return {
    busy,
    error,
    fail,
    async send(run, done) {
      if (busy) return;
      key.current ||= crypto.randomUUID();
      lock(true);
      fail("");
      try {
        const answer = await run(key.current);
        key.current = "";
        lock(false);
        done(answer);
      } catch (e) {
        // What the server refused is corrected and becomes another request.
        if (e.status && e.status < 500) key.current = "";
        fail(e.message);
        lock(false);
      }
    },
  };
}
