// Fills a scratch database with the load of the speed prompt (ERP-013).
// Never call it with the live database.
import { randomUUID, createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { transaction } from "../../src/server/platform/db/index.js";
import { audit } from "../../src/server/platform/audit/index.js";
export const load = {
  approvals: 20000,
  events: 50000,
  postings: 20000,
  messages: 5000,
  users: 100,
  audits: 2000,
  files: 512,
  fileBytes: 2 * 1024 * 1024,
};
export function fill(db, root, size = {}) {
  const n = { ...load, ...size },
    start = Date.parse("2026-01-01T03:00:00Z");
  const at = (i) => new Date(start + i * 60000).toISOString();
  const statements = new Map();
  function add(table, row) {
    let s = statements.get(table);
    if (!s) {
      s = db.prepare(
        `INSERT INTO ${table}(${Object.keys(row)}) VALUES(${Object.keys(row).map(() => "?")})`,
      );
      statements.set(table, s);
    }
    s.run(...Object.values(row));
  }
  const base = (i, by) => ({
    id: randomUUID(),
    company_id: "CLS",
    created_at: at(i),
    created_by: by,
    updated_at: at(i),
    updated_by: by,
  });
  const one = (sql, ...args) => db.prepare(sql).get(...args);
  const pick = (type, p) =>
    one(
      "SELECT * FROM wf_instances WHERE doc_type=? AND project_id=?",
      type,
      p,
    );
  transaction(db, () => {
    const person = one("SELECT * FROM iam_users WHERE id='CLS:kiran.j'");
    for (let i = one("SELECT count(*) n FROM iam_users").n; i < n.users; i++) {
      const id = "CLS:load." + i;
      add("iam_users", {
        ...person,
        id,
        login: "load." + i,
        mobile: null,
        email: null,
        name: "Load " + i,
      });
      add("iam_assignments", {
        ...base(0, "seed"),
        user_id: id,
        role_code: "SE",
        project_id: i % 2 ? "LVR-A" : "NH44-B",
      });
    }
    const projects = ["LVR-A", "NH44-B"].map((p) => ({
      p,
      pm: p === "LVR-A" ? "CLS:ramesh.p" : "CLS:venkat.s",
      docs: ["TEST_DOC", "HR_REQUEST"].map((t) => pick(t, p)),
      request: one(
        "SELECT * FROM hr_requests WHERE project_id=? AND kind='overtime'",
        p,
      ),
    }));
    const owners = [];
    for (let i = 0; i < n.approvals; i++) {
      // Nine of ten are finished. One in a hundred was sent back.
      const { p, pm, docs, request } = projects[i % 2],
        hr = i % 5 > 1,
        model = docs[Number(hr)],
        maker = model.submitted_by,
        state =
          i % 10 < 9 ? "APPROVED" : i % 100 === 99 ? "RETURNED" : "SUBMITTED";
      const id = randomUUID(),
        doc_id = randomUUID(),
        doc_no = "LOAD-" + String(i).padStart(5, "0");
      if (hr)
        add("hr_requests", {
          ...request,
          ...base(i, maker),
          id: doc_id,
          number: doc_no,
          request_key: doc_id,
        });
      add("wf_instances", {
        ...model,
        ...base(i, maker),
        id,
        doc_id,
        doc_no,
        status: state,
        cycle: 1,
      });
      const step = (seq, role, by, action, ordinal) => {
        add("wf_tasks", {
          ...base(i, by),
          instance_id: id,
          cycle: 1,
          seq,
          role,
          action,
        });
        if (action) history(seq, role, by, action, ordinal);
      };
      const history = (seq, role, by, action, ordinal) =>
        add("wf_history", {
          ...base(i, by),
          instance_id: id,
          cycle: 1,
          ordinal,
          seq,
          role,
          actor_name: by.slice(4),
          action,
          comment: null,
        });
      history(0, model.maker_role_code, maker, "submit", 1);
      const second = hr ? "HRMGR" : "ACCMGR";
      if (state === "APPROVED") {
        step(1, "PM", pm, "approve", 2);
        step(2, second, hr ? "CLS:suresh.k" : "CLS:lakshmi.v", "approve", 3);
      } else if (state === "RETURNED") {
        step(1, "PM", pm, "return", 2);
        step(0, model.maker_role_code, maker, null);
      } else step(1, "PM", pm, null);
      owners.push({ id, doc_id, type: model.doc_type, p, maker });
    }
    for (let i = 0; i < n.events; i++) {
      const o = owners[i % owners.length],
        row = base(i % n.approvals, o.maker);
      add("wf_outbox", {
        ...row,
        event: "workflow." + o.type + ".submit",
        payload: JSON.stringify({
          ...row,
          instance_id: o.id,
          cycle: 1,
          ordinal: 1,
          seq: 0,
          action: "submit",
          comment: null,
          docType: o.type,
          docId: o.doc_id,
          projectId: o.p,
          status: "SUBMITTED",
        }),
        delivered_at: null,
      });
      if (i < n.postings)
        add("core_posting_queue", {
          ...base(i, o.maker),
          event_id: row.id,
          module: "plant",
          event_name: "plant.hire.approved",
          doc_type: o.type,
          doc_no: "LOAD",
          doc_id: o.doc_id,
          project_id: o.p,
          amount_paise: 100,
          posting_date: "2026-01-01",
          tax_split: "{}",
        });
    }
    const bytes = Buffer.alloc(n.fileBytes, "site photo "),
      photos = [],
      folder = join(root);
    mkdirSync(folder, { recursive: true });
    const by = "CLS:raju.k";
    for (let i = 0; i < n.files; i++) {
      const row = base(i, by);
      bytes.writeUInt32BE(i);
      writeFileSync(join(folder, row.id + ".original"), bytes);
      add("core_files", {
        ...row,
        name: "load-" + i + ".jpg",
        mime: "image/jpeg",
        size_bytes: bytes.length,
        sha256: createHash("sha256").update(row.id).digest("hex"),
        project_id: "LVR-A",
        received_at: at(i),
        scan_status: "NOT_CONFIGURED",
        request_key: row.id,
        fingerprint: row.id,
      });
      add("core_file_meta", {
        ...base(i, by),
        file_id: row.id,
        purpose: "GRN",
        project_id: "LVR-A",
        taken_at: at(i),
        lat: 17430000,
        lng: 78390000,
        entity_type: i % 2 ? "inventory_grn" : null,
        entity_id: i % 2 ? "GRN-101" : null,
      });
      if (i % 2)
        add("core_record_files", {
          ...base(i, by),
          entity_type: "inventory_grn",
          entity_id: "GRN-101",
          file_id: row.id,
          kind: "PROOF",
          caption: "",
          request_key: row.id,
          fingerprint: row.id,
        });
      photos.push(row.id);
    }
    for (let i = 0; i < n.messages; i++) {
      const photo = i % 4 ? photos[i % photos.length] : null;
      add("msg_media", {
        ...base(i, by),
        project_id: "LVR-A",
        request_key: randomUUID(),
        file_id: photo,
        code: photo ? null : "GRN-101",
      });
    }
    const write = audit(db);
    for (let i = 0; i < n.audits; i++)
      write(
        { companyId: "CLS", userId: by },
        {
          entity: "TEST_RECEIPT",
          entityId: "7",
          action: "update",
          before: { row: i },
          after: { row: i + 1 },
        },
      );
  });
}
