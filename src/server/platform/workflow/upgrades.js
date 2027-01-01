import { can } from "../authz/index.js";
import { digest } from "../auth/crypto.js";
import { authenticatorPasses } from "../auth/authenticator.js";
import { store, instant, today } from "../../modules/updates/store.js";
import { check, valid } from "../../modules/eng/validators.js";
import { date } from "../../modules/hr/validators.js";
import { repository } from "./repository.js";
import { writeAudit } from "../audit/index.js";
import { signatures } from "../../modules/core/signatures.js";
export function differences(left, right, path = "") {
  if (JSON.stringify(left) === JSON.stringify(right)) return [];
  if (left && right && typeof left === "object" && typeof right === "object")
    return [...new Set([...Object.keys(left), ...Object.keys(right)])].flatMap(
      (k) => differences(left[k], right[k], path ? path + "." + k : k),
    );
  return [{ path, before: left ?? null, after: right ?? null }];
}
export function review(deps, a, d) {
  const { db } = deps,
    { one, all, find, save, option, assign, finish, person, c, me } = store(
      deps,
      a,
    );
  const resolver = deps.workflowResolvers?.[d.doc_type],
    on = (k) => option("wf.opt." + k);
  const doc = d.id,
    cycle = d.cycle,
    project = d.project_id,
    task = repository(db).current(doc);
  const rows = (table) =>
    all(
      "SELECT * FROM wf_" +
        table +
        " WHERE company_id=? AND instance_id=? AND deleted_at IS NULL ORDER BY created_at",
      c,
      doc,
    );
  const checklist = () =>
    on("submit_checklist")
      ? all(
          "SELECT item,kind,field,mandatory FROM wf_submit_checklists WHERE (company_id IS NULL OR company_id=?) AND doc_type=? AND from_paise<=? AND deleted_at IS NULL",
          c,
          d.doc_type,
          d.amount,
        )
      : [];
  const snapshot = (n) =>
    JSON.parse(
      one(
        "SELECT details FROM wf_cycle_snapshots WHERE company_id=? AND instance_id=? AND cycle=?",
        c,
        doc,
        n,
      )?.details ?? "null",
    );
  const attached = () =>
    all(
      "SELECT id,file_id,kind FROM core_record_files WHERE company_id=? AND entity_type='wf_instance' AND entity_id=? AND deleted_at IS NULL",
      c,
      doc,
    );
  function capture() {
    const details = resolver?.details?.(d) ?? {};
    const data = {
      ...details,
      amount: d.amount,
      files: [...(details.files || []), ...attached()],
    };
    const missing = checklist().filter(
      (r) =>
        r.mandatory &&
        (r.kind === "field"
          ? data[r.field] == null || !String(data[r.field]).trim()
          : !data.files.some((f) => f.kind === r.field || f.kind === r.kind)),
    );
    check(
      !missing.length,
      422,
      "Missing items — " + missing.map((r) => r.item).join(", "),
    );
    save(
      "wf_cycle_snapshots",
      { instance_id: doc, cycle, details: JSON.stringify(data) },
      null,
      undefined,
      false,
    );
  }
  function lane() {
    const rule = resolver?.fastLane;
    if (
      !rule ||
      !on("fast_lane." + d.doc_type) ||
      cycle !== 1 ||
      !task ||
      task.seq !== 1
    )
      return;
    const cap = one(
      "SELECT fast_lane_paise FROM wf_authority_limits WHERE company_id=? AND user_id=? AND role=? AND deleted_at IS NULL",
      c,
      me,
      task.role,
    )?.fast_lane_paise;
    if (
      cap != null &&
      d.amount < cap &&
      rule.version &&
      rule.check(snapshot(cycle), d) === true
    )
      return String(rule.version);
  }
  const needsFactor = () => {
    // A paper that sends money out asks every approver for the code. Some kinds
    // of paper ask for it only by what the paper holds.
    const always = resolver?.stepUp;
    if (task?.seq && (typeof always === "function" ? always(d) : always)) return true;
    if (
      !task?.seq ||
      !JSON.parse(d.context).money ||
      !(on("step_up") || signatures(deps, a).needsCode())
    )
      return false;
    return !!one(
      "SELECT 1 FROM wf_authority_limits WHERE company_id=? AND user_id=? AND role=? AND step_up_paise<? AND deleted_at IS NULL",
      c,
      me,
      repository(db).actingRole(
        d,
        task,
        instant(deps),
        me,
        resolver?.companyWide,
      ),
      d.amount,
    );
  };
  function factor(code, session) {
    check(session && needsFactor(), 403, "No verification pending");
    const now = instant(deps),
      time = Date.parse(now),
      user = find("iam_users", me);
    const attempts = one(
      "SELECT COUNT(*) n FROM wf_factor_checks WHERE company_id=? AND created_by=? AND created_at>=? AND passed=0",
      c,
      me,
      new Date(time - 300000).toISOString(),
    ).n;
    check(attempts < 5, 429, "Try again later");
    const passed = authenticatorPasses(deps, user, code, now);
    save("wf_factor_checks", {
      task_id: task.id,
      session_ref: digest(session),
      passed: +passed,
    });
    return { passed };
  }
  function verify(session) {
    if (!needsFactor()) return;
    const row = one(
      "SELECT * FROM wf_factor_checks WHERE company_id=? AND task_id=? AND created_by=? AND session_ref=? AND passed=1 AND used=0 AND created_at>=? ORDER BY created_at DESC LIMIT 1",
      c,
      task.id,
      me,
      digest(session || ""),
      new Date(Date.parse(instant(deps)) - 300000).toISOString(),
    );
    if (!row) {
      writeAudit(
        db,
        c,
        "wf_factor_checks",
        task.id,
        null,
        { refused: true },
        me,
      );
      check(false, 403, "Verify your authenticator code first");
    }
    return row;
  }
  function lineData() {
    const rules = resolver?.lineRules;
    if (!rules || !on("line_approval")) return [];
    const base = snapshot(cycle)?.lines ?? [];
    const result = base.map((line) => ({ ...line }));
    for (const r of rows("line_decisions").filter((r) => r.cycle === cycle)) {
      const line = result.find((l) => String(l.id) === r.line_id);
      if (line)
        Object.assign(line, JSON.parse(r.fields), {
          held: r.decision === "hold",
        });
    }
    return result.filter((l) => !l.held);
  }
  function decide(b) {
    const lines = lineData(),
      changes = b.lines ?? [],
      conditions = b.conditions ?? [];
    check(
      Array.isArray(changes) &&
        Array.isArray(conditions) &&
        ((!changes.length && !conditions.length) || on("line_approval")),
    );
    const held = [],
      ids = new Set();
    for (const r of changes) {
      const line = lines.find((l) => String(l.id) === String(r.id));
      check(
        line &&
          !ids.has(line.id) &&
          ["approve", "hold", "reduce"].includes(r.decision) &&
          (r.decision === "approve" || valid(r.reason)),
      );
      ids.add(line.id);
      const fields = r.fields ?? {};
      check(
        typeof fields === "object" &&
          !Array.isArray(fields) &&
          (r.decision === "reduce") === !!Object.keys(fields).length,
      );
      for (const [field, n] of Object.entries(fields)) {
        const rules = resolver.lineRules;
        check(
          (Array.isArray(rules)
            ? rules.includes(field)
            : Object.hasOwn(rules, field) && rules[field]) &&
            Number.isSafeInteger(n) &&
            n >= 0 &&
            n < line[field],
          422,
          "Only permitted reductions are allowed",
        );
      }
      if (r.decision === "hold") held.push(line);
      save("wf_line_decisions", {
        instance_id: doc,
        cycle,
        task_id: task.id,
        line_id: String(line.id),
        decision: r.decision,
        reason: r.reason ?? null,
        fields: JSON.stringify(fields),
      });
    }
    if (held.length) {
      check(
        held.length < lines.length,
        422,
        "Send back when holding all lines",
      );
      const id = save("wf_held_drafts", {
        instance_id: doc,
        cycle: cycle + 1,
        maker: d.submitted_by,
        lines: JSON.stringify(held),
      });
      assign(
        "held:" + id,
        d.submitted_by,
        project,
        "wf",
        "Review held lines · " + d.doc_no,
        "Draft for cycle " + (cycle + 1),
        today(deps),
        link(),
      );
    }
    if (changes.length) resolver.onLines?.(a, d, lineData(), held);
    for (const r of conditions) {
      check(valid(r.text) && date(r.due) && valid(r.owner) && person(r.owner));
      const id = save("wf_conditions", {
        instance_id: doc,
        cycle,
        owner_id: r.owner,
        due: r.due,
        body: r.text,
      });
      assign(
        "condition:" + id,
        r.owner,
        project,
        "wf",
        r.text,
        d.doc_no,
        r.due,
        link(),
      );
    }
  }
  function link() {
    return (
      "/work/approvals?" +
      new URLSearchParams({ id: d.doc_id, q: d.doc_type, project })
    );
  }
  function files() {
    if (!on("rich_remarks")) return [];
    return all(
      "SELECT id FROM core_record_files WHERE company_id=? AND created_by=? AND entity_type='wf_instance' AND entity_id=? AND deleted_at IS NULL AND created_at>=?",
      c,
      me,
      doc,
      task.created_at,
    ).map((f) => f.id);
  }
  function remarks() {
    const refs = files();
    if (refs.length)
      save("wf_remark_files", {
        instance_id: doc,
        cycle,
        task_id: task.id,
        files: JSON.stringify(refs),
      });
  }
  function ask(b, visible) {
    check(
      on("clarify") && task?.seq && valid(b.question) && !pending(),
      409,
      "Check question and active task",
    );
    const recipient = person(b.recipient || d.submitted_by);
    check(
      recipient && recipient.userId !== me && visible(recipient, d),
      403,
      "Recipient cannot open this record",
    );
    const id = save("wf_queries", {
      instance_id: doc,
      cycle,
      task_id: task.id,
      question: b.question,
      recipient: recipient.userId,
      files: JSON.stringify(files()),
    });
    assign(
      "query:" + id,
      recipient.userId,
      project,
      "wf",
      "Question · " + d.doc_no,
      b.question,
      today(deps),
      link(),
    );
    return id;
  }
  const pending = () =>
    rows("queries").find((r) => r.task_id === task?.id && !r.answer);
  function answer(id, b) {
    const q = pending();
    check(q && q.id === id && me === q.recipient, 403, "Not the recipient");
    check(valid(b.answer));
    const at = instant(deps);
    save(
      "wf_queries",
      {
        answer: b.answer,
        answered_at: at,
        answer_files: JSON.stringify(files()),
      },
      q,
    );
    if (task.due_by)
      save(
        "wf_tasks",
        {
          due_by: new Date(
            Date.parse(task.due_by) + Date.parse(at) - Date.parse(q.created_at),
          ).toISOString(),
        },
        task,
      );
    finish("query:" + id);
  }
  function seen() {
    if (
      on("seen") &&
      !rows("seen").some((r) => r.cycle === cycle && r.user_id === me)
    )
      save("wf_seen", { instance_id: doc, cycle, user_id: me });
  }
  function describe(p) {
    const q = pending(),
      last = snapshot(cycle - 1),
      current = snapshot(cycle);
    if (q) {
      p.canAct = [];
      p.canWithdraw = false;
      p.waitingWith = {
        ...p.waitingWith,
        step: "Waiting for an answer",
        dueBy: null,
        names: [person(q.recipient)?.name],
      };
    }
    const options = Object.fromEntries(
      ["clarify", "seen", "rich_remarks", "line_approval", "cycle_diff"].map(
        (k) => [k, on(k)],
      ),
    );
    return {
      ...p,
      review: {
        options,
        project,
        actor: {
          userId: me,
          companyId: c,
          // An approver of the other site of a transfer has no files here.
          permissions: (a.permissions ?? []).filter(
            (k) =>
              !k.startsWith("core.file.") || can(a, k, { projectId: project }),
          ),
          flags: [],
        },
        viewer: me,
        conditions: rows("conditions"),
        queries: rows("queries"),
        seen: rows("seen").map((r) => ({
          ...r,
          name: person(r.user_id)?.name,
        })),
        remarks: rows("remark_files"),
        checklist: checklist(),
        lines: lineData(),
        rules: resolver?.lineRules ?? [],
        decisions: rows("line_decisions"),
        drafts: rows("held_drafts"),
        stepUp: p.canAct.includes("approve") && needsFactor(),
        signature: p.canAct.includes("approve")
          ? signatures(deps, a).forApprover(
              d,
              !p.steps.some((s) => s.state === "PENDING"),
            )
          : undefined,
        diff:
          options.cycle_diff && last && current
            ? differences(last, current)
            : [],
        people: p.canAct.length
          ? all(
              "SELECT DISTINCT u.id,u.name FROM iam_users u JOIN iam_assignments x ON x.user_id=u.id AND x.company_id=u.company_id WHERE u.company_id=? AND (x.project_id IS NULL OR x.project_id=?) AND x.deleted_at IS NULL AND u.deleted_at IS NULL ORDER BY u.name",
              c,
              project,
            )
          : [],
      },
    };
  }
  return {
    describe,
    seen,
    ask,
    answer,
    capture,
    lane,
    decide,
    remarks,
    factor,
    asksCode: needsFactor,
    verify,
    save,
  };
}
