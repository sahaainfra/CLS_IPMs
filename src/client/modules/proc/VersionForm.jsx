import { useEffect, useState } from "react";
import { BookOpenText, FileText, Pencil, Plus, Trash2 } from "lucide-react";
import {
  itemGroups,
  ownText,
  termCategories,
  termOrderTypes,
  termsPath,
} from "../../../shared/orderTerms";
import { useServerData } from "../../platform/shell/useNavigation";
import { Overlay } from "../../platform/shell/ShellParts";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { PageHeader } from "../../platform/workdesk/PageHeader";
import { useSend } from "./parts";
import {
  Blanks,
  CategorySelect,
  Foot,
  readFields,
  ValueFields,
} from "./TermSheets";
const root = termsPath.slice(1);
// A new version: the clauses and templates that change, and why. Nothing is in
// use before the approval.
export function VersionForm({ library, replaces, saved, close, t }) {
  const templates = useServerData(true, root + "/templates", "", undefined, ""),
    back = useServerData(!!replaces, root + "/versions/" + replaces),
    { busy, send, error } = useSend(root, t),
    [clauses, setClauses] = useState([]),
    [changes, setTemplates] = useState([]),
    [reason, why] = useState(""),
    [sheet, open] = useState(null);
  // A version that came back starts with the words it had.
  useEffect(() => {
    const v = back.data;
    if (!v) return;
    why(v.reason);
    setClauses(
      v.clauses.map((c) =>
        c.kind === "RETIRED"
          ? { ...c.before, retire: true }
          : { ...c.after, isNew: c.kind === "NEW" },
      ),
    );
    setTemplates(
      v.templates.map((x) => ({ ...x.draft, isNew: x.kind === "NEW" })),
    );
  }, [back.data]);
  const known = new Map(library.rows.map((r) => [r.code, r]));
  for (const c of clauses) if (c.code && !c.retire) known.set(c.code, c);
  for (const c of clauses) if (c.retire) known.delete(c.code);
  const put = (set) => (at, row) =>
      set((all) =>
        at === null ? [...all, row] : all.map((x, i) => (i === at ? row : x)),
      ),
    drop = (set, at) => set((all) => all.filter((_, i) => i !== at));
  const Rows = ({ rows, set, kind }) => (
    <ul className="termsVersions">
      {rows.map((r, i) => (
        <li key={(r.code ?? r.name) + i}>
          <span>
            <b>
              {r.code && r.code + " · "}
              {r.title ?? t(r.name)}
            </b>
            <small>
              {t(r.retire ? "Retired" : r.isNew ? "New" : "Changed")}
            </small>
          </span>
          {!r.retire && (
            <button
              type="button"
              aria-label={t("Change") + ": " + (r.title ?? r.name)}
              onClick={() => open({ kind, at: i, row: r })}
            >
              <Pencil size={15} aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            aria-label={t("Remove") + ": " + (r.title ?? r.name)}
            onClick={() => drop(set, i)}
          >
            <Trash2 size={15} aria-hidden="true" />
          </button>
        </li>
      ))}
    </ul>
  );
  return (
    <div className="finMaster procPage termsPage">
      <PageHeader
        t={t}
        title={t("New version")}
        glyph={<BookOpenText size={20} aria-hidden="true" />}
        parent={t("Terms and conditions library")}
        back={close}
      />
      <div className="termsColumns">
        <div>
          <div className="termsCard">
            <DeskSection
              icon={FileText}
              title={t("Clauses")}
              count={clauses.length}
            >
              <Rows rows={clauses} set={setClauses} kind="clause" />
              <div className="termsActs termsPadded">
                <button
                  type="button"
                  onClick={() => open({ kind: "pick", at: null })}
                >
                  <Pencil size={15} aria-hidden="true" />
                  {t("Change a clause")}
                </button>
                <button
                  type="button"
                  onClick={() => open({ kind: "clause", at: null, row: null })}
                >
                  <Plus size={15} aria-hidden="true" />
                  {t("New clause")}
                </button>
              </div>
            </DeskSection>
          </div>
          <div className="termsCard">
            <DeskSection
              icon={BookOpenText}
              title={t("Templates")}
              count={changes.length}
            >
              <Rows rows={changes} set={setTemplates} kind="template" />
              <div className="termsPadded">
                <button
                  type="button"
                  disabled={!templates.data}
                  onClick={() =>
                    open({ kind: "template", at: null, row: null })
                  }
                >
                  <Plus size={15} aria-hidden="true" />
                  {t("Change or add a template")}
                </button>
              </div>
            </DeskSection>
          </div>
        </div>
        <div>
          <form
            className="termsCard termsPadded termsForm"
            onSubmit={(e) => {
              e.preventDefault();
              send(
                "/clauses/versions",
                "POST",
                {
                  reason,
                  ...(replaces && { replaces }),
                  clauses: clauses.map(({ isNew, ...c }) => c),
                  templates: changes.map(({ isNew, ...x }) => x),
                },
                (v) => saved(v.id),
              );
            }}
          >
            <label>
              {t("Reason")}
              <textarea
                rows={3}
                minLength={10}
                maxLength={1000}
                required
                value={reason}
                onChange={(e) => why(e.target.value)}
              />
            </label>
            <small>
              {t(
                "The CFO approves a version. A change of payment or disputes clauses also needs the Director.",
              )}
            </small>
            {error}
            <Foot
              {...{ close, t }}
              busy={busy || !(clauses.length + changes.length)}
              label="Send for approval"
            />
          </form>
        </div>
      </div>
      {sheet?.kind === "pick" && (
        <Pick
          rows={library.rows.filter(
            (r) => !clauses.some((c) => c.code === r.code),
          )}
          close={() => open(null)}
          change={(row) => open({ kind: "clause", at: null, row })}
          retire={(row) => {
            put(setClauses)(null, { ...row, retire: true });
            open(null);
          }}
          t={t}
        />
      )}
      {sheet?.kind === "clause" && (
        <ClauseForm
          row={sheet.row}
          close={() => open(null)}
          keep={(row) => {
            put(setClauses)(sheet.at, row);
            open(null);
          }}
          t={t}
        />
      )}
      {sheet?.kind === "template" && (
        <TemplateForm
          row={sheet.row}
          data={templates.data}
          known={[...known.values()]}
          close={() => open(null)}
          keep={(row) => {
            put(setTemplates)(sheet.at, row);
            open(null);
          }}
          t={t}
        />
      )}
    </div>
  );
}
function Pick({ rows, change, retire, close, t }) {
  const [code, choose] = useState(""),
    row = rows.find((r) => r.code === code);
  return (
    <Overlay title={t("Change a clause")} close={close} t={t}>
      <div className="termsForm">
        <label>
          {t("Clause")}
          <select value={code} onChange={(e) => choose(e.target.value)}>
            <option value="">{t("Choose")}</option>
            {rows.map((r) => (
              <option key={r.code} value={r.code}>
                {r.code} · {r.title}
              </option>
            ))}
          </select>
        </label>
        {row && <p className="termsWords">{row.text}</p>}
        <div className="termsActs">
          <button type="button" disabled={!row} onClick={() => retire(row)}>
            {t("Retire")}
          </button>
          <button
            type="button"
            className="primary"
            disabled={!row}
            onClick={() => change(row)}
          >
            {t("Change")}
          </button>
        </div>
      </div>
    </Overlay>
  );
}
function ClauseForm({ row, keep, close, t }) {
  const start = row ?? {
    category: "QUALITY",
    appliesTo: ["PO"],
    mandatory: false,
  };
  const [applies, choose] = useState(start.appliesTo);
  return (
    <Overlay title={row ? "Change a clause" : "New clause"} close={close} t={t}>
      <form
        className="termsForm"
        onSubmit={(e) => {
          e.preventDefault();
          const b = Object.fromEntries(new FormData(e.currentTarget));
          keep({
            ...(row?.code && { code: row.code }),
            isNew: row ? !!row.isNew : true,
            category: b.category,
            title: b.title,
            text: b.text,
            textTe: b.textTe || null,
            mandatory: !!b.mandatory,
            appliesTo: applies,
          });
        }}
      >
        {row?.code && <b>{row.code}</b>}
        <CategorySelect name="category" defaultValue={start.category} t={t} />
        <label>
          {t("Title")}
          <input
            name="title"
            defaultValue={start.title}
            minLength={3}
            maxLength={120}
            required
          />
        </label>
        <label>
          {t("Text")}
          <textarea
            name="text"
            rows={6}
            defaultValue={start.text}
            minLength={ownText}
            maxLength={4000}
            required
          />
        </label>
        <Blanks t={t} />
        <label>
          {t("Text in Telugu, if wanted")}
          <textarea
            name="textTe"
            lang="te"
            rows={3}
            defaultValue={start.textTe ?? ""}
            maxLength={4000}
          />
        </label>
        <fieldset>
          <legend>{t("Applies to")}</legend>
          {Object.entries(termOrderTypes).map(([key, label]) => (
            <label key={key} className="termsTick">
              <input
                type="checkbox"
                checked={applies.includes(key)}
                onChange={(e) =>
                  choose((all) =>
                    e.target.checked
                      ? [...all, key]
                      : all.filter((x) => x !== key),
                  )
                }
              />
              <span>{t(label)}</span>
            </label>
          ))}
        </fieldset>
        <label className="termsTick">
          <input
            type="checkbox"
            name="mandatory"
            defaultChecked={start.mandatory}
          />
          <span>{t("Mandatory: it cannot be switched off")}</span>
        </label>
        <Foot {...{ close, t }} busy={!applies.length} label="Keep" />
      </form>
    </Overlay>
  );
}
function TemplateForm({ row, data, known, keep, close, t }) {
  const [id, choose] = useState(row?.id ?? (row ? "new" : "")),
    base = row ?? data.rows.find((r) => r.id === id) ?? null,
    [type, setType] = useState(row?.orderType ?? "PO"),
    [project, setProject] = useState(row?.projectId ?? ""),
    [from, setFrom] = useState(row?.baseId ?? ""),
    orderType = base?.orderType ?? type,
    [list, set] = useState(row?.clauses ?? null);
  const start = data.rows.find((r) => r.id === from) ?? base,
    chosen = list ?? start?.clauses ?? [],
    has = new Map(chosen.map((c) => [c.code, c.on]));
  const again = (fn, value) => {
    fn(value);
    set(null);
  };
  return (
    <Overlay title={t("Template")} close={close} t={t}>
      <form
        className="termsForm"
        key={id + from}
        onSubmit={(e) => {
          e.preventDefault();
          const b = Object.fromEntries(new FormData(e.currentTarget));
          keep({
            ...(base?.id ? { id: base.id } : { isNew: true }),
            name: b.name,
            orderType,
            itemGroup: base?.itemGroup ?? b.itemGroup,
            projectId: base ? base.projectId : project || null,
            ...(from && { baseId: from }),
            ...readFields(b),
            clauses: known
              .filter((c) => has.has(c.code))
              .map((c) => ({ code: c.code, on: has.get(c.code) })),
          });
        }}
      >
        {!row && (
          <label>
            {t("Template")}
            <select
              required
              value={id}
              onChange={(e) => again(choose, e.target.value)}
            >
              <option value="">{t("Choose")}</option>
              <option value="new">{t("New template")}</option>
              {data.rows.map((r) => (
                <option key={r.id} value={r.id}>
                  {t(r.name)}
                </option>
              ))}
            </select>
          </label>
        )}
        {id === "new" && !row && (
          <>
            <label>
              {t("Kind of order")}
              <select
                value={type}
                onChange={(e) => again(setType, e.target.value)}
              >
                {Object.entries(termOrderTypes).map(([key, label]) => (
                  <option key={key} value={key}>
                    {t(label)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("Item group")}
              <select name="itemGroup">
                {Object.entries(itemGroups).map(([key, label]) => (
                  <option key={key} value={key}>
                    {t(label)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("For")}
              <select
                value={project}
                onChange={(e) => setProject(e.target.value)}
              >
                <option value="">{t("Whole company")}</option>
                {data.projects.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("Start from the template")}
              <select
                required={!!project}
                value={from}
                onChange={(e) => again(setFrom, e.target.value)}
              >
                <option value="">{t("None")}</option>
                {data.rows
                  .filter((r) => r.orderType === type && !r.projectId)
                  .map((r) => (
                    <option key={r.id} value={r.id}>
                      {t(r.name)}
                    </option>
                  ))}
              </select>
            </label>
          </>
        )}
        {id && (
          <>
            <label>
              {t("Name")}
              <input
                name="name"
                defaultValue={base?.name ?? ""}
                minLength={3}
                maxLength={80}
                required
              />
            </label>
            <ValueFields values={start ?? {}} t={t} />
            <fieldset className="termsChoose">
              <legend>
                {t("Clauses")} · {chosen.length}
              </legend>
              {Object.entries(termCategories).map(([key, title]) => {
                const rows = known.filter(
                  (c) =>
                    c.category === key &&
                    c.code &&
                    c.appliesTo.includes(orderType),
                );
                return rows.length ? (
                  <div key={key}>
                    <small>{t(title)}</small>
                    {rows.map((c) => (
                      <label key={c.code} className="termsTick">
                        <input
                          type="checkbox"
                          checked={has.has(c.code)}
                          onChange={(e) =>
                            set(
                              e.target.checked
                                ? [...chosen, { code: c.code, on: true }]
                                : chosen.filter((x) => x.code !== c.code),
                            )
                          }
                        />
                        <span>
                          {c.title} <small>{c.code}</small>
                        </span>
                        {has.has(c.code) && !c.mandatory && (
                          <button
                            type="button"
                            aria-pressed={has.get(c.code)}
                            aria-label={t("Starts switched on") + ": " + c.title}
                            onClick={() =>
                              set(
                                chosen.map((x) =>
                                  x.code === c.code ? { ...x, on: !x.on } : x,
                                ),
                              )
                            }
                          >
                            {t(has.get(c.code) ? "On" : "Off")}
                          </button>
                        )}
                      </label>
                    ))}
                  </div>
                ) : null;
              })}
            </fieldset>
          </>
        )}
        <Foot {...{ close, t }} busy={!id || !chosen.length} label="Keep" />
      </form>
    </Overlay>
  );
}
