import {
  attendanceRoutes,
  readAttendance,
  writeAttendance,
} from "./attendance.js";
import { readRecruitment, writeRecruitment, recruit } from "./recruitment.js";
import { check } from "../eng/validators.js";
import { readStaff, writeStaff, view, manage } from "./staff.js";
export const hrRoutes = [
  ...attendanceRoutes,
  ["get", "/overview", "overview", view],
  ["get", "/workforce", "workforce", view],
  ["get", "/employees", "employees", view],
  ["get", "/employees/options", "options", manage],
  ["get", "/employees/:id", "employee", view],
  ["post", "/employees", "createEmployee", manage],
  ["put", "/employees/:id", "editEmployee", manage],
  ["get", "/requisitions", "requisitions", view],
  ["get", "/requisitions/:id", "requisition", view],
  ["post", "/requisitions", "createRequisition", manage],
  ["put", "/requisitions/:id", "editRequisition", manage],
  ["post", "/requisitions/:id/submit", "submit", manage],
  ["get", "/candidates", "candidates", view],
  ["get", "/candidates/:id", "candidate", view],
  ["post", "/candidates", "createCandidate", recruit],
  ["put", "/candidates/:id", "editCandidate", recruit],
  ["get", "/offers", "offers", view],
  ["get", "/offers/:id", "offer", view],
  ["post", "/offers", "createOffer", recruit],
  ["put", "/offers/:id", "editOffer", recruit],
  ["post", "/offers/:id/submit", "submitOffer", recruit],
].map(([method, path, ...rest]) => [method, "/hr" + path, ...rest]);
export function mountHrRoutes(api, deps) {
  for (const [method, path, action] of hrRoutes)
    api[method](path, (req, res) => {
      const hiring =
        path.startsWith("/hr/candidates") || path.startsWith("/hr/offers");
      const attendance =
        path.startsWith("/hr/attendance/") || path.startsWith("/hr/onboarding");
      const read = attendance
          ? readAttendance
          : hiring
            ? readRecruitment
            : readStaff,
        write = attendance
          ? writeAttendance
          : hiring
            ? writeRecruitment
            : writeStaff;
      res.set("Cache-Control", "private, no-store");
      if (method === "get")
        return res.json(
          read(deps, req.actor, action, req.query, req.params.id),
        );
      check(req.get("sec-fetch-site") !== "cross-site", 403, "Forbidden");
      check(req.is("application/json"), 415, "JSON required");
      res.json({
        data: write(
          deps,
          req.actor,
          action,
          req.body,
          req.get("Idempotency-Key"),
          req.params.id,
        ),
      });
    });
}
