// A permit that is active on these days: since ERP-118 high-risk work, its measurement and the
// log of a crane ask for one.
export function activePermit(db, projectId, code, { title, location, machines = [] }, from, to = from) {
  const at = from + "T00:00:00.000Z",
    row = {
      id: crypto.randomUUID(),
      company_id: "CLS",
      project_id: projectId,
      created_at: at,
      created_by: "CLS:kiran.j",
      updated_at: at,
      updated_by: "CLS:kiran.j",
      reference: "PTW-T-" + crypto.randomUUID().slice(0, 8),
      type_id: db.prepare("SELECT id FROM hse_permit_types WHERE code=?").get(code).id,
      type_code: code,
      high_risk: 1,
      title,
      location,
      location_key: location.toLowerCase(),
      machine_ids_json: JSON.stringify(machines),
      valid_from: at,
      valid_to: to + "T18:00:00.000Z",
      state: "APPROVED",
      issued_at: at,
      authorised_at: at,
    };
  db.prepare(`INSERT INTO hse_permits(${Object.keys(row)}) VALUES(${Object.keys(row).map(() => "?")})`).run(...Object.values(row));
}
// The lifting permit of a crane.
export const liftPermit = (db, projectId, machineId, from, to = from) =>
  activePermit(db, projectId, "LFT", { title: "Lifts of the day", location: "Whole site", machines: [machineId] }, from, to);
