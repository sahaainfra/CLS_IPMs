import { DeskTabs } from "./DeskParts";
import { useWords } from "../LanguagePicker";
import { useState } from "react";
import { Toolbar } from "./PageHeader";
import { chips, counts, groups, filterRows } from "./workFilters";
import { projects } from "../../modules/ui/home/homeConfig";
export function due(offset) {
  if (!offset) return "Today";
  const date = new Date();
  date.setDate(date.getDate() + offset);
  return date.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}
export function Status({ row }) {
  return <span className={"status " + row.status}>{row.label}</span>;
}
export function WorkRow({
  row,
  selected = false,
  expanded = undefined,
  onClick,
  onKeyDown = undefined,
  record = false,
  className = "",
}) {
  return (
    <button
      type="button"
      className={["workRow", record && "treeLeaf", className].filter(Boolean).join(" ")}
      aria-pressed={record ? selected : undefined}
      aria-current={selected}
      aria-expanded={expanded}
      onClick={onClick}
      onKeyDown={onKeyDown}
    >
      <span>
        <b>
          {row.permission && <em>{row.permission} · </em>}
          {row.title}
        </b>
        <span className="muted">{row.meta}</span>
      </span>
      <span>
        <Status row={row} />
        {(row.date || (expanded === undefined && !record && row.offset !== null)) && (
          <span className="muted">
            {row.date || due(row.offset)}
            {row.date && row.owner && " · " + row.owner}
          </span>
        )}
      </span>
    </button>
  );
}
export function WorkList({
  dashboard = null,
  chipOptions = chips,
  toolbar = false,
  renderTools = undefined,
  groupSummary = undefined,
  filtered = false,
  t = (key) => key,
  rows,
  chip,
  filter,
  select,
  selected,
  expanded = selected,
  detail,
}) {
  const word = useWords();
  const [query, setQuery] = useState("");
  const [byName, setName] = useState(false);
  const [byProject, setProject] = useState(true);
  const term = query.trim().toLocaleLowerCase();
  const matches =
    toolbar && term
      ? rows.filter((row) =>
          [row.title, row.meta, row.id, row.project]
            .join(" ")
            .toLocaleLowerCase()
            .includes(term),
        )
      : rows;
  const list = filtered ? matches : filterRows(matches, chip);
  const sorted =
    toolbar && byName
      ? list.toSorted((a, b) => String(a.title).localeCompare(String(b.title)))
      : list;
  const sections = toolbar && !byProject ? [[null, sorted]] : groups(sorted);
  const total = dashboard
    ? Object.fromEntries(
        chipOptions.map((key) => [
          key,
          dashboard.chips.find((c) => c.key === key.toLowerCase())?.count,
        ]),
      )
    : counts(matches);
  const tabs = (
    <DeskTabs label={t("Work list")}>
      {[
        "core",
        "iam",
        "hr",
        "pay",
        "mdm",
        "plant",
        "rmc",
        "est",
        "proj",
        "fin",
      ].includes(dashboard?.module) && <h2>{t("Work list")}</h2>}
      {chipOptions.map((key) => (
        <button
          key={key}
          aria-pressed={key === chip}
          onClick={() => filter(key)}
        >
          {t(key)} {total[key]?.toLocaleString("en-IN")}
        </button>
      ))}
    </DeskTabs>
  );
  function move(e) {
    if (!["ArrowDown", "ArrowUp"].includes(e.key)) return;
    e.preventDefault();
    const buttons = Array.from(
      e.currentTarget.closest(".worklist").querySelectorAll(".workRow"),
    );
    const next =
      buttons[
        buttons.indexOf(e.currentTarget) + (e.key === "ArrowDown" ? 1 : -1)
      ];
    if (next) {
      next.focus();
      next.click();
    }
  }
  return (
    <div className="panel worklist">
      {renderTools ? (
        renderTools(tabs)
      ) : toolbar ? (
        <Toolbar
          t={t}
          active={chip !== "All" || byName || !byProject}
          search={
            <input
              type="search"
              value={query}
              aria-label={t("Search tasks")}
              placeholder={t("Search tasks")}
              onChange={(e) => setQuery(e.target.value)}
            />
          }
          filters={
            <>
              <button aria-pressed={byName} onClick={() => setName(!byName)}>
                {t("Sort by name")}
              </button>
              <button
                aria-pressed={byProject}
                onClick={() => setProject(!byProject)}
              >
                {t("Group by project")}
              </button>
            </>
          }
          tabs={tabs}
        />
      ) : (
        tabs
      )}
      {!total[chip] && <div className="padBox">{t("No matching tasks")}</div>}
      {sections.map(([code, items]) => (
        <div key={code ?? "ungrouped"}>
          {code && (
            <div className="groupTitle">
              {
                (dashboard?.projects ?? projects).find((p) => p.code === code)
                  ?.name
              }{" "}
              ·{" "}
              {groupSummary ? (
                groupSummary(items)
              ) : (
                <>
                  {dashboard
                    ? dashboard.byProject[code].open
                    : items.filter((i) => i.status !== "Done").length}{" "}
                  {word("open|status")} ·{" "}
                  {dashboard
                    ? dashboard.byProject[code].late
                    : counts(items).Late}{" "}
                  {t("late")}
                </>
              )}
            </div>
          )}
          {items.map((item) => (
            <div key={item.id}>
              <WorkRow
                row={item}
                selected={selected === item.id}
                onClick={() => select(item.id)}
                onKeyDown={move}
              />
              {expanded === item.id && (
                <div className="inlineDetail">{detail}</div>
              )}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
