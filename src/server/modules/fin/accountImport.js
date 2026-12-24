import { check } from "../eng/validators.js";
import { dimensions, rules } from "../../../shared/finance.js";
import { finScope } from "./access.js";
import { trial, waitingItems } from "./changes.js";
import { kinds } from "./kinds.js";
import { listAccounts } from "./service.js";
const flag = "ff.mdm.p0605",
  max = 200;
const cell = (v) => String(v ?? "").trim();
const plain = (v) => cell(v).toLowerCase().replaceAll("_", " ");
// Reads the rows of a file against the chart. Saves nothing: the answer holds
// the items of the change request that would bring the file in.
export function checkImport(deps, a, b) {
  const s = finScope(deps, a, "fin.coa.edit", flag);
  check(
    Array.isArray(b?.rows) &&
      b.rows.length > 0 &&
      b.rows.length <= max &&
      b.rows.every((r) => r && typeof r === "object"),
    422,
    "Use a file with 1 to " + max + " accounts",
  );
  const groups = listAccounts(deps, a).rows.filter(
      (r) => r.level === "SCHEDULE",
    ),
    waiting = [...waitingItems(s, "ACCOUNT"), ...waitingItems(s, "DIMENSIONS")],
    seen = new Set();
  const read = (r) => {
    const code = cell(r.code);
    check(/^\d{6}$/.test(code), 422, "The account code has six digits");
    check(!seen.has(code), 422, "The code is in the file twice");
    seen.add(code);
    const wait = waiting.find((i) => i.key === code);
    check(!wait, 422, "Waits for approval in " + wait?.reference);
    const before = kinds.ACCOUNT.read(s, code) || null,
      had = before && kinds.DIMENSIONS.read(s, code);
    const group = cell(r.group)
      ? groups.find(
          (g) => g.code === cell(r.group) || plain(g.name) === plain(r.group),
        )?.code
      : before?.group;
    check(group, 422, "The account group is not in the chart");
    // An empty cell leaves what the chart has.
    const values = {
        name: cell(r.name) || before?.name,
        group,
        state: before?.state ?? "ACTIVE",
      },
      set = {};
    for (const [key, name] of dimensions) {
      const word = plain(r[key]);
      if (!word) continue;
      const rule = Object.keys(rules).find((x) => plain(x) === word);
      check(rule, 422, "Check the rule of " + name);
      if (rule !== (had?.[key] ?? "OPTIONAL")) set[key] = rule;
    }
    kinds.ACCOUNT.write(s, code, values);
    if (Object.keys(set).length)
      kinds.DIMENSIONS.write(s, code, { ...had, ...set });
    const changed =
      !before || Object.entries(values).some(([key, v]) => before[key] !== v);
    return [
      ...(changed
        ? [
            {
              kind: "ACCOUNT",
              key: code,
              values: { name: values.name, group },
            },
          ]
        : []),
      ...(Object.keys(set).length
        ? [{ kind: "DIMENSIONS", key: code, values: set }]
        : []),
    ].map((i) => ({ ...i, fresh: !before }));
  };
  const items = [],
    count = { new: 0, changed: 0, same: 0, errors: 0 };
  const rows = b.rows.map((r, i) => {
    const row = { line: i + 1, code: cell(r.code), name: cell(r.name) };
    try {
      const found = trial(deps, () => read(r));
      const result = !found.length
        ? "same"
        : found[0].fresh
          ? "new"
          : "changed";
      count[result]++;
      items.push(
        ...found.map(({ kind, key, values }) => ({ kind, key, values })),
      );
      return { ...row, result, message: "" };
    } catch (error) {
      if (error.status !== 422) throw error;
      count.errors++;
      return { ...row, result: "error", message: error.message };
    }
  });
  return { count, rows, items };
}
// The chart as a file. The same columns can be read back by the import.
export function chartFile(deps, a) {
  const { rows } = listAccounts(deps, a);
  const quote = (v) => {
    const text = String(v ?? "");
    // A cell that starts like a formula stays text in a spreadsheet.
    return (
      '"' +
      (/^[=+\-@\t\r]/.test(text) ? "'" : "") +
      text.replaceAll('"', '""') +
      '"'
    );
  };
  return [
    ["Code", "Name", "Group", ...dimensions.map(([, name]) => name)],
    ...rows
      .filter((r) => r.level === "ACCOUNT" && r.state !== "PROPOSED")
      .map((r) => [
        r.code,
        r.name,
        r.parent,
        ...dimensions.map(([key]) => rules[r.dimensions[key] ?? "OPTIONAL"]),
      ]),
  ]
    .map((line) => line.map(quote).join(","))
    .join("\r\n");
}
