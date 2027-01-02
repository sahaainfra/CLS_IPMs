// What Stores and Plant & Machinery read of each other. Only reads, so both
// sides may use it.
// The last meter reading of a machine up to a day, from the shifts, the service
// records and the diesel slips.
export const lastReading = (s, machineId, day) =>
  s.one(
    `SELECT max(n) AS n FROM (
     SELECT max(closing_milli) AS n FROM plant_entries WHERE company_id=? AND machine_id=? AND kind='logs' AND day<=? AND deleted_at IS NULL
     UNION ALL SELECT max(meter_milli) FROM plant_records WHERE company_id=? AND machine_id=? AND kind='shift' AND due_on<=? AND deleted_at IS NULL
     UNION ALL SELECT max(meter_milli) FROM inv_issue_slips WHERE company_id=? AND machine_id=? AND day<=? AND state='POSTED' AND deleted_at IS NULL)`,
    ...Array(3).fill([s.c, machineId, day]).flat(),
  ).n;
// The diesel line that a machine's fuel entry names by slip number and line.
export function fuelLine(s, projectId, { slip, line }) {
  const row = s.one(
    `SELECT l.id,l.quantity_milli AS milli,d.machine_id AS machineId,d.posted_at AS at,u.name AS by FROM inv_issue_slips d
     JOIN inv_issues l ON l.slip_id=d.id JOIN iam_users u ON u.id=d.created_by
     WHERE d.company_id=? AND d.project_id=? AND d.reference=? AND l.position=? AND d.kind='MACHINE' AND d.state='POSTED' AND d.deleted_at IS NULL AND l.deleted_at IS NULL`,
    s.c,
    projectId,
    slip,
    line - 1,
  );
  return row ?? null;
}
// The diesel that the store gave to a machine in some days, slip by slip and work
// by work, less what came back.
export const issuedFuel = (s, machineId, from, to) =>
  s
    .all(
      `SELECT l.wbs_code AS wbs,l.cost_code AS costCode,l.quantity_milli AS given,l.returned_milli AS back,l.value_paise AS value FROM inv_issue_slips d
       JOIN inv_issues l ON l.slip_id=d.id WHERE d.company_id=? AND d.machine_id=? AND d.kind='MACHINE' AND d.state='POSTED' AND d.day BETWEEN ? AND ?
       AND d.deleted_at IS NULL AND l.deleted_at IS NULL ORDER BY d.day,d.reference,l.position`,
      s.c,
      machineId,
      from,
      to,
    )
    .map(({ given, back, value, ...r }) => ({
      ...r,
      milli: given - (back ?? 0),
      paise: value - Math.round(((value ?? 0) * (back ?? 0)) / given),
    }));
