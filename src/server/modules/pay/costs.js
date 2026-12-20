import { check } from "../eng/validators.js";
export function range({ from, to, fy, month: chosen }, today) {
  if (chosen !== undefined) {
    check(
      typeof chosen === "string" &&
        /^\d{4}-\d{2}$/.test(chosen) &&
        !fy &&
        !from &&
        !to,
      422,
      "Choose a single month or a range",
    );
    from = to = chosen;
  }
  if (fy !== undefined) {
    const year = Number(String(fy).slice(0, 4));
    check(
      typeof fy === "string" &&
        /^\d{4}-\d{2}$/.test(fy) &&
        fy.endsWith(String(year + 1).slice(-2)),
      422,
      "Invalid financial year",
    );
    from = year + "-04";
    to = year + 1 + "-03";
  }
  const month = (value) => {
    check(
      typeof value === "string" &&
        /^[1-9]\d{3}-(0[1-9]|1[012])(-\d\d)?$/.test(value),
      422,
      "Invalid month",
    );
    if (value.length === 10)
      check(
        !isNaN(Date.parse(value)) &&
          new Date(value).toISOString().startsWith(value),
      );
    return value.slice(0, 7);
  };
  from = month(from || to || today);
  to = month(to || from);
  const months = [];
  for (
    let d = new Date(from + "-01");
    d.toISOString().slice(0, 7) <= to && months.length < 25;
    d.setUTCMonth(d.getUTCMonth() + 1)
  )
    months.push(d.toISOString().slice(0, 7));
  check(months.length && months.length <= 24, 422, "Choose 1 to 24 months");
  return { from, to, months };
}
export const column = (key, label, type = "money") => ({
  key,
  label,
  type,
  width: type === "text" ? 26 : 16,
});
export const text = (key, label) => column(key, label, "text");
export const count = (key, label) => column(key, label, "number");
export const sum = (rows, key) =>
  rows.reduce((total, row) => total + (row[key] ?? 0), 0);
export function table(columns, rows, extra = {}) {
  const totals = Object.fromEntries(
    columns
      .filter((c) => c.type !== "text")
      .map((c) => [c.key, sum(rows, c.key)]),
  );
  return {
    columns,
    rows,
    totals: { [columns[0].key]: "Total", ...totals, ...extra },
  };
}
export function groups(rows, key) {
  return Array.from(Map.groupBy(rows, key), ([label, items]) => ({
    label,
    items,
  }));
}
const heads = (rows) => new Set(rows.map((r) => r.personId)).size;
const mean = (rows) => Math.round(sum(rows, "cost") / (heads(rows) || 1));
const unshared = "Not shared to a project";
// Round cumulative shares so every component reconciles to the last paise.
export function shares(line) {
  let start = 0;
  return (
    line.allocation.length
      ? line.allocation
      : [{ projectId: unshared, site: "", shareMilli: 1000 }]
  ).map((a) => {
    const end = start + a.shareMilli;
    const part = (n) =>
      Number(
        (BigInt(n) * BigInt(end) + 500n) / 1000n -
          (BigInt(n) * BigInt(start) + 500n) / 1000n,
      );
    const gross = part(line.gross),
      pf = part(line.employerPf),
      esi = part(line.employerEsi);
    const wage = line.kind === "WAGE_RUN";
    const other = part(line.employerOther);
    start = end;
    const staff = wage ? 0 : gross + pf + esi + other,
      wages = wage ? gross : 0;
    return {
      ...a,
      personId: line.personId,
      name: line.name,
      code: line.code,
      designation: line.designation,
      department: line.department,
      month: line.period,
      wage,
      gross,
      pf,
      esi,
      staff,
      wages,
      cost: staff + wages,
    };
  });
}
export const person = (r) =>
  r.name.endsWith(" · " + r.code) ? r.name : r.name + " · " + r.code;
const total = column("total", "Total");
const payroll = [
  column("staff", "Staff cost"),
  column("wages", "Worker wages"),
];
const employer = [column("pf", "Employer PF"), column("esi", "Employer ESI")];
function summary(rows) {
  const staff = rows.filter((r) => !r.wage);
  return {
    staff: sum(rows, "staff"),
    wages: sum(rows, "wages"),
    total: sum(rows, "cost"),
    pf: sum(rows, "pf"),
    esi: sum(rows, "esi"),
    heads: heads(staff),
    average: mean(staff),
  };
}
export function costReport(key, rows, months, projects) {
  const staff = rows.filter((r) => !r.wage);
  const monthly = (items) =>
    Object.fromEntries(
      months.map((m) => [
        m,
        sum(
          items.filter((r) => r.month === m),
          "cost",
        ),
      ]),
    );
  const dates = months.map((m) => column(m, m));
  if (key === "cost-by-month")
    return table(
      [text("name", "Staff"), ...dates, total],
      groups(staff, (r) => r.personId).map(({ items }) => ({
        name: person(items[0]),
        ...monthly(items),
        total: sum(items, "cost"),
      })),
    );
  if (key === "yearly-cost") {
    const yearly = (items) => {
      const paid = new Set(items.map((r) => r.month)).size,
        cost = sum(items, "cost");
      return {
        gross: sum(items, "gross"),
        pf: sum(items, "pf"),
        esi: sum(items, "esi"),
        total: cost,
        months: paid,
        average: Math.round(cost / (paid || 1)),
      };
    };
    return table(
      [
        text("name", "Staff"),
        column("gross", "Gross"),
        ...employer,
        total,
        count("months", "Months paid"),
        column("average", "Average / month"),
      ],
      groups(staff, (r) => r.personId).map(({ items }) => ({
        name: person(items[0]),
        ...yearly(items),
      })),
      yearly(staff),
    );
  }
  if (key === "cost-by-project") {
    return table(
      [text("name", "Project · Site"), text("type", "Cost"), ...dates, total],
      groups(rows, (r) =>
        [r.projectId, r.site].filter(Boolean).join(" · "),
      ).flatMap(({ items, label }) =>
        payroll.map(({ label: type, key }) => {
          const slice = items.filter((r) => r.wage === (key === "wages"));
          return {
            name: label,
            type,
            ...monthly(slice),
            total: sum(slice, "cost"),
          };
        }),
      ),
    );
  }
  if (key === "trend") {
    let prior = null;
    const trend = months.map((month) => {
      const data = summary(rows.filter((r) => r.month === month));
      const change = prior === null ? null : data.total - prior;
      const percent = prior
        ? Number(((change * 100) / prior).toFixed(2))
        : null;
      prior = data.total;
      return { month, ...data, change, percent };
    });
    return table(
      [
        text("month", "Month"),
        ...payroll,
        ...employer,
        total,
        column("change", "Change"),
        count("percent", "Change %"),
      ],
      trend,
      { change: null, percent: null },
    );
  }
  const field = key === "cost-by-designation" ? "designation" : "department";
  const ids = projects.map((p) => p.code);
  if (staff.some((r) => r.projectId === unshared)) ids.push(unshared);
  const stats = (items) => ({ heads: heads(items), average: mean(items) });
  return table(
    [
      text("name", field === "designation" ? "Designation" : "Department"),
      count("heads", "Staff"),
      ...ids.map((id) => column("project:" + id, id)),
      total,
      column("average", "Per head"),
    ],
    groups(staff, (r) => r[field] || "Without " + field)
      .map(({ label, items }) => ({
        name: label,
        ...stats(items),
        ...Object.fromEntries(
          ids.map((id) => [
            "project:" + id,
            sum(
              items.filter((r) => r.projectId === id),
              "cost",
            ),
          ]),
        ),
        total: sum(items, "cost"),
      }))
      .sort((a, b) => b.total - a.total),
    stats(staff),
  );
}
export function dashboard(rows, months, fyStart) {
  const last = months.at(-1);
  function tiles(items) {
    return {
      ...summary(items.filter((r) => r.month === last)),
      year: sum(
        items.filter((r) => r.month >= fyStart),
        "staff",
      ),
      range: sum(
        items.filter((r) => r.month >= months[0]),
        "staff",
      ),
    };
  }
  return {
    tiles: tiles(rows),
    split: groups(rows, (r) => r.projectId).map(({ label, items }) => ({
      name: label,
      ...tiles(items),
    })),
    trend: costReport("trend", rows, months, []).rows,
  };
}
