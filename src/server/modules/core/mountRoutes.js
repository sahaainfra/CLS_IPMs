// The routes of a module from its list: method, path, right, answer and the
// status of a new record. A write is replayed by its key and never done twice.
import { sendFile } from "../../platform/http/sendFile.js";
import { replay } from "../../platform/http/idempotency.js";
import { check } from "../eng/validators.js";
import { sendPaper } from "./documentFormats.js";
// The phone sends what it kept without signal in the name of the person who made
// it. Another person who signed in on the same phone must not send it.
function ownEntry(req) {
  const owner = req.get("X-Upload-Owner");
  check(
    !owner ||
      owner ===
        encodeURIComponent(
          JSON.stringify([req.actor?.companyId, req.actor?.userId]),
        ),
    403,
    "Entry belongs to another session",
  );
}
export function mountRoutes(api, deps, routes) {
  for (const [method, path, , answer, created = 200] of routes)
    api[method](path, (req, res) => {
      res.set("Cache-Control", "no-store");
      // A read saves nothing and needs no key.
      if (method === "get") {
        const data = answer(deps, req);
        // A report as a file is made on its way: Excel, PDF or its pages.
        return data instanceof Promise
          ? data.then((paper) => (paper.inline ? sendFile : sendPaper)(res, paper))
          : res.json({ data });
      }
      ownEntry(req);
      const { status, body } = replay(deps, req, () => ({
        status: created,
        body: { data: answer(deps, req, req.get("Idempotency-Key")) },
      }));
      return res.status(status).json(body);
    });
}
