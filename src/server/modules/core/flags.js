import { writeAudit } from "../../platform/audit/index.js";
export const flags = [
  "ff.core.words1",
  "ff.core.words2",
  "ff.plan.p1302",
  "ff.plan.p1303",
  "ff.plan.p1304",
  "ff.plan.p1305",
  "ff.plan.p1301",
  "ff.core.print_documents",
  "ff.core.signatures",
  "ff.proc.p1501",
  "ff.proc.p1502",
  "ff.proc.p1503",
  "ff.proc.p1504",
  "ff.proc.p1505",
  "ff.proc.p1513",
  "ff.inv.p1601",
  "ff.inv.p1602",
  "ff.inv.p1603",
  "ff.inv.p1604",
  "ff.inv.p1605",
  "ff.inv.p1606",
  "ff.inv.p1607",
  "ff.inv.p1608",
  "ff.inv.p1609",
  "ff.inv.p1610",
  "ff.bd.p0801",
  "ff.bd.p0802",
  "ff.bd.p0803",
  "ff.bd.p0850",
  "ff.bill.p2210",
  "ff.bill.p2211",
  "ff.bill.p2212",
  "ff.bill.p2213",
  "ff.bill.p2214",
  "ff.bill.p2215",
  "ff.bill.p2216",
  "ff.bill.p2217",
  "ff.bill.p2218",
  "ff.bill.p2219",
  "ff.bill.p2220",
  "ff.bill.p2221",
  "ff.bill.p2222",
  "ff.bill.p2223",
  "ff.bill.p2224",
  "ff.bill.p2225",
  "ff.bill.p2226",
  "ff.bill.p2227",
  "ff.bill.p2228",
  "ff.bill.p2229",
  "ff.bill.p2230",
  "ff.bill.p2231",
  "ff.bill.p2232",
  "ff.bill.p2233",
  "ff.bill.p2234",
  "ff.bill.p2235",
  "ff.bill.p2236",
  "ff.mdm.p0650",
  "ff.mdm.p0651",
  "ff.mdm.p0652",
  "ff.bd.p0852",
  "ff.shut.p0519",
  "ff.ctr.p1701",
  "ff.ctr.p1702",
  "ff.ctr.p1703",
  "ff.ctr.p1704",
  "ff.ctr.p1705",
  "ff.ctr.p1706",
  "ff.ctr.p1707",
  "ff.ctr.p1708",
  "ff.ctr.p1709",
  "ff.ctr.p1710",
  "ff.ctr.p1711",
  "ff.ctr.p1712",
  "ff.ctr.p1713",
  "ff.ctr.p1714",
  "ff.ctr.p1715",
  "ff.ctr.p1716",
  "ff.ctr.p1717",
  "ff.ctr.p1718",
  "ff.ctr.p2101", "ff.ctr.p2102",
  "ff.engg.p1101",
  "ff.engg.p1102",
  "ff.engg.p1103",
  "ff.engg.p1104",
  "ff.engg.p1105",
  "ff.engg.p1801",
  "ff.engg.p1802",
  "ff.engg.p1803",
  "ff.engg.p1804",
  "ff.engg.p1805",
  "ff.engg.p1806",
  "ff.engg.p1807",
  "ff.engg.p1808",
  "ff.engg.p1809",
  "ff.site.p1901",
  "ff.site.p1902",
  "ff.site.p1903",
  "ff.site.p1904",
  "ff.site.p1905",
  "ff.site.p1906",
  "ff.site.p1907",
  "ff.site.p1908",
  "ff.site.p1909",
  "ff.site.p1910",
  "ff.site.p1911",
  "ff.site.p0524",
  "ff.bim.p3101",
  "ff.qa.p2001",
  "ff.qa.p2002",
  "ff.qa.p2003",
  "ff.qa.p2004",
  "ff.qa.p2005",
  "ff.qa.p2006",
  "ff.qa.p2007",
  "ff.qa.p2008",
  "ff.qa.p2009",
  "ff.qa.p2010",
  "ff.qa.p2011",
  "ff.qa.p2012",
  "ff.qa.p2013",
  "ff.qa.p2014",
  "ff.hse.p2101",
  "ff.hse.p2102",
  "ff.hse.p2103",
  "ff.hse.p2104",
  "ff.hse.p2105",
  "ff.hse.p2106",
  "ff.hse.p2107",
  "ff.hse.p2108",
  "ff.hse.p2109",
  "ff.hse.p2110",
  "ff.hse.p2111",
  "ff.hse.p2112",
  "ff.hse.p2113",
  "ff.hse.p2114",
  "ff.hse.p2115",
  "ff.ops.super",
  "ff.ops.project_backup",
  "ff.core.p0104",
  "ff.hr.p0702",
  "ff.ui.p0313",
  "ff.core.setup",
  "ff.core.theme",
  "ff.core.calendar",
  "ff.core.p0103",
  "ff.iam.p0203",
  "ff.ui.p0307",
  "ff.ui.p0311",
  "ff.ui.p0312",
  "ff.hr.p0701",
  "ff.pay.p2402",
  "ff.rmc.register",
  "ff.hse.p1905",
  "ff.est.register",
  "ff.est.p0901",
  "ff.bud.p1201",
  "ff.bud.p1204",
  "ff.bud.p1203",
  "ff.bud.p1202",
  "ff.proj.p1004",
  "ff.proj.boq",
  "ff.proj.coordination",
  "ff.proj.field", "ff.proj.p1001",
  "ff.est.p0902",
  "ff.est.p0903",
  "ff.rmc.p2002",
  "ff.rmc.p2003",
  "ff.rmc.p2004",
  "ff.rmc.p2005",
  "ff.plant.register",
  "ff.plant.p1701",
  "ff.plant.p1702",
  "ff.plant.p1703",
  "ff.plant.p1704",
  "ff.plant.p1705",
  "ff.plant.p1706",
  "ff.plant.p1707",
  "ff.plant.p1709",
  "ff.plant.p1710",
  "ff.mdm.register",
  "ff.mdm.p0603",
  "ff.mdm.p0606",
  "ff.mdm.p0602",
  "ff.mdm.p0605",
  "ff.fin.p2304",
  "ff.fin.p2307",
  "ff.fin.p2302",
  "ff.fin.p2316",
  "ff.fin.p2317",
  "ff.fin.p2318",
  "ff.fin.p2319",
  "ff.fin.p2320",
  "ff.fin.p2321",
  "ff.fin.p2322",
  "ff.fin.p2323",
  "ff.fin.p2324",
  "ff.fin.p2325",
  "ff.fin.p2326",
  "ff.fin.p2327",
  "ff.fin.p2328",
  "ff.fin.p2329",
  "ff.fin.p2330",
  "ff.fin.p2331",
  "ff.fin.p2332",
  "ff.fin.p2333",
  "ff.fin.p2334",
  "ff.fin.p2335",
  "ff.fin.p2336",
  "ff.fin.p2337",
  "ff.fin.p2338",
  "ff.fin.p2339",
  "ff.fin.p2340",
  "ff.fin.p2341",
  "ff.fin.p2342",
  "ff.fin.p2343",
  "ff.fin.p2344",
  "ff.fin.p2345",
  "ff.fin.p2346",
  "ff.fin.p2347",
  "ff.fin.p2348",
  "ff.fin.p2349",
  "ff.fin.p2350",
  "ff.fin.p2351",
  "ff.fin.p2352",
  "ff.fin.p2353",
  "ff.fin.p2354",
  "ff.fin.p2355",
  "ff.fin.p2356",
  "ff.fin.p2357",
  "ff.fin.p2358",
  "ff.fin.p2359",
  "ff.pay.p0801",
  "ff.pay.pack59",
  "ff.mdm.p16608",
  "ff.workflow.protocol",
  "ff.core.revisions",
  "ff.core.files",
  "ff.core.numbering",
  "ff.ui.home",
];
// Opt-in pilots are recognised but never enabled by the demo seed.
export const pilotFlags = ["ff.bud.pack69"];
function readFlag(db, key, environment, companyId = null) {
  if (
    !["development", "test"].includes(environment) ||
    (!flags.includes(key) && key !== "hr.designation.required" && !pilotFlags.includes(key))
  )
    return false;
  return (
    db
      .prepare(
        `SELECT enabled FROM core_feature_flags
 WHERE flag=? AND deleted_at IS NULL AND
 ((scope='company' AND company_id=?) OR (scope='environment' AND target=?) OR scope='default')
 ORDER BY CASE scope WHEN 'company' THEN 1 WHEN 'environment' THEN 2 ELSE 3 END LIMIT 1`,
      )
      .get(key, companyId, environment)?.enabled === 1
  );
}
// A list asks for the same flags on every row. They are read once for the time
// of one synchronous call that writes nothing.
let held = null;
export function holdFlags(run) {
  if (held) return run();
  held = new Map();
  try {
    return run();
  } finally {
    held = null;
  }
}
export function isEnabled(db, key, environment, companyId) {
  if (!held) return readFlag(db, key, environment, companyId);
  const name = key + "|" + environment + "|" + companyId;
  if (!held.has(name))
    held.set(name, readFlag(db, key, environment, companyId));
  return held.get(name);
}
export function enableDemoFlags(db, companyId, config) {
  if (
    !config.demo ||
    !["development", "test"].includes(config.mode) ||
    companyId !== "CLS"
  )
    throw Error("Demo flags disabled");
  for (const key of [...flags, "hr.designation.required"]) {
    const existing = db
      .prepare(
        "SELECT * FROM core_feature_flags WHERE flag=? AND scope='company' AND target=?",
      )
      .get(key, companyId);
    if (key === "hr.designation.required" && existing) continue;
    if (existing?.enabled === 1 && !existing.deleted_at) continue;
    const id = existing?.id || key + ":company:" + companyId;
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO core_feature_flags(id,company_id,flag,scope,target,enabled,created_at,updated_at,created_by,updated_by)
 VALUES (?,?,?,'company',?,1,?,?,'seed','seed') ON CONFLICT(flag,scope,target)
 DO UPDATE SET enabled=1,deleted_at=NULL,updated_at=excluded.updated_at,updated_by='seed',version=version+1`,
    ).run(id, companyId, key, companyId, now, now);
    writeAudit(db, companyId, "core_feature_flags", id, existing || null, {
      key,
      enabled: true,
    });
  }
}
