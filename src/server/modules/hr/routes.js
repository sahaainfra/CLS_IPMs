import { verifyRight, verifyDocument, readExpiry } from "./documents.js";
import { caseRoutes, readCases, writeCase } from "./cases.js";
import { entryRoutes, readEntries, writeEntry } from "./entries.js";
import {
  developmentRoutes,
  readDevelopment,
  writeDevelopment,
} from "./development.js";
import { labourRoutes, readLabour, writeLabour } from "./labour.js";
import { leaveRoutes, readLeave, writeLeave } from "./leave.js";
import { requestRoutes, readRequests, writeRequest } from "./requests.js";
import { punchRoutes, readPunches, writePunch } from "./punches.js";
import {
  attendanceRoutes,
  readAttendance,
  writeAttendance,
} from "./attendance.js";
import { readRecruitment, writeRecruitment, recruit } from "./recruitment.js";
import { check } from "../eng/validators.js";
import { enter } from "./joining.js";
import { readStaff, writeStaff, view, manage } from "./staff.js";
export const hrRoutes = [
  ["get", "/expiry", "expiry", view],
  ["post", "/employees/:id/documents/:docId/verify", "verify", verifyRight],
  ["get", "/workers", "workers", "hr.worker.view"],
  ["get", "/workers/options", "workerOptions", "hr.worker.view"],
  ["get", "/workers/:id", "worker", "hr.worker.view"],
  ["post", "/workers", "createWorker", manage],
  ["put", "/workers/:id", "editWorker", manage],
  ...entryRoutes,
  ...caseRoutes,
  ...developmentRoutes,
  ...labourRoutes,
  ...attendanceRoutes,
  ...punchRoutes,
  ...leaveRoutes,
  ...requestRoutes,
  ["get", "/overview", "overview", view],
  ["get", "/workforce", "workforce", view],
  ["get", "/employees", "employees", view],
  ["get", "/employees/options", "options", enter],
  ["get", "/employees/counts", "designationCounts", view],
  ["get", "/employees/:id/designation-history", "history", view],
  ["get", "/employees/:id", "employee", view],
  ["post", "/employees", "createEmployee", enter],
  ["put", "/employees/:id", "editEmployee", enter],
  ["post", "/employees/:id/pay", "changePay", enter],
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
      const [read, write] =
        action === "expiry"
          ? [readExpiry, null]
          : action.startsWith("case:")
            ? [readCases, writeCase]
            : entryRoutes.some((r) => r[2] === action)
              ? [readEntries, writeEntry]
              : developmentRoutes.some((r) => r[2] === action)
                ? [readDevelopment, writeDevelopment]
                : labourRoutes.some((r) => r[2] === action)
                  ? [readLabour, writeLabour]
                  : leaveRoutes.some((r) => r[2] === action)
                    ? [readLeave, writeLeave]
                    : requestRoutes.some((r) => r[2] === action)
                      ? [readRequests, writeRequest]
                      : punchRoutes.some((r) => r[2] === action)
                        ? [readPunches, writePunch]
                        : attendanceRoutes.some((r) => r[2] === action)
                          ? [readAttendance, writeAttendance]
                          : path.startsWith("/hr/candidates") ||
                              path.startsWith("/hr/offers")
                            ? [readRecruitment, writeRecruitment]
                            : [readStaff, writeStaff];
      res.set("Cache-Control", "private, no-store");
      if (method === "get")
        return res.json(
          read(deps, req.actor, action, req.query, req.params.id),
        );
      if (action === "punch" && req.get("X-Upload-Owner"))
        check(
          req.get("X-Upload-Owner") ===
            encodeURIComponent(
              JSON.stringify([req.actor.companyId, req.actor.userId]),
            ),
          403,
          "Wrong session",
        );
      check(req.get("sec-fetch-site") !== "cross-site", 403, "Forbidden");
      check(req.is("application/json"), 415, "JSON required");
      if (action === "verify")
        return res.json({
          data: verifyDocument(
            deps,
            req.actor,
            req.params.id,
            req.params.docId,
            req.body,
          ),
        });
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
