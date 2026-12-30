// The loads of pile cap P7 that the site received on the morning of 18 Dec 2026, each
// with its slump. The four of the plant that are still on their way stay as they are.
const slumps = [100, 105, 95, 110, 100, 120, 105, 100, 95, 115, 110, 100, 105, 120, 100, 95, 110, 105];
export function seedPourLoads(s, pourId, photo) {
  const pour = pourId && s.find("rmc_pours", pourId);
  if (!pour || s.one("SELECT 1 FROM rmc_tickets WHERE company_id=? AND pour_id=? AND state='RECEIVED'", s.c, pourId)) return [];
  // The pile caps are asked for with a slump of 100 mm.
  s.save("rmc_pours", { slump_milli: 100000 }, pour);
  const open = s.all("SELECT * FROM rmc_tickets WHERE company_id=? AND pour_id=? AND deleted_at IS NULL ORDER BY source_code", s.c, pourId),
    pictures = [photo("ticket"), photo("pour")];
  return slumps.map((slump, n) => {
    const at = (minutes) => new Date(Date.parse("2026-12-18T00:00:00Z") + (n * 15 + minutes) * 60000).toISOString(),
      truck = open[n % open.length],
      code = "P7-" + String(n + 1).padStart(2, "0");
    return s.save("rmc_tickets", {
      project_id: pour.project_id, source_code: code, number: code, day: "2026-12-18", owner_id: truck.owner_id,
      mixer: truck.mixer, truck_no: truck.truck_no, driver: truck.driver, equipment_id: truck.equipment_id,
      plant_id: pour.plant_id, pour_id: pourId, grade: pour.grade, quantity_milli: 5500, accepted_milli: 5500, rejected_milli: 0, returned_milli: 0, wasted_milli: 0,
      state: "RECEIVED", departed_at: at(5), arrived_at: at(25), unload_start: at(27), unload_end: at(35), received_at: at(36), at_site_minutes: 11,
      slump_milli: slump * 1000, temperature_milli: 27000, cubes: 0, site_file_id: pictures[0], pour_file_id: pictures[1],
    });
  });
}
