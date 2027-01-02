// A lifting permit that is active on these days: since ERP-118 the log of a crane asks for one.
export function liftPermit(db, projectId, machineId, from, to = from) {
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
      type_id: db.prepare("SELECT id FROM hse_permit_types WHERE code='LFT'").get().id,
      type_code: "LFT",
      high_risk: 1,
      title: "Lifts of the day",
      location: "Whole site",
      location_key: "whole site",
      machine_ids_json: JSON.stringify([machineId]),
      valid_from: at,
      valid_to: to + "T18:00:00.000Z",
      state: "APPROVED",
      issued_at: at,
      authorised_at: at,
    };
  db.prepare(`INSERT INTO hse_permits(${Object.keys(row)}) VALUES(${Object.keys(row).map(() => "?")})`).run(...Object.values(row));
}
