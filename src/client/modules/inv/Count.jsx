import { useState } from "react";
import {
  adjustmentsPath,
  approvalsPath,
  countType,
  countPhotos,
  countReasons,
  countsPath,
} from "../../../shared/stores";
import { longDateTime } from "../../../shared/longDate";
import { useServerData } from "../../platform/shell/useNavigation";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { milli, Shell, useSend } from "../proc/parts";
import { Shots } from "./Counts";
import { PhotoRow, usePhotos } from "./Documents";
import { Facts } from "./Issue";
import { PaperProtocol } from "./PaperProtocol";
import { quantity } from "./words";
export const signed = (v, unit) =>
  (v > 0 ? "+" : v < 0 ? "−" : "") + quantity(Math.abs(v), unit);
// One card for each item. Whoever counts writes what is there, and the books
// stay hidden until the count is sent.
export function Count({ actor, route, go, scope, hasPath, t }) {
  const phone = usePhone(),
    [version, refresh] = useState(0),
    [answer, keep] = useState(null),
    { data, error } = useServerData(
      true,
      "inv/counts/" + route.id,
      "",
      undefined,
      String(version),
      true,
    ),
    { busy, send, error: refused } = useSend("inv/counts/" + route.id, t),
    title = t("Stock counts"),
    c = answer ?? data,
    back = () => go(countsPath, route.chip || "All", "", scope);
  if (!c) return <Shell {...{ title, back, error, t }} />;
  const again = (next) => {
      keep(next);
      refresh((n) => n + 1);
    },
    left = c.lines.length - c.counted,
    buttons = [
      c.canCount && (
        <button
          key="send"
          type="button"
          className="primary"
          disabled={busy || left > 0}
          onClick={() => send("/submit", "POST", {}, again)}
        >
          {t("Send the count")}
        </button>
      ),
      c.adjustment && (
        <button
          key="adjustment"
          type="button"
          onClick={() => go(adjustmentsPath, "All", c.adjustment.id, c.project)}
        >
          {c.adjustment.reference}
        </button>
      ),
      c.canUnblind && (
        <button
          key="blind"
          type="button"
          disabled={busy}
          onClick={() => send("", "PUT", { blind: !c.blind }, again)}
        >
          {t(c.blind ? "Show the books to the counter" : "Hide the books")}
        </button>
      ),
    ].filter(Boolean);
  return (
    <div className="finMaster procPage storesPage">
      <PageHeader
        t={t}
        title={c.reference}
        parent={title}
        back={back}
        status={t(c.label)}
        primary={buttons.length > 0 && <>{buttons}</>}
        phoneAction
      />
      {refused}
      {c.adjustment?.waitingWith.length > 0 && (
        <p className="panel padBox storesBand" data-tone="Waiting">
          {c.adjustment.reference} · {t("Waiting with")}{" "}
          {c.adjustment.waitingWith.join(", ")}
        </p>
      )}
      <Facts
        t={t}
        rows={[
          ["Store", c.store],
          ["Counted at", longDateTime(c.countedAt)],
          ["Counted by", c.by],
          ["Kind", t(c.blind ? "Blind count" : "Books shown")],
        ]}
      />
      <p className="storesProgress" role="status">
        <b>
          {c.counted} {t("of")} {c.lines.length} {t("counted")}
        </b>
        <progress max={c.lines.length} value={c.counted}>
          {c.counted}
        </progress>
      </p>
      <ul className="panel procCards storesLines">
        {c.lines.map((l) => (
          <Line
            key={l.id}
            {...{ c, l, actor, again, t }}
            found={/^counted~(\d+)$/.exec(route.q ?? "")?.[1]}
          />
        ))}
      </ul>
      {hasPath(approvalsPath) && (
        <PaperProtocol
          key={version}
          docType={countType}
          docId={c.id}
          language={actor.language}
        />
      )}
      {phone && buttons.length > 0 && (
        <PhoneActionBar t={t}>{buttons}</PhoneActionBar>
      )}
    </div>
  );
}
function Line({ c, l, actor, again, found, t }) {
  const { busy, send, error } = useSend(
      "inv/counts/" + c.id + "/lines/" + l.id,
      t,
    ),
    [round, next] = useState(0),
    unit = t(l.unit),
    books = l.bookMilli !== undefined,
    save = (body) =>
      send("", "PUT", body, (d) => {
        next(round + 1);
        again(d);
      });
  return (
    <li>
      <div>
        <b>{l.item}</b>
        <span
          className={"status " + (l.countedMilli === null ? "Waiting" : "Done")}
        >
          {l.countedMilli === null
            ? t("Not counted")
            : quantity(l.countedMilli, unit)}
        </span>
      </div>
      {books && (
        <small>
          {[
            t("Book") + " " + quantity(l.bookMilli, unit),
            l.differenceMilli !== null &&
              t("Difference") + " " + signed(l.differenceMilli, unit),
            l.movedMilli !== 0 &&
              t("Moved since") + " " + signed(l.movedMilli, unit),
          ]
            .filter(Boolean)
            .join(" · ")}
        </small>
      )}
      {!c.canCount && (l.note || l.reason) && (
        <small>
          {[t(countReasons[l.reason] ?? ""), l.note]
            .filter(Boolean)
            .join(" · ")}
        </small>
      )}
      <Shots photos={l.photos} t={t} />
      {c.canCount && (
        <Entry key={round} {...{ c, l, unit, actor, save, busy, found, t }} />
      )}
      {error}
    </li>
  );
}
function Entry({ c, l, unit, actor, save, busy, found, t }) {
  const taken = usePhotos(),
    [failed, fail] = useState("");
  return (
    <form
      className="storesEntry"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = Object.fromEntries(new FormData(e.currentTarget));
        fail("");
        try {
          const photos = await taken.send();
          await save({
            countedMilli: milli(f.counted),
            note: f.note,
            reason: f.reason,
            photos,
          });
        } catch (problem) {
          fail(problem.message);
        }
      }}
    >
      <label>
        {t("Counted")} ({unit})
        <input
          name="counted"
          type="number"
          inputMode="decimal"
          min="0"
          step="0.001"
          required
          defaultValue={
            l.countedMilli === null && !found
              ? ""
              : (l.countedMilli ?? found) / 1000
          }
        />
      </label>
      <label>
        {t("Reason if it differs")}
        <select name="reason" defaultValue={l.reason ?? "MEASUREMENT"}>
          {Object.entries(countReasons).map(([key, label]) => (
            <option key={key} value={key}>
              {t(label)}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t("Note")}
        <input name="note" maxLength={300} defaultValue={l.note ?? ""} />
      </label>
      <PhotoRow
        {...{ actor, taken, t }}
        project={c.project}
        purposes={Object.entries(countPhotos)}
      />
      {failed && <p role="alert">{t(failed)}</p>}
      <button disabled={busy}>{t("Save")}</button>
    </form>
  );
}
