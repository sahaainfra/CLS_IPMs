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
