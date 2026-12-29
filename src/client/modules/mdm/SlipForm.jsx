import { FileText, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { slipActions } from "../../../shared/rateSchedules";
import { todayIST } from "../../../shared/today";
import { api } from "../../platform/api/client";
import { useServerData } from "../../platform/shell/useNavigation";
import { PageHeader } from "../../platform/workdesk/PageHeader";
import { Failed, PickPaper, sendPapers, useSend } from "./partners/parts";
import { per } from "./sorParts";
const rupees = (v) => (v == null ? "" : (v / 100).toFixed(2)),
  paise = (v) => (v === "" || v == null ? null : Math.round(Number(v) * 100));
const blank = () => ({
  key: crypto.randomUUID(),
  action: "CHANGE",
  code: "",
  now: null,
});
// What the form holds of an item: its words and its rates in rupees.
const facts = (x) => ({
  words: x.text ?? x.words,
  unit: x.unit,
  rate: rupees(x.rate),
  labour: rupees(x.labour),
  material: rupees(x.material),
  regions: x.regions
    ? Object.fromEntries(
        Object.entries(x.regions).map(([k, v]) => [k, rupees(v)]),
      )
    : null,
});
const asSent = ({ action, code, kind, words, unit, chapter, ...l }) => ({
  action,
  code,
  ...(action !== "DELETE" && {
    text: words,
    ...(kind !== "NOT_PRICED" && {
      unit,
      rate: paise(l.rate) ?? 0,
      labour: paise(l.labour),
      material: paise(l.material),
      ...(l.regions && {
        regions: Object.fromEntries(
          Object.entries(l.regions).map(([k, v]) => [k, paise(v) ?? 0]),
        ),
      }),
    }),
    ...(action === "ADD" && { chapter, level: 2 }),
  }),
});
export function SlipForm({ book, slip, actor, close, done, t }) {
  const [lines, set] = useState(() =>
      slip
        ? slip.lines.map((l) => ({
            key: l.code,
            action: l.action,
            code: l.code,
            chapter: l.chapter,
            kind: l.kind,
            now:
              l.action === "ADD"
                ? null
                : { words: l.oldWords, rate: l.oldRate, unit: l.oldUnit },
            ...facts(l),
          }))
        : [blank()],
    ),
    [picked, pick] = useState(null),
    { busy, error, send } = useSend(done),
    chapters = useServerData(true, "mdm/sor/books/" + book.id + "/chapters")
      .data?.rows,
    ready = lines.length > 0 && lines.every((l) => l.action === "ADD" || l.now);
  function submit(e) {
    e.preventDefault();
    const f = new FormData(e.currentTarget),
      text = (k) => String(f.get(k) ?? "").trim(),
      release =
        /** @type {SubmitEvent} */ (e.nativeEvent).submitter?.getAttribute(
          "value",
        ) === "send";
    send(async (key) => {
      const papers = picked
        ? await sendPapers(actor, book.project, { file: picked })
        : null;
      return api("mdm/sor/corrections", {
        method: "POST",
        key,
        body: {
          ...(slip && { id: slip.id, version: slip.version }),
          bookId: book.id,
          number: text("number"),
          slipDate: text("slipDate"),
          effectiveFrom: text("effectiveFrom"),
          note: text("note"),
          fileId: papers?.file.fileId ?? slip?.file?.id ?? null,
          lines: lines.map(asSent),
          send: release,
        },
      });
    });
  }
  return (
    <section className="raPages sorPage jmsPage jmsStack notePage">
      <PageHeader
        t={t}
        glyph={<FileText />}
        title={t("Correction slip")}
        parent={t("Cancel")}
        back={close}
      />
      <form className="jmsStack noteForm sorForm" onSubmit={submit}>
        <section className="noteCard notePad jmsStack">
          <p className="partnerNote">
            {book.title || book.code} · {book.year}
          </p>
          <div className="sorAsk">
            <label>
              {t("Slip number")}
              <input
                name="number"
                required
                maxLength={40}
                defaultValue={slip?.number}
              />
            </label>
            <label>
              {t("Dated")}
              <input
                name="slipDate"
                type="date"
                required
                max={todayIST()}
                defaultValue={slip?.date}
              />
            </label>
            <label>
              {t("Counts from")}
              <input
                name="effectiveFrom"
                type="date"
                required
                min={book.from}
                defaultValue={slip?.from}
              />
            </label>
          </div>
          <label>
            {t("Note")} ({t("optional")})
            <input name="note" maxLength={200} defaultValue={slip?.note} />
          </label>
          <PickPaper
            label="Circular"
            has={!!slip?.file}
            {...{ picked, pick, actor, t }}
            projectId={book.project}
          />
        </section>
        {lines.map((l, i) => (
          <SlipLine
            key={l.key}
            {...{ l, book, chapters, t }}
            change={(more) =>
              set((all) => all.map((x, n) => (n === i ? { ...x, ...more } : x)))
            }
            drop={
              lines.length > 1 ? () => set(lines.filter((x) => x !== l)) : null
            }
          />
        ))}
        <button
          type="button"
          className="sorAdd"
          onClick={() => set([...lines, blank()])}
        >
          <Plus size={16} aria-hidden="true" />
          {t("Add item")}
        </button>
        <Failed t={t} words={error} />
        <div className="noteActs">
          <button value="save" disabled={busy || !ready}>
            {t("Save draft")}
          </button>
          <button className="primary" value="send" disabled={busy || !ready}>
            {t("Send for release")}
          </button>
        </div>
      </form>
    </section>
  );
}
function SlipLine({ l, book, chapters, change, drop, t }) {
  const [missing, say] = useState(""),
    adds = l.action === "ADD",
    field = (key, label, /** @type {any} */ more = {}) => (
      <label>
        {t(label)}
        <input
          value={l[key] ?? ""}
          onChange={(e) => change({ [key]: e.target.value })}
          {...more}
        />
      </label>
    ),
    /** @type {any} */
    money = { type: "number", min: "0", step: "0.01", inputMode: "decimal" };
  // The item as it stands in the edition now, with the slips in force.
  async function find() {
    const code = l.code.trim().toUpperCase();
    if (adds || !code || (l.now && l.code === code)) return;
    say("");
    try {
      const { rows } = await api("mdm/sor/books/" + book.id + "/items", {
          query: { search: code },
        }),
        now = rows.find((r) => r.code === code && !r.deleted);
      if (!now) say("The edition has no such item");
      change({
        code,
        now: now ? { words: now.words, rate: now.rate, unit: now.unit } : null,
        kind: now?.kind,
        ...(now && facts(now)),
      });
    } catch (e) {
      say(e.message);
    }
  }
  return (
    <section className="noteCard notePad jmsStack" data-line="">
      <div className="sorAsk">
        <label>
          {t("What the slip does")}
          <select
            value={l.action}
            onChange={(e) =>
              change({ action: e.target.value, now: null, kind: undefined })
            }
          >
            {Object.entries(slipActions).map(([k, label]) => (
              <option key={k} value={k}>
                {t(label)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("Item code")}
          <input
            required
            maxLength={40}
            value={l.code}
            autoCapitalize="characters"
            onChange={(e) => change({ code: e.target.value, now: null })}
            onBlur={find}
          />
        </label>
        {adds && (
          <label>
            {t("Chapter")}
            <select
              required
              value={l.chapter ?? ""}
              onChange={(e) => change({ chapter: e.target.value })}
            >
              <option value="" disabled>
                {t("Choose")}
              </option>
              {chapters?.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} {c.title}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {missing && <Failed t={t} words={missing} />}
      {l.now && (
        <p className="noteQuote">
          <small>{t("Now in the book")}</small>
          {l.now.words}
          {l.kind !== "NOT_PRICED" && <> · {per(l.now.rate, l.now.unit, t)}</>}
        </p>
      )}
      {(adds || (l.now && l.action === "CHANGE")) && (
        <>
          <label>
            {t("Words of the item")}
            <textarea
              required
              rows={2}
              maxLength={4000}
              value={l.words ?? ""}
              onChange={(e) => change({ words: e.target.value })}
            />
          </label>
          {l.kind !== "NOT_PRICED" && (
            <div className="sorAsk">
              {field("unit", "Unit", { required: true, maxLength: 40 })}
              {field("rate", "New rate", {
                ...money,
                required: true,
                // The split belongs to the older rate.
                onChange: (e) =>
                  change({ rate: e.target.value, labour: "", material: "" }),
              })}
              {field("labour", "Labour in the rate", money)}
              {field("material", "Material in the rate", money)}
              {l.regions &&
                Object.entries(l.regions).map(([name, v]) => (
                  <label key={name}>
                    {t("New rate")} · {name}
                    <input
                      {...money}
                      required
                      value={v}
                      onChange={(e) =>
                        change({
                          regions: { ...l.regions, [name]: e.target.value },
                        })
                      }
                    />
                  </label>
                ))}
            </div>
          )}
        </>
      )}
      {drop && (
        <button type="button" className="sorDrop" onClick={drop}>
          <Trash2 size={16} aria-hidden="true" />
          {t("Remove")}
        </button>
      )}
    </section>
  );
}
