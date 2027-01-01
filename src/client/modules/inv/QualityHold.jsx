import { DeskSection } from "../../platform/workdesk/DeskParts";
import { useEffect, useRef, useState } from "react";
import { FlaskConical, History as SectionHistory, X } from "lucide-react";
import { receiptsPath } from "../../../shared/stores";
import { useServerData } from "../../platform/shell/useNavigation";
import { PageHeader } from "../../platform/workdesk/PageHeader";
import { fullDate } from "../fin/words";
import { Shell, useSend } from "../proc/parts";
import { Fields, Sheet } from "./Receipt";
import { storesText } from "./words";
import "../fin/finance.css";
import "../proc/proc.css";
import "./stores.css";
const Said = ({ r, t }) =>
  r.by ? (
    <small>
      {r.by} · {fullDate(r.on.slice(0, 10))} · {t(r.reason)}
    </small>
  ) : (
    <small>{t("As the company started")}</small>
  );
// One switch for each material that needs a test.
export default function QualityHold({ actor, go, scope }) {
  const t = storesText(actor.language),
    [chosen, choose] = useState(""),
    [version, refresh] = useState(0),
    [asking, ask] = useState(null),
    [find, search] = useState("");
  const project = scope === "all" || !scope ? chosen : scope,
    { data, error } = useServerData(
      true,
      "inv/quality-hold",
      "",
      { ...(project && { projectId: project }), ...(find && { item: find }) },
      String(version),
      true,
    );
  const title = t("Hold until test report"),
    back = () => go(receiptsPath, "All", "", scope);
  if (!data) return <Shell {...{ title, back, error, t }} />;
  const row = (r, name, code, note = "") => (
    <li key={code || "all"}>
      <div>
        <b>{name}</b>
        <button
          type="button"
          role="switch"
          className="storesSwitch"
          aria-checked={r.hold}
          aria-label={name}
          disabled={!data.canEdit}
          onClick={() =>
            ask({
              code,
              name,
              hold: !r.hold,
              held: r.heldLines ?? data.heldLines,
              contract: r.contract ?? [],
            })
          }
        >
          {t(r.hold ? "On" : "Off")}
        </button>
      </div>
      <Said r={r} t={t} />
      {note && <small>{note}</small>}
    </li>
  );
  return (
    <div className="finMaster procPage storesPage">
      <PageHeader
        t={t}
        title={title}
        parent={t("Goods received")}
        back={back}
        project={
          (scope === "all" || !scope) &&
          data.projects.length > 1 && (
            <select
              className="singleProject"
              aria-label={t("Project")}
              value={data.project}
              onChange={(e) => choose(e.target.value)}
            >
              {data.projects.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.name}
                </option>
              ))}
            </select>
          )
        }
      />
      <ul className="panel procCards">
        {row(
          data.project_rule,
          t("Whole project"),
          "",
          t("Cement and steel stay On unless you switch them Off too"),
        )}
        {data.rows.map((r) =>
          row(
            r,
            r.name,
            r.code,
            r.heldLines > 0
              ? t(
                  `${r.heldLines} ${r.heldLines === 1 ? "line" : "lines"} on hold now`,
                )
              : "",
          ),
        )}
      </ul>
      <Marks
        key={data.project}
        {...{ data, find, search, t }}
        done={() => refresh((n) => n + 1)}
      />
      {data.history.length > 0 && (
        <DeskSection
          className="panel padBox storesHistory"
          title={t("Changes")}
          icon={SectionHistory}
          initial={false}
        >
          <ul className="procCards">
            {data.history.map((h) => (
              <li key={h.id}>
                <b>
                  {h.category
                    ? (data.rows.find((r) => r.code === h.category)?.name ??
                      h.category)
                    : t(h.company ? "Company" : "Whole project")}
                  : {t(h.hold ? "On" : "Off")}
                </b>
                <Said r={h} t={t} />
              </li>
            ))}
          </ul>
        </DeskSection>
      )}
      {asking && (
        <Ask
          {...{ asking, data, t }}
          close={() => ask(null)}
          done={() => {
            ask(null);
            refresh((n) => n + 1);
          }}
        />
      )}
    </div>
  );
}
const markWord = (needs) =>
  needs === null ? "Not decided" : needs ? "Needs a test" : "No test needed";
// Which materials need a test at all. The Quality Manager decides it, for a
// category or for one item of it.
function Marks({ data, find, search, done, t }) {
  const { canEdit, categories, items, found } = data.tests,
    [text, type] = useState(find),
    [chosen, choose] = useState(null);
  useEffect(() => {
    const wait = setTimeout(() => search(text.trim()), 300);
    return () => clearTimeout(wait);
  }, [text, search]);
  const own = (r) =>
    r.needsTest === null
      ? t("As its category") + ": " + t(markWord(r.categoryNeedsTest))
      : t(markWord(r.needsTest));
  const row = (r, item) => (
    <li key={r.code}>
      <div>
        <b>{r.name}</b>
        <span className="storesMark">
          <span
            className={
              "status " +
              ((item ? (r.needsTest ?? r.categoryNeedsTest) : r.needsTest)
                ? "Waiting"
                : "")
            }
          >
            {item ? own(r) : t(markWord(r.needsTest))}
          </span>
          {canEdit && (
            <button
              type="button"
              aria-label={t("Change") + " " + r.name}
              onClick={() => choose({ ...r, item })}
            >
              {t("Change")}
            </button>
          )}
        </span>
      </div>
      {item && (
        <small>{[r.code, r.category].filter(Boolean).join(" · ")}</small>
      )}
      {r.by && <Said r={r} t={t} />}
    </li>
  );
  return (
    <DeskSection
      className="panel padBox storesMarks"
      title={t("What needs a test")}
      icon={FlaskConical}
    >
      <p className="muted storesNote">
        {t("The Quality Manager decides it. It counts for new receipts.")}
      </p>
      <ul className="procCards">{categories.map((r) => row(r, false))}</ul>
      {items.length > 0 && (
        <>
          <h3>{t("Items that differ from their category")}</h3>
          <ul className="procCards">{items.map((r) => row(r, true))}</ul>
        </>
      )}
      {canEdit && (
        <>
          <label>
            {t("Find an item to mark")}
            <input
              type="search"
              maxLength={80}
              value={text}
              onChange={(e) => type(e.target.value)}
            />
          </label>
          {find.length > 1 && (
            <ul className="procCards">
              {found
                .filter((r) => !items.some((x) => x.code === r.code))
                .map((r) => row(r, true))}
              {!found.length && <li>{t("No item found")}</li>}
            </ul>
          )}
        </>
      )}
      {chosen && (
        <Mark
          {...{ chosen, t }}
          project={data.project}
          close={() => choose(null)}
          done={() => {
            choose(null);
            done();
          }}
        />
      )}
    </DeskSection>
  );
}
function Mark({ chosen, project, close, done, t }) {
  const { busy, send, error } = useSend("inv/needs-test", t),
    choices = [
      { needs: true, label: "Needs a test" },
      { needs: false, label: "No test needed" },
      ...(chosen.item ? [{ needs: null, label: "As its category" }] : []),
    ].filter((x) => x.needs !== chosen.needsTest);
  return (
    <Sheet label={chosen.name} {...{ close, t }}>
      <Fields
        label="Save"
        {...{ busy, error, t }}
        submit={(f) =>
          send(
            "",
            "PUT",
            {
              projectId: project,
              [chosen.item ? "itemCode" : "categoryId"]: chosen.code,
              needsTest: choices.find((x) => x.label === f.mark).needs,
              reason: f.reason,
            },
            done,
          )
        }
      >
        <label>
          {t("Test before use")}
          <select name="mark">
            {choices.map(({ label }) => (
              <option key={label} value={label}>
                {t(label)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("Reason")}
          <textarea
            name="reason"
            rows={2}
            required
            minLength={10}
            maxLength={500}
          />
        </label>
      </Fields>
    </Sheet>
  );
}
function Ask({ asking, data, close, done, t }) {
  const ref = useRef(null),
    [company, whole] = useState(false),
    [release, set] = useState(false),
    { busy, send, error } = useSend("inv/quality-hold", t);
  useEffect(() => {
    ref.current.showModal();
  }, []);
  const label = asking.name + ": " + t(asking.hold ? "On" : "Off");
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
      <form
        className="sheetContents procEnd"
        onSubmit={(e) => {
          e.preventDefault();
          send(
            "",
            "PUT",
            {
              projectId: company ? null : data.project,
              categoryId: asking.code || null,
              hold: asking.hold,
              reason: new FormData(e.currentTarget).get("reason"),
              releaseHeld: release,
            },
            done,
          );
        }}
      >
        <p>{t("Keep it On for cement and steel, and for government work")}</p>
        {asking.contract.length > 0 && (
          <p data-contract>
            {t("The contract asks for these tests also without the hold")}: {asking.contract.join("; ")}
          </p>
        )}
        {!asking.hold && asking.held > 0 && (
          <label className="storesTick">
            <input
              type="checkbox"
              checked={release}
              onChange={(e) => set(e.target.checked)}
            />
            {t(
              `${asking.held} ${asking.held === 1 ? "line is" : "lines are"} on hold now. Release them as No test report?`,
            )}
          </label>
        )}
        {data.canCompany && (
          <label className="storesTick">
            <input
              type="checkbox"
              checked={company}
              onChange={(e) => whole(e.target.checked)}
            />
            {t("For the whole company")}
          </label>
        )}
        <label>
          {t("Reason")}
          <textarea
            name="reason"
            rows={2}
            required
            minLength={10}
            maxLength={500}
          />
        </label>
        {error}
        <button className="primary" disabled={busy}>
          {t("Save")}
        </button>
      </form>
    </dialog>
  );
}
