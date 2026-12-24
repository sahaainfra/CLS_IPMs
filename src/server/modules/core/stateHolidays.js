import { randomUUID } from "node:crypto";
import { todayIST } from "../../../shared/today.js";
import { writeAudit } from "../../platform/audit/index.js";
import { can } from "../../platform/authz/index.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { atomic, instant, store } from "../updates/store.js";
import {
  officeSetting,
  officeState,
  openYear,
  pinStates,
  placeFields,
} from "./calendar.js";
import { projectCodes } from "./companyHolidays.js";
import {
  autoUpdate,
  connected,
  pageAddress,
  plain,
  source,
} from "./holidaySources.js";

// The lists of the governments, their sources, and the state of each project.
export const listView = "core.settings.view",
  listEdit = "core.holidays.edit";
const table = "core_state_holidays",
  kinds = ["NATIONAL", "GENERAL", "OPTIONAL", "CENTRAL"];
const text = (value, max = 200) => {
  check(value == null || typeof value === "string", 422, "Invalid text");
  const clean = (value ?? "").trim();
  check(clean.length <= max, 422, "Text too long");
  return clean || null;
};
const stateOk = (s, code) => {
  check(
    code === "" || s.one("SELECT 1 FROM core_states WHERE code=?", code),
    422,
    "Choose a state",
  );
  return code;
};
const yearOk = (year) => {
  check(
    Number.isInteger(year) && year > 1999 && year < 2200,
    422,
    "Invalid year",
  );
  return year;
};
export function stateLists(deps, a, query = {}) {
  const s = store(deps, a),
    today = todayIST((deps.clock ?? Date.now)()),
    office = officeState(deps.db, s.c);
  const state = stateOk(s, query.state ?? "MP"),
    year = yearOk(
      query.year ? Number(query.year) : openYear(deps.db, s.c, today),
    );
  const rows = s.all(
    `SELECT id,version,holiday_on AS date,name_en AS en,name_te AS te,name_hi AS hi,kind,moon,note,source_title AS source,source_ref AS ref,origin,edited,proposed_on AS proposed,proposed_source AS proposedBy,
 verified_at AS verifiedAt,(SELECT name FROM iam_users u WHERE u.id=verified_by) AS verifiedBy
 FROM core_state_holidays WHERE company_id=? AND state_code=? AND holiday_year=? AND deleted_at IS NULL ORDER BY holiday_on,kind,name_en`,
    s.c,
    state,
    year,
  );
  const links = connected(deps, s);
  const places = [
    ...s.all(
      "SELECT code AS id,code AS project,name,place,version,pin_code AS pin,state_code AS state,state_source AS source,'PROJECT' AS kind FROM proj_projects WHERE company_id=? AND deleted_at IS NULL ORDER BY code",
      s.c,
    ),
    ...s.all(
      "SELECT id,project_id AS project,name,version,pin_code AS pin,state_code AS state,state_source AS source,'SITE' AS kind FROM proj_sites WHERE company_id=? AND deleted_at IS NULL ORDER BY project_id,code",
      s.c,
    ),
  ];
  return {
    today,
    state,
    year,
    canEdit: canEdit(s, a),
    states: s
      .all(
        "SELECT code,name FROM core_states WHERE deleted_at IS NULL ORDER BY position",
      )
      .map((x) => ({ ...x, projects: links.get(x.code) ?? [] })),
    rows,
    office,
    autoUpdate: s.option(autoUpdate),
    serviceKey: !!deps.config.holidayApiKey,
    sources: state
      ? ["SERVICE", "OFFICIAL_PAGE"].map((kind) => {
          const row = source(s, state, kind);
          return {
            kind,
            enabled: !!row?.enabled,
            address: row?.address ?? "",
            checkedAt: row?.checked_at ?? null,
            result: row?.result ?? null,
          };
        })
      : [],
    pins: s.one(
      "SELECT count(DISTINCT pin_code) AS n FROM core_pincodes WHERE deleted_at IS NULL",
    ).n,
    places,
    toSet: places.filter((p) => p.kind === "PROJECT" && (!p.state || !p.pin)),
  };
}
// The lists serve the whole company.
export const canEdit = (s, a) => {
  const codes = projectCodes(s);
  return (
    codes.length > 0 &&
    codes.every((projectId) => can(a, listEdit, { projectId }))
  );
};
function fields(b) {
  check(date(b.date), 422, "Invalid date");
  check(kinds.includes(b.kind), 422, "Choose a kind");
  const name = text(b.en);
  check(name, 422, "Enter a name");
  return {
    holiday_on: b.date,
    holiday_year: Number(b.date.slice(0, 4)),
    name_en: name,
    name_te: text(b.te),
    name_hi: text(b.hi),
    kind: b.kind,
    moon: Number(b.moon === true),
    source_title: text(b.source, 500) ?? "Added by hand",
  };
}
const own = (s, b) => {
  const row = valid(b.id) && s.find(table, b.id);
  check(row, 404, "Holiday not found");
  check(row.version === b.version, 409, "Record changed");
  return row;
};
function clash(s, state, f, id = "") {
  const row = s.one(
    "SELECT * FROM core_state_holidays WHERE company_id=? AND state_code=? AND holiday_year=? AND holiday_on=? AND name_en=? AND id<>?",
    s.c,
    state,
    f.holiday_year,
    f.holiday_on,
    f.name_en,
    id,
  );
  check(!row || row.deleted_at, 409, "This holiday is already in the list");
  return row;
}
export function saveHoliday(deps, a, b) {
  const s = store(deps, a);
  return atomic(deps.db, () => {
    if (b.action === "remove")
      return {
        id: s.save(table, { deleted_at: instant(deps), edited: 1 }, own(s, b)),
      };
    if (b.action === "verify")
      return {
        id: s.save(
          table,
          b.verified === false
            ? { verified_by: null, verified_at: null }
            : { verified_by: s.me, verified_at: instant(deps) },
          own(s, b),
        ),
      };
    if (b.action === "accept") {
      const row = own(s, b);
      check(row.proposed_on, 409, "No other date");
      const f = { ...row, holiday_on: row.proposed_on };
      clash(s, row.state_code, f, row.id);
      return {
        id: s.save(
          table,
          {
            holiday_on: b.use === false ? row.holiday_on : row.proposed_on,
            proposed_on: null,
            proposed_source: null,
            edited: 1,
          },
          row,
        ),
      };
    }
    const f = fields(b);
    if (b.id) {
      const row = own(s, b),
        hidden = clash(s, row.state_code, f, row.id);
      check(!hidden, 409, "This holiday is already in the list");
      return {
        id: s.save(
          table,
          {
            ...f,
            edited: 1,
            ...(f.holiday_on === row.holiday_on
              ? {}
              : { verified_by: null, verified_at: null }),
          },
          row,
        ),
      };
    }
    const state = stateOk(s, b.state);
    const old = clash(s, state, f);
    return {
      id: s.save(
        table,
        {
          ...f,
          state_code: state,
          origin: "MANUAL",
          edited: 1,
          deleted_at: null,
        },
        old,
      ),
    };
  });
}
/** Excel rows: date, name in English, Telugu, Hindi, kind, moon, source. */
export function importRows(deps, a, b) {
  const s = store(deps, a),
    state = stateOk(s, b.state),
    year = yearOk(b.year);
  check(
    Array.isArray(b.rows) && b.rows.length > 0 && b.rows.length <= 500,
    422,
    "Add rows to the file",
  );
  const there = s.all(
    "SELECT * FROM core_state_holidays WHERE company_id=? AND state_code=? AND holiday_year=? AND deleted_at IS NULL",
    s.c,
    state,
    year,
  );
  const seen = new Set();
  const rows = b.rows.map((input, i) => {
    const line = { line: i + 1, date: input?.date, en: input?.en };
    try {
      const f = fields(input);
      check(f.holiday_year === year, 422, "The date is in another year");
      const key = f.holiday_on + "|" + plain(f.name_en);
      if (seen.has(key)) return { ...line, result: "repeated" };
      seen.add(key);
      const same = there.filter((r) => plain(r.name_en) === plain(f.name_en));
      const old = same.find((r) => r.holiday_on === f.holiday_on) ?? same[0];
      if (!old) return { ...line, result: "new", f };
      const changed = [
        "holiday_on",
        "name_te",
        "name_hi",
        "kind",
        "moon",
      ].filter(
        (k) => f[k] !== old[k] && !(f[k] === null && k !== "holiday_on"),
      );
      return changed.length
        ? { ...line, result: "changed", from: old.holiday_on, f, old }
        : { ...line, result: "repeated" };
    } catch (error) {
      return { ...line, result: "wrong", message: error.message };
    }
  });
  const count = (k) => rows.filter((r) => r.result === k).length;
  const counts = {
    new: count("new"),
    changed: count("changed"),
    repeated: count("repeated"),
    wrong: count("wrong"),
  };
  if (b.apply === true) {
    check(!counts.wrong, 422, "Correct the wrong rows first");
    atomic(deps.db, () => {
      for (const r of rows) {
        if (!r.f) continue;
        const hidden = r.old ? null : clash(s, state, r.f);
        const kept = Object.fromEntries(
          Object.entries(r.f).filter(([, v]) => v !== null),
        );
        s.save(
          table,
          {
            ...kept,
            state_code: state,
            origin: "EXCEL",
            edited: 1,
            proposed_on: null,
            deleted_at: null,
            ...(r.from && r.from !== r.f.holiday_on
              ? { verified_by: null, verified_at: null }
              : {}),
          },
          r.old ?? hidden,
        );
      }
    });
  }
  return {
    counts,
    rows: rows.map(({ f: _f, old: _old, ...r }) => r),
    applied: b.apply === true,
  };
}
export function saveSource(deps, a, b) {
  const s = store(deps, a),
    state = stateOk(s, b.state);
  check(
    state &&
      ["SERVICE", "OFFICIAL_PAGE"].includes(b.kind) &&
      typeof b.enabled === "boolean",
    422,
    "Invalid source",
  );
  const address = b.kind === "OFFICIAL_PAGE" ? text(b.address, 500) : null;
  if (address) pageAddress(address);
  check(
    b.kind === "SERVICE" || address || !b.enabled,
    422,
    "Enter the address of the page",
  );
  return atomic(deps.db, () => {
    const old = source(s, state, b.kind);
    return {
      id: s.save(
        "core_holiday_sources",
        {
          state_code: state,
          kind: b.kind,
          enabled: Number(b.enabled),
          address,
          ...(old && old.address !== address
            ? { seen: null, checked_at: null, result: null }
            : {}),
        },
        old,
      ),
    };
  });
}
export function saveSettings(deps, a, b) {
  const s = store(deps, a);
  return atomic(deps.db, () => {
    if (b.office !== undefined) {
      check(stateOk(s, b.office), 422, "Choose a state");
      for (const code of projectCodes(s))
        s.save(
          "core_parameters",
          {
            project_id: code,
            code: officeSetting,
            setting_value: b.office,
            state: "Live",
            deleted_at: null,
          },
          s.one(
            "SELECT * FROM core_parameters WHERE company_id=? AND project_id=? AND code=?",
            s.c,
            code,
            officeSetting,
          ),
        );
    }
    if (b.autoUpdate !== undefined) {
      check(typeof b.autoUpdate === "boolean", 422, "Choose on or off");
      s.save(
        "ui_options",
        { code: autoUpdate, enabled: Number(b.autoUpdate) },
        s.one(
          "SELECT * FROM ui_options WHERE company_id=? AND code=?",
          s.c,
          autoUpdate,
        ),
      );
    }
    return {
      office: officeState(deps.db, s.c),
      autoUpdate: s.option(autoUpdate),
    };
  });
}

// The directory writes a few states in an older or shorter way.
const older = {
  orissa: "OD",
  pondicherry: "PY",
  uttaranchal: "UK",
  chattisgarh: "CG",
  "andaman nicobar islands": "AN",
  "andaman and nicobar": "AN",
  "dadra and nagar haveli": "DH",
  "dadra nagar haveli": "DH",
  "daman and diu": "DH",
  "daman diu": "DH",
  "the dadra and nagar haveli and daman and diu": "DH",
  "jammu kashmir": "JK",
  "nct of delhi": "DL",
  "new delhi": "DL",
};
/** One part of the pincode directory: rows of [pin, district, state]. */
export function savePins(deps, a, b) {
  const s = store(deps, a),
    { db } = deps;
  check(
    Array.isArray(b.rows) && b.rows.length > 0 && b.rows.length <= 20000,
    422,
    "The file has no PIN codes",
  );
  const names = new Map(
    s
      .all("SELECT code,name FROM core_states")
      .map((x) => [plain(x.name), x.code]),
  );
  for (const [name, code] of Object.entries(older)) names.set(name, code);
  const unknown = new Set(),
    pins = new Map();
  for (const row of b.rows) {
    check(
      Array.isArray(row) && row.length === 3,
      422,
      "The file needs PIN, district and state",
    );
    const [pin, district, state] = row.map((v) => String(v ?? "").trim());
    if (
      !/^[1-9]\d{5}$/.test(pin) ||
      !district ||
      !state ||
      /^(na|null|-)$/i.test(state)
    )
      continue;
    const code = names.get(plain(state));
    if (!code) {
      unknown.add(state.slice(0, 60));
      continue;
    }
    if (!pins.has(pin)) pins.set(pin, new Map());
    pins
      .get(pin)
      .set(code + "|" + district.toUpperCase().slice(0, 100), [
        district.slice(0, 100),
        code,
      ]);
  }
  check(pins.size, 422, "No PIN code with a district and a state was found");
  return atomic(db, () => {
    const at = instant(deps);
    // A PIN of the file replaces what was known about it. Others stay.
    const clear = db.prepare(
      "UPDATE core_pincodes SET deleted_at=?,updated_at=?,updated_by=?,version=version+1 WHERE pin_code=? AND deleted_at IS NULL",
    );
    const add = db.prepare(
      `INSERT INTO core_pincodes(id,pin_code,district,state_code,created_at,created_by,updated_at,updated_by) VALUES(?,?,?,?,?,?,?,?)
 ON CONFLICT(pin_code,state_code,district) DO UPDATE SET deleted_at=NULL,updated_at=excluded.updated_at,updated_by=excluded.updated_by`,
    );
    for (const [pin, places] of pins) {
      clear.run(at, at, s.me, pin);
      for (const [district, code] of places.values())
        add.run(randomUUID(), pin, district, code, at, s.me, at, s.me);
    }
    // Projects and sites that have a PIN but no state follow now.
    let filled = 0;
    for (const name of ["proj_projects", "proj_sites"])
      for (const row of s.all(
        "SELECT * FROM " +
          name +
          " WHERE company_id=? AND pin_code IS NOT NULL AND state_code IS NULL AND deleted_at IS NULL",
        s.c,
      )) {
        const found = pinStates(db, row.pin_code);
        if (found.length !== 1) continue;
        s.save(name, { state_code: found[0].code, state_source: "PIN" }, row);
        filled++;
      }
    writeAudit(
      db,
      s.c,
      "core_pincodes",
      "upload:" + at,
      null,
      { pins: pins.size, filled },
      s.me,
    );
    return { pins: pins.size, filled, unknown: [...unknown].slice(0, 20) };
  });
}
// The PIN and the state of one project or site, from the list "State to be set".
export function savePlace(deps, a, b) {
  const s = store(deps, a),
    name = { PROJECT: "proj_projects", SITE: "proj_sites" }[b.kind];
  check(name, 422, "Choose a project or a site");
  const row = s.one(
    "SELECT * FROM " +
      name +
      " WHERE company_id=? AND deleted_at IS NULL AND " +
      (b.kind === "PROJECT" ? "code" : "id") +
      "=?",
    s.c,
    String(b.id ?? ""),
  );
  check(row, 404, "Project not found");
  check(row.version === b.version, 409, "Record changed");
  return atomic(deps.db, () => {
    const f = placeFields(deps.db, b, row);
    s.save(name, f, row);
    return { state: f.state_code, source: f.state_source };
  });
}
