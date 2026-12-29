import { useState } from "react";
import { Ban, FileText, Info } from "lucide-react";
import { submittalStages } from "../../../shared/engg";
import { supersededWords, withdrawnWords } from "../../../shared/enggRegister";
import { day } from "../../../shared/words/format";
import { say } from "../../../shared/words/say";
import { Overlay } from "../../platform/shell/ShellParts";
import { ApiState } from "../../platform/workdesk/ApiState";
import { useServerData } from "../../platform/shell/useNavigation";
import { enggText } from "./words";
// What the pages of the register share: the words of a drawing, its revisions
// with the red band of a replaced one, and two revisions side by side.
export const useWords = (actor) => {
  const plain = enggText(actor.language);
  return {
    // A word of the server, or one with a value or a second meaning in it. On a
    // badge and a chip "Superseded" has its short word.
    t: (key, values) =>
      key === "Superseded"
        ? say(actor.language, key, {}, { short: true })
        : values || key.includes("|")
          ? say(actor.language, key, values)
          : plain(key),
    dates: (at) => (at ? day(at, actor.language) : "—"),
  };
};
export const rev = (r) => "Rev " + r;
const tones = {
  "In use": "good",
  Acknowledged: "good",
  Superseded: "bad",
  Withdrawn: "bad",
  Late: "bad",
  "Waiting for approval": "wait",
  "Approved, waiting for release": "wait",
  "To acknowledge": "wait",
  "Not usable": "none",
};
// The state of a revision. "Superseded" means here that it must not be used.
export const State = ({ word, t }) => (
  <span className="enggState" data-tone={tones[word]}>
    {t(word)}
  </span>
);
export const OpenFile = ({ url, label, main = false }) =>
  url ? (
    <a
      className={"enggOpen" + (main ? " main" : "")}
      href={url}
      target="_blank"
      rel="noreferrer"
    >
      <FileText size={16} aria-hidden="true" />
      <span>{label}</span>
    </a>
  ) : null;
export function Band({ r, t, dates }) {
  if (!r.superseded && !r.withdrawn) return null;
  return (
    <p className="enggBand" role="note">
      <Ban size={16} aria-hidden="true" />
      <span>
        <b>{t(r.withdrawn ? withdrawnWords : supersededWords)}</b>
        {" · "}
        {r.withdrawn
          ? dates(r.withdrawn.at)
          : t("replaced by {revision} on {date}", {
              revision: rev(r.superseded.by),
              date: dates(r.superseded.at),
            })}
      </span>
    </p>
  );
}
export const Notice = ({ children }) => (
  <p className="enggNotice" role="note">
    <Info size={16} aria-hidden="true" />
    <span>{children}</span>
  </p>
);
// What is known of a revision, in one line.
function facts(r, t, dates) {
  const last = r.releases.at(-1);
  return [
    r.issuedAt
      ? t("Issued {date}", { date: dates(r.issuedAt) })
      : r.receivedOn && t("Received {date}", { date: dates(r.receivedOn) }),
    r.client &&
      t("Client's answer {code}, {date}", {
        code: r.client.code,
        date: dates(r.client.on),
      }) + (r.client.note ? ": " + r.client.note : ""),
    r.withClient &&
      t("{reference} with {party} since {date}", {
        reference: r.withClient.reference,
        party: r.withClient.party,
        date: dates(r.withClient.sentOn),
      }) +
        (r.withClient.dueOn
          ? ", " + t("due {date}", { date: dates(r.withClient.dueOn) })
          : ""),
    r.waitingWith.length > 0 &&
      t("Waiting with {name}", { name: r.waitingWith.join(", ") }),
    last &&
      t("released by {name} on {date}", {
        name: last.by,
        date: dates(last.at),
      }) +
        (r.releases.some((x) => x.scope === "PROJECT")
          ? ""
          : ", " +
            t("only for") +
            " " +
            [...new Set(r.releases.flatMap((x) => x.wbsCodes))].join(", ")),
  ].filter(Boolean);
}
// The sentence of the server names a stage or a thing: that word too in the
// language of the reader.
const whyNot = (t, stop) =>
  [...Object.values(submittalStages), "File of the drawing"].reduce(
    (text, word) => text.replace(word, t(word)),
    t(stop),
  );
// Newest first. `asked` is the revision that a link was made for.
export const RevisionRows = ({ d, t, dates, short = false }) => (
  <ul className="enggRows enggRevisions">
    {d.revisions.map((r) => (
      <li key={r.id} data-revision={r.revision} data-asked={d.asked === r.id}>
        <div>
          <b>
            {rev(r.revision)} · {r.statusCode}
          </b>
          <small>{facts(r, t, dates).join(" · ") || t(r.status)}</small>
          {r.note && !short && <small>{r.note}</small>}
          {r.sentBack && (
            <small className="enggBack">
              {t("Sent back")}: {r.sentBack}
            </small>
          )}
          {r.stop && !short && (
            <small className="enggBack">{whyNot(t, r.stop)}</small>
          )}
          <Band {...{ r, t, dates }} />
        </div>
        <span className="enggSide">
          <State word={r.word} t={t} />
          {!short &&
            (r.fileUrl ? (
              <OpenFile url={r.fileUrl} label={t("Open|button")} />
            ) : (
              <small>{t("No file yet")}</small>
            ))}
        </span>
      </li>
    ))}
  </ul>
);
const compareTitle = "Compare";
export function Compare({ d, close, t, dates }) {
  const list = d.revisions,
    [pair, choose] = useState({
      from: (list.find((r) => r.id === d.asked && r.id !== list[0].id) ?? list[1]).id,
      to: list[0].id,
    }),
    same = pair.from === pair.to,
    { data, error } = useServerData(
      !same,
      "engg/drawings/compare",
      "",
      pair,
      "",
      true,
    );
  /** @type {[string, (r: any) => any, string?][]} */
  const rows = [
    ["Issue status", (r) => r.statusCode + " · " + t(r.status), "statusCode"],
    ["Status", (r) => t(r.word), "word"],
    ["Received on", (r) => dates(r.receivedOn), "receivedOn"],
    ["Issued on", (r) => dates(r.issuedAt), "issuedAt"],
    [
      "Client's answer",
      (r) => (r.client ? r.client.code + " · " + t(r.client.word) : "—"),
    ],
    ["Note", (r) => r.note ?? "—", "note"],
  ];
  return (
    <Overlay title={compareTitle} close={close} t={t}>
      <div className="enggForm enggCompare">
        <b>{d.number}</b>
        <div className="enggPairs">
          {["from", "to"].map((k) => (
            <label key={k}>
              {t(k === "from" ? "This revision" : "With this one")}
              <select
                name={k}
                value={pair[k]}
                onChange={(e) => choose((x) => ({ ...x, [k]: e.target.value }))}
              >
                {list.map((r) => (
                  <option key={r.id} value={r.id}>
                    {rev(r.revision)}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
        {same ? (
          <p role="status">{t("Choose two different revisions")}</p>
        ) : error ? (
          <ApiState error={error} t={t} />
        ) : !data ? (
          <p role="status">{t("Loading")}</p>
        ) : (
          <>
            <table>
              <thead>
                <tr>
                  <th>{t("Compare")}</th>
                  <th>{rev(data.from.revision)}</th>
                  <th>{rev(data.to.revision)}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(([label, value, key]) => (
                  <tr key={label} data-changed={data.changed.includes(key)}>
                    <th scope="row">{t(label)}</th>
                    <td>{value(data.from)}</td>
                    <td>{value(data.to)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {[
              ["Elements added", data.elements.added],
              ["Elements left out", data.elements.removed],
            ].map(
              ([label, codes]) =>
                codes.length > 0 && (
                  <p key={label}>
                    {t(label)}: <b>{codes.join(", ")}</b>
                  </p>
                ),
            )}
            <Band {...{ r: data.from, t, dates }} />
            <div className="enggActs">
              {[data.from, data.to].map((r) => (
                <OpenFile
                  key={r.id}
                  url={r.fileUrl}
                  label={t("Open {revision}", { revision: rev(r.revision) })}
                />
              ))}
            </div>
          </>
        )}
      </div>
    </Overlay>
  );
}
