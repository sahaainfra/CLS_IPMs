import { namedPaper, ownPaper } from "../../../shared/ownPapers.js";
import { review } from "./upgrades.js";
import { signatures } from "../../modules/core/signatures.js";
import { dispatch } from "../events/index.js";
import { signoffTitle } from "../../modules/hr/designations.js";
import { handleRevision, resubmissionContext } from "../revisions/events.js";
import { repository } from "./repository.js";
import { documentChains, applies } from "./chains.js";
import { can } from "../authz/index.js";
import { transaction } from "../db/index.js";
import { writeAudit } from "../audit/index.js";
import { holdFlags, isEnabled } from "../../modules/core/flags.js";
import {
  check,
  valid,
  parseAction,
  parseDocument,
  parseList,
} from "../../modules/eng/validators.js";

export function workflow(deps) {
  const {
    db,
    config,
    clock = Date.now,
    workflowResolvers = {},
    onWorkflowEvent,
  } = deps;
  const repo = repository(db);
  const { one, all, run, insert, history, current, steps } = repo;
  const now = () => new Date(clock()).toISOString();
  function authorize(actor, permission = "protocol.view", projectId) {
    check(actor, 401, "Sign in required");
    check(
      isEnabled(db, "ff.workflow.protocol", config.mode, actor.companyId),
      404,
      "Workflow disabled",
    );
    check(
      can(actor, "workflow." + permission, { projectId }),
      403,
      "Forbidden",
    );
  }
  // Company policies use their resolver for company-wide eligibility.
  const scope = (d) =>
    workflowResolvers[d.doc_type]?.companyWide ? undefined : d.project_id;
  // A paper between two projects is open to the people of both, and each of its
  // steps belongs to one of them.
  const within = (actor, permission, d) =>
    (workflowResolvers[d.doc_type]?.places?.(d) ?? [scope(d)]).some(
      (projectId) => can(actor, "workflow." + permission, { projectId }),
    );
  const placeOf = (d, step) =>
    workflowResolvers[d.doc_type]?.placeOf?.(d, step) ?? null;
  function visible(actor, d) {
    if (
      d.company_id !== actor.companyId ||
      !within(actor, "protocol.view", d)
    )
      return false;
    const revisionOwner = deps.revisionResolvers?.[d.doc_type];
    if (
      JSON.parse(d.context).revision &&
      (!isEnabled(db, "ff.core.revisions", config.mode, actor.companyId) ||
        !can(actor, "core.revision.view", { projectId: d.project_id }) ||
        revisionOwner?.canViewType(actor) !== true ||
        revisionOwner.canView(actor, d.doc_id) !== true)
    )
      return false;
    const resolver = workflowResolvers[d.doc_type] ?? revisionOwner;
    return resolver
      ? resolver.canView(actor, d.doc_id, d.project_id) === true
      : d.doc_type === "TEST_DOC" && config.demo && actor.companyId === "CLS";
  }
  function read(actor, id) {
    authorize(actor);
    const d = repo.instance(id);
    check(d && d.company_id === actor.companyId, 404, "Document not found");
    check(visible(actor, d), 403, "Forbidden");
    return d;
  }
  function protocol(actor, doc) {
    if(doc?.preview==="1"){
      const projectId=doc.projectId;
      authorize(actor,"protocol.view",projectId);
      const resolver=Object.hasOwn(workflowResolvers,doc.docType)&&workflowResolvers[doc.docType];
      check(resolver?.canPreview?.(actor,projectId),403,"Preview unavailable");
      const def=activeDefinition(actor.companyId,resolver.chain);
      const draft={company_id:actor.companyId,project_id:projectId,amount:0,id:"preview",cycle:1,submitted_by:actor.userId};
      return {generatedBy:{name:actor.name},steps:steps(def.id).filter(st=>applies(st,{amount:0,money:false})).map(st=>({
        label:st.label,names:repo.candidates(draft,st,now()).map(u=>u.name)
      }))};
    }
    const [type, id] = parseDocument(doc);
    authorize(actor);
    const row = one(
      "SELECT id FROM wf_instances WHERE company_id=? AND doc_type=? AND doc_id=? AND deleted_at IS NULL",
      actor.companyId,
      type,
      id,
    );
    // A paper that no one has to approve still says who made it, and why.
    const resolver = Object.hasOwn(workflowResolvers, type) && workflowResolvers[type],
      unsent = !row && resolver && resolver.unsent?.(actor, id);
    if (unsent) return unsent;
    check(row, 404, "Document not found");
    return describe(actor, read(actor, row.id));
  }
  const privateHR = (actor,d) => /^(HR_|PAY_|WAGE_RUN|pay\.)/.test(d.doc_type) &&
    !can(actor,"pay.salary.view",{projectId:d.project_id});
  function describe(actor, d, light = false) {
    const log = history(d.id),
      cycle = d.cycle,
      events = log.filter((h) => h.cycle === cycle);
    if (privateHR(actor,d)) for (const entry of log) delete entry.remark;
    const task = current(d.id),
      maker = actor.userId === d.submitted_by;
    const candidates = task?.seq
      ? repo.candidates(
          d,
          task,
          now(),
          workflowResolvers[d.doc_type]?.companyWide,
        )
      : [];
    const context = JSON.parse(d.context);
    const redirected = /^(BUD|PLAN)_/.test(d.doc_type) && Array.isArray(context.budgetCarry);
    const inherited = redirected ? context.budgetCarry : [];
    // A targeted return opens the cycle. It is history, not a decision on the new task.
    const decisions = redirected && events[0]?.action === "return" ? events.slice(1) : events;
    const users = candidates.filter(user=>!inherited.some(h=>h.userId===user.id));
    const bar = steps(d.definition_id).map((step, i) => {
      const seq = i + 1,
        event = decisions.find((e) => e.seq === seq) || inherited.find(e=>e.seq===seq);
      const { code, role, label, reason } = step;
      const base = {
        seq,
        code,
        role,
        label,
        decision: step.decision ?? "approve",
      };
      if (!applies(step, context)) return { ...base, state: "SKIPPED", reason };
      if((d.doc_type.startsWith("BUD_")||d.doc_type.startsWith("PLAN_")||namedPaper(d.doc_type))&&!event){
        base.names=repo.candidates(d,{role,seq,place:placeOf(d,step),assignee:task?.seq===seq?task.assignee:workflowResolvers[d.doc_type]?.assignee?.(d,step)},now()).filter(u=>!inherited.some(h=>h.userId===u.id)).map(u=>u.name);
        if(step.when?.field==="amount"&&!ownPaper(d.doc_type))base.reason="₹50 crore or more";
      }
      if (event)
        return {
          ...base,
          state: {
            approve: "APPROVED",
            acknowledge: "ACKNOWLEDGED",
            return: "RETURNED",
            reject: "REJECTED",
          }[event.action],
          by: event.by,
          at: event.at,
          remark: event.remark,
        };
      return { ...base, state: task?.seq === seq ? "WAITING" : "PENDING" };
    });
    const waitingWith = task
      ? {
          step: task.seq ? bar[task.seq - 1].label : "Maker",
          role: task.role,
          names: task.seq ? users.map((u) => u.name) : [d.maker_name],
          since: task.created_at,
          dueBy: task.due_by,
        }
      : null;
    const allowed = within(actor, "protocol.act", d);
    const result = {
      instanceId: d.id,
      details: workflowResolvers[d.doc_type]?.details?.(d),
      ...(!light && { card: workflowResolvers[d.doc_type]?.card?.(d) }),
      taskId: task?.id ?? null,
      docNo: d.doc_no,
      generatedBy: {
        userId: d.submitted_by,
        name: d.maker_name,
        role: d.maker_role_code,
        designation: d.maker_designation,
        at: d.created_at,
      },
      status: d.status,
      cycle,
      waitingWith,
      steps: bar,
      history: log,
      canAct:
        allowed && users.some((u) => u.id === actor.userId)
          ? [bar[task.seq - 1].decision, "return", "reject"]
          : [],
      canResubmit:
        allowed &&
        maker &&
        (d.status === "RETURNED" ||
          // A module whose paper goes back to a draft when it is taken back.
          (d.status === "WITHDRAWN" && workflowResolvers[d.doc_type]?.sendsWithdrawn === true)),
      canWithdraw:
        allowed &&
        maker &&
        d.status === "SUBMITTED" &&
        !events.some((e) => e.seq > 0),
    };
    if (result.details && ["MIS_DEPT_CLOSE","MIS_ADJUSTMENT"].includes(d.doc_type) &&
        !can(actor,"pay.salary.view",{projectId:d.project_id})) {
      if (result.details.figures) {
        result.details.figures = JSON.stringify(JSON.parse(result.details.figures).map(([id,data])=>{
          delete data.payrollPaise;
          delete data.statutoryPaise;
          return [id,data];
        }));
      }
      if (result.details.item_id && one("SELECT 1 FROM mis_close_items WHERE id=? AND module='pay'",result.details.item_id)) {
        delete result.details.old_figures;
        delete result.details.new_figures;
      }
    }
    // What the module knows of its own steps.
    workflowResolvers[d.doc_type]?.enrich?.(actor, d, result);
    if (light) {
      if (
        one(
          "SELECT 1 FROM wf_queries WHERE task_id=? AND answer IS NULL",
          task?.id ?? null,
        )
      )
        result.canAct = [];
      return result;
    }
    const response = review(deps, actor, d).describe(result);
    if (privateHR(actor,d)) {
      delete response.details;
      response.review.diff = [];
      response.review.remarks = [];
    }
    return response;
  }
  // The designation that the person has now for this project.
  function titleOf(d, userId, step) {
    const label = step.label;
    return signoffTitle(
      db,
      d.company_id,
      userId,
      placeOf(d, step) ?? d.project_id,
      one("SELECT designation FROM iam_users WHERE company_id=? AND id=?", d.company_id, userId)?.designation || label,
    );
  }
  function signoff(actor, doc) {
    const { generatedBy, steps, status, instanceId, history, cycle } = protocol(
      actor,
      doc,
    );
    // Nobody had to approve it.
    if (!instanceId) return { generatedBy, status, projectId: null, approvedBy: [], authorisedBy: null };
    const signing = signatures(deps, actor),
      standing = signing.standing(repo.instance(instanceId));
    const approved = steps
      .filter((s) => status === "APPROVED" && s.state === "APPROVED")
      .map((step) => {
        const userId = history.find(
          (h) => h.at===step.at && h.seq === step.seq && h.by===step.by,
        )?.userId;
        return {
          ...step,
          designation: titleOf(repo.instance(instanceId), userId, step),
          // Says that a signature stands in the box. The picture is never part of this answer.
          ...(signing.on() ? { signature: standing.some((s) => s.seq === step.seq) } : {}),
        };
      });
    return {
      generatedBy,
      status,
      projectId: repo.instance(instanceId).project_id,
      approvedBy: approved.slice(0, -1),
      authorisedBy: approved.at(-1) ?? null,
    };
  }
  // Every document of the list that this person may see. The rows hold no details.
  const collect = (actor, query) => holdFlags(() => gather(actor, query));
  function gather(actor, query) {
    authorize(actor);
    const filter = parseList(query),
      { status, projectId } = filter;
    if (projectId) authorize(actor, "protocol.view", projectId);
    const companyWide = Object.keys(workflowResolvers).filter(
      (type) => workflowResolvers[type].companyWide,
    );
    const rows = repo
      .inbox(actor, filter, now(), companyWide)
      .filter(
        (d) =>
          visible(actor, d) &&
          (status === "done" ||
            within(actor, "protocol.act", d)),
      );
    return { rows, ...filter };
  }
  function summary(actor, chains = new Map()) {
    return (d) => {
      if (!chains.has(d.definition_id))
        chains.set(
          d.definition_id,
          steps(d.definition_id).map((s) => s.label),
        );
      const labels = chains.get(d.definition_id);
      return {
        id: d.id,
        taskId: d.taskId ?? null,
        module: d.doc_type.split("_")[0],
        docType: d.doc_type,
        docId: d.doc_id,
        docNo: d.doc_no,
        project: d.project_id,
        ...(privateHR(actor, d) ? {} : { amount: d.amount }),
        // What the module says of a document that waits for this person.
        ...(d.taskId && { card: workflowResolvers[d.doc_type]?.card?.(d) }),
        status: d.status,
        step: !d.taskId ? d.status : d.seq ? labels[d.seq - 1] : "Maker",
        since: d.taskAt ?? d.updated_at,
        due: d.due_by ?? null,
        stepBar: {
          steps: ["Generated", ...labels],
          at: d.status === "RETURNED" ? 0 : d.seq || labels.length,
        },
      };
    };
  }
  function mine(actor, query) {
    const { rows, page, size } = collect(actor, query);
    return {
      data: rows.slice((page - 1) * size, page * size).map(summary(actor)),
      page: { page, size, total: rows.length },
    };
  }
  function record(actor, d, before, action, task, comment, at) {
    const seq = task?.seq || 0;
    const event = insert("history", actor, at, {
      instance_id: d.id,
      cycle: d.cycle,
      ordinal: d.version,
      seq,
      role: seq
        ? repo.actingRole(
            d,
            task,
            at,
            actor.userId,
            workflowResolvers[d.doc_type]?.companyWide,
          )
        : d.maker_role_code,
      actor_name: actor.name,
      action,
      comment,
    });
    writeAudit(
      db,
      d.company_id,
      "wf_instances",
      d.id,
      before,
      { ...d, event },
      actor.userId,
    );
    const name = "workflow." + d.doc_type + "." + action;
    const payload = {
      ...event,
      docType: d.doc_type,
      docId: d.doc_id,
      status: d.status,
    };
    const message = insert("outbox", actor, at, {
      event: name,
      payload: JSON.stringify(payload),
    });
    // Synchronous module handlers participate in this transaction.
    handleRevision(deps, actor, d, payload);
    workflowResolvers[d.doc_type]?.onDecision?.(actor, d);
    dispatch(deps, actor, message, payload, d);
    if (onWorkflowEvent) {
      onWorkflowEvent(name, payload);
      run("UPDATE wf_outbox SET delivered_at=? WHERE id=?", at, message.id);
    }
    return describe(actor, d);
  }
  function advance(actor, d, after, at) {
    const context = JSON.parse(d.context);
    const chain = steps(d.definition_id);
    const index = chain.findIndex((s, i) => i >= after && applies(s, context));
    if (index < 0) return "APPROVED";
    const step = chain[index],
      hours = step.dueHours ?? workflowResolvers[d.doc_type]?.lateHours;
    insert("tasks", actor, at, {
      instance_id: d.id,
      cycle: d.cycle,
      seq: index + 1,
      role: step.role,
      assignee: workflowResolvers[d.doc_type]?.assignee?.(d,step) ?? null,
      place: placeOf(d, step),
      // A module may know the moment itself, as the time of a pour.
      due_by:
        workflowResolvers[d.doc_type]?.dueAt?.(actor, d) ??
        (hours ? new Date(Date.parse(at) + hours * 3600000).toISOString() : null),
    });
    return "SUBMITTED";
  }
  function activeDefinition(companyId, chain) {
    return one(
      `SELECT d.* FROM wf_definitions d
 LEFT JOIN wf_activations a ON a.chain=d.chain AND a.company_id=? AND a.deleted_at IS NULL
 WHERE d.chain=? AND d.deleted_at IS NULL AND (d.company_id IS NULL OR d.company_id=?)
 AND ((a.id IS NULL AND d.active=1) OR d.id=a.definition_id)`,
      companyId,
      chain,
      companyId,
    );
  }
  // Who decides because of these fields of the context, read from the steps of
  // the chain in use: a page can say it before the paper is sent.
  function deciders(actor, { chain, projectId, maker, fields, context }) {
    authorize(actor, "protocol.view", projectId);
    const definition = activeDefinition(actor.companyId, chain),
      asks = (when) =>
        when?.any ? when.any.some(asks) : fields.includes(when?.field),
      narrow = (step) => ({
        ...step,
        when: step.when.any
          ? { any: step.when.any.filter(asks) }
          : step.when,
      }),
      paper = { company_id: actor.companyId, project_id: projectId, amount: 0, id: "preview", cycle: 1, submitted_by: maker };
    return (definition ? steps(definition.id) : [])
      .filter((step) => asks(step.when) && applies(narrow(step), context))
      .map((step) => ({
        code: step.code,
        label: step.label,
        names: repo.candidates(paper, step, now()).map((u) => u.name),
      }));
  }
  function submit(actor, input, key) {
    authorize(actor, "protocol.submit", input.projectId);
    const [docType, docId] = parseDocument(input);
    const { projectId, docNo, amount, revisionType, impactDays } = input;
    check(
      valid(projectId) &&
        valid(docNo) &&
        Number.isSafeInteger(amount) &&
        amount >= 0,
    );
    const template =
      workflowResolvers[docType]?.chain ??
      deps.revisionResolvers?.[docType]?.chain ??
      documentChains[docType];
    const chain = typeof template === "function" ? template(input) : template;
    check(valid(chain), 422, "Unknown workflow chain");
    const roles = actor.roles.filter(
      (r) => r.projectId === null || r.projectId === projectId,
    );
    const financeMaker =
      chain === "FIN_MASTER" ? roles.find((r) => r.code === "ACCMGR") : null;
    const role =
      financeMaker ?? roles.find((r) => r.projectId === projectId) ?? roles[0];
    const fields = {
      doc_type: docType,
      doc_id: docId,
      doc_no: docNo,
      project_id: projectId,
      amount,
      submitted_by: actor.userId,
      maker_name: actor.name,
      maker_role_code: role.code,
      maker_designation: signoffTitle(
        db,
        actor.companyId,
        actor.userId,
        projectId,
        actor.designation,
      ),
      cycle: 1,
      status: "SUBMITTED",
      context: JSON.stringify({
        amount,
        revision: input.revision,
        reasonType: input.reasonType,
        amountChange: input.amountChange,
        revisionType,
        impactDays,
        makerRole: role.code,
        money:
          !["PLAN_LIGHT", "STANDARD_PROJECT_NO_MONEY"].includes(chain) &&
          amount > 0,
        ...workflowResolvers[docType]?.submitContext?.(actor, projectId, docId),
        ...(docType==="PLAN_BASELINE"?input.baselineContext:{}),
        ...(docType==="PLAN_DELAY"?workflowResolvers[docType]?.delayContext?.(actor,docId):{}),
      }),
    };
    check(
      visible(actor, { ...fields, company_id: actor.companyId }),
      403,
      "Forbidden",
    );
    return write(actor, key, ["submit", fields], () => {
      if (input.revision && input.revision.id === null) {
        const pending = all(
          "SELECT context FROM wf_instances WHERE company_id=? AND doc_type=? AND status IN ('SUBMITTED','RETURNED') AND deleted_at IS NULL",
          actor.companyId,
          docType,
        );
        check(
          !pending.some(
            (row) =>
              JSON.parse(row.context).revision?.entityKey ===
              input.revision.entityKey,
          ),
          409,
          "Rev 0 is already open",
        );
      }
      const definition = activeDefinition(actor.companyId, chain);
      check(definition, 422, "No active definition");
      check(
        !one(
          "SELECT id FROM wf_instances WHERE company_id=? AND doc_type=? AND doc_id=?",
          actor.companyId,
          docType,
          docId,
        ),
        409,
        "Already submitted",
      );
      const at = now();
      const row = insert("instances", actor, at, {
        ...fields,
        definition_id: definition.id,
      });
      const d = repo.instance(row.id);
      check(
        advance(actor, d, 0, at) === "SUBMITTED",
        422,
        "Approval chain is empty",
      );
      const upgrade = review(deps, actor, d);
      upgrade.capture();
      const result = record(actor, d, null, "submit", null, null, at);
      const version = upgrade.lane();
      if (!version) return result;
      const task = current(d.id);
      const auto = {
        ...actor,
        name: "Approved by rule",
        userId: "rule:" + version,
      };
      const status = advance(auto, d, task.seq, at);
      check(status === "SUBMITTED", 422, "Human final approval required");
      run(
        "UPDATE wf_tasks SET action='approve',comment=?,updated_at=?,updated_by=?,version=version+1 WHERE id=?",
        "Rule " + version,
        at,
        auto.userId,
        task.id,
      );
      run(
        "UPDATE wf_instances SET version=version+1,updated_by=? WHERE id=?",
        auto.userId,
        d.id,
      );
      record(
        auto,
        repo.instance(d.id),
        d,
        "approve",
        task,
        "Rule " + version,
        at,
      );
      return describe(actor, repo.instance(d.id));
    });
  }
  function write(actor, key, request, operation) {
    check(valid(key), 422, "Idempotency-Key required");
    const execute = () => {
      const fingerprint = JSON.stringify(request);
      const old = one(
        "SELECT * FROM wf_requests WHERE company_id=? AND created_by=? AND request_key=?",
        actor.companyId,
        actor.userId,
        key,
      );
      if (old) {
        check(old.fingerprint === fingerprint, 409, "Key already used");
        return JSON.parse(old.response);
      }
      const result = operation();
      insert("requests", actor, now(), {
        request_key: key,
        fingerprint,
        response: JSON.stringify(result),
      });
      return result;
    };
    return db.isTransaction ? execute() : transaction(db, execute);
  }
  function transition(actor, id, kind, body, key, session) {
    authorize(actor, "protocol.act");
    const [action, comment] = kind === "act" ? parseAction(body) : [kind, null];
    const task =
      kind === "act" ? one("SELECT * FROM wf_tasks WHERE id=?", id) : null;
    if (kind === "act") check(task, 404, "Task not found");
    const original = read(actor, task?.instance_id ?? id);
    check(within(actor, "protocol.act", original), 403, "Forbidden");
    // A module that checks its paper again sends it through its own door.
    if (kind === "resubmit" && ["RETURNED", "WITHDRAWN"].includes(original.status)) {
      const own = workflowResolvers[original.doc_type]?.resend;
      if (own && (db.isTransaction ? own(actor, original, key) : transaction(db, () => own(actor, original, key))))
        return describe(actor, read(actor, original.id));
    }
    const extra = review(deps, actor, original);
    const factor =
      action === "approve" &&
      current(original.id)?.id === id &&
      !one(
        "SELECT id FROM wf_requests WHERE company_id=? AND created_by=? AND request_key=?",
        actor.companyId,
        actor.userId,
        key ?? null,
      ) &&
      // Who may not decide the paper is told so below, not asked for a code.
      extra.asksCode() &&
      describe(actor, original).canAct.includes("approve")
        ? extra.verify(session)
        : null;
    return write(
      actor,
      key,
      [kind, id, action, comment, body?.lines, body?.conditions,...(body?.returnTo?[body.returnTo]:[])],
      () => {
        const before = read(actor, original.id),
          d = { ...before },
          pending = current(d.id);
        const p = describe(actor, d),
          at = now();
        if (kind === "act") {
          if((d.doc_type.startsWith("BUD_")||d.doc_type==="PLANT_SERVICE_BILL")&&action==="reject")check(comment,422,"Explain the rejection");
          check(pending?.id === id, 409, "Task already closed");
          if (!p.canAct.length) {
            check(d.submitted_by !== actor.userId, 403, "The maker does not check or approve their own paper");
            check(
              !history(d.id).some((h) => h.cycle === d.cycle && h.userId === actor.userId && h.action === "approve"),
              403,
              "One person takes one step only",
            );
          }
          workflowResolvers[d.doc_type]?.beforeAction?.(actor, d, pending, action,body);
          check(p.canAct.includes(action), 403, "Not eligible to act");
          if (factor) extra.save("wf_factor_checks", { used: 1 }, factor);
          if (action === "approve") extra.decide(body);
          extra.remarks();
        } else
          check(
            kind === "resubmit"
              ? p.canResubmit
              : kind === "withdraw" &&
                  (p.canWithdraw ||
                    (p.canResubmit && (JSON.parse(d.context).revision?.id||workflowResolvers[d.doc_type]?.withdrawReturned))),
            403,
            "Action not allowed",
          );
        run(
          "UPDATE wf_tasks SET action=?,comment=?,updated_by=?,updated_at=?,version=version+1 WHERE id=?",
          action,
          comment,
          actor.userId,
          at,
          // A paper that its maker took back has no open task.
          pending?.id ?? null,
        );
        if(action==="return"&&body.returnTo){
          const target=body.returnTo;
          check((d.doc_type.startsWith("BUD_")||d.doc_type.startsWith("PLAN_")||d.doc_type==="CTR_JMS")&&Number.isInteger(target)&&target>0&&target<pending.seq&&p.steps[target-1].state==="APPROVED",422,"Choose an earlier approved step");
          // Preserve the original evidence for steps before the chosen reviewer.
          const prior=p.steps.filter(x=>x.seq<target&&x.state==="APPROVED").map(x=>p.history.find(h=>h.seq===x.seq&&h.at===x.at&&h.by===x.by&&h.action==="approve"));
          check(prior.every(Boolean),409,"Review history unavailable");
          d.context=JSON.stringify({...JSON.parse(d.context),budgetCarry:prior});
          d.cycle++;
          d.status=advance(actor,d,target-1,at);
          review(deps,actor,d).capture();
        }else if (action === "return") {
          d.status = "RETURNED";
          insert("tasks", actor, at, {
            instance_id: d.id,
            cycle: d.cycle,
            seq: 0,
            role: d.maker_role_code,
            assignee: d.submitted_by,
          });
        } else if (action === "reject") d.status = "REJECTED";
        else if (action === "withdraw") d.status = "WITHDRAWN";
        else {
          if (action === "resubmit") {
            resubmissionContext(deps, actor, d);
            const refreshed=workflowResolvers[d.doc_type]?.resubmitContext?.(actor,d);
            if(refreshed)d.context=JSON.stringify({...JSON.parse(d.context),...refreshed});
            if(/^(BUD|PLAN)_/.test(d.doc_type)){
              const context=JSON.parse(d.context);
              delete context.budgetCarry;
              d.context=JSON.stringify(context);
            }
            // A returned document may have a revised, server-calculated value.
            // A changed work order may need a different chain for this cycle.
            const nextChain = workflowResolvers[d.doc_type]?.resubmitChain?.(actor,d);
            if (nextChain && nextChain !== d.doc_type) {
              const def = activeDefinition(actor.companyId,nextChain);
              check(def,409,"Approval chain unavailable");
              d.doc_type=nextChain;
              d.definition_id=def.id;
              run("UPDATE wf_instances SET doc_type=?,definition_id=? WHERE id=?",nextChain,def.id,d.id);
            }
            const revised = workflowResolvers[d.doc_type]?.resubmitAmount?.(actor, d);
            if (revised !== undefined) {
              check(Number.isSafeInteger(revised) && (revised > 0 || (revised === 0 && /^(CTR_SUB_BILL$|SITE_)/.test(d.doc_type))), 422, "Invalid amount");
              d.amount = revised;
              d.context = JSON.stringify({ ...JSON.parse(d.context), amount: revised });
            }
            d.cycle++;
            review(deps, actor, d).capture();
          }
          d.status = advance(actor, d, task?.seq ?? 0, at);
        }
        run(
          "UPDATE wf_instances SET amount=?,context=?,status=?,cycle=?,updated_by=?,updated_at=?,version=version+1 WHERE id=?",
          d.amount,
          d.context,
          d.status,
          d.cycle,
          actor.userId,
          at,
          d.id,
        );
        const signing = signatures(deps, actor);
        if (action !== "approve")
          signing.remove(d.id, { return: "Sent back", reject: "Rejected", withdraw: "Withdrawn", resubmit: "Sent again" }[action] ?? action);
        const result = record(
          actor,
          repo.instance(d.id),
          before,
          action,
          task,
          comment,
          at,
        );
        // Only the person's own act in their own session. A seed, a script or a system step has none.
        if (action === "approve" && session)
          signing.place(repo.instance(d.id), { seq: task.seq, role: task.role, designation: titleOf(repo.instance(d.id), actor.userId, p.steps[task.seq - 1]), at });
        return result;
      },
    );
  }
  function interact(actor, id, action, body, key, session) {
    const instance =
      action === "seen"
        ? id
        : one(
            "SELECT instance_id FROM " +
              (action === "answer" ? "wf_queries" : "wf_tasks") +
              " WHERE id=? AND company_id=?",
            id,
            actor.companyId,
          )?.instance_id;
    check(instance, 404, "Record not found");
    const d = read(actor, instance),
      p = describe(actor, d),
      r = review(deps, actor, d);
    if (action !== "answer")
      check(
        p.canAct.length && (action === "seen" || p.taskId === id),
        403,
        "Not eligible",
      );
    if (action === "factor") return r.factor(body.code, session);
    return write(actor, key, [action, id, body], () => {
      if (action === "seen") r.seen();
      else if (action === "query") r.ask(body, visible);
      else if (action === "answer") r.answer(id, body);
      else check(false);
      return describe(actor, d);
    });
  }
  function definitions(actor) {
    authorize(actor, "definition.manage");
    return all(
      "SELECT * FROM wf_definitions WHERE deleted_at IS NULL AND (company_id IS NULL OR company_id=?) ORDER BY chain,revision",
      actor.companyId,
    ).map((d) => ({
      ...d,
      active: Number(activeDefinition(actor.companyId, d.chain)?.id === d.id),
      steps: JSON.parse(d.steps),
    }));
  }
  function activate(actor, id, key) {
    authorize(actor, "definition.manage");
    check(
      actor.roles.some((r) => r.code === "SYSADM" && r.projectId === null),
      403,
      "Company administrator required",
    );
    return write(actor, key, ["activate", id], () => {
      const def = definitions(actor).find((row) => row.id === id);
      check(def, 404, "Definition not found");
      const before = activeDefinition(actor.companyId, def.chain);
      const at = now();
      const override = one(
        "SELECT id FROM wf_activations WHERE company_id=? AND chain=?",
        actor.companyId,
        def.chain,
      );
      if (override)
        run(
          "UPDATE wf_activations SET definition_id=?,updated_at=?,updated_by=?,deleted_at=NULL,version=version+1 WHERE id=?",
          id,
          at,
          actor.userId,
          override.id,
        );
      else
        insert("activations", actor, at, {
          chain: def.chain,
          definition_id: id,
        });
      const after = { ...def, active: 1 };
      writeAudit(
        db,
        actor.companyId,
        "wf_activations",
        def.chain,
        before ?? null,
        after,
        actor.userId,
      );
      return after;
    });
  }
  return {
    canRead: (actor, record) => isEnabled(db,"ff.workflow.protocol",config.mode,actor.companyId) && visible(actor,record),
    interact,
    idempotent: write,
    submit,
    transition,
    protocol,
    deciders,
    describe: (actor, id) => describe(actor, read(actor, id)),
    // Only simple project workflows with a batch visibility check opt in.
    waitingForPage(actor, ids) {
      authorize(actor);
      const groups = repo.pageTasks(actor.companyId, ids, now());
      const docs = ids.map((id) => {
        const doc = groups.get(id)?.[0];
        check(doc, 404, "Document not found");
        const resolver = workflowResolvers[doc.doc_type];
        check(resolver?.canViewPage && !resolver.companyWide && !resolver.places &&
          !JSON.parse(doc.context).revision &&
          can(actor, "workflow.protocol.view", { projectId: doc.project_id }), 403, "Forbidden");
        return doc;
      });
      for (const [type, page] of Map.groupBy(docs, (doc) => doc.doc_type))
        check(workflowResolvers[type].canViewPage(actor, page), 403, "Forbidden");
      const pending = new Map();
      for (const doc of docs) {
        if (doc.seq == null) continue;
        const users = new Map();
        for (const row of groups.get(doc.id))
          if (row.userId) users.set(row.userId, row.userName);
        const names = [...users.values()];
        if (doc.roles?.includes(",")) names.sort((a, b) => a.localeCompare(b));
        pending.set(doc.id, doc.seq
          ? { step: JSON.parse(doc.definitions)[doc.seq - 1].label, names }
          : { step: "Maker", names: [doc.maker_name] });
      }
      return pending;
    },
    // For a service that names who decides a paper, to a person who may not
    // open it. Never answer a request with more than these names.
    waitingNames(actor, docType, docId) {
      const row = one(
          "SELECT id FROM wf_instances WHERE company_id=? AND doc_type=? AND doc_id=? AND status='SUBMITTED' AND deleted_at IS NULL",
          actor.companyId,
          docType,
          docId,
        ),
        d = row && repo.instance(row.id),
        task = d && current(d.id);
      return task ? repo.candidates(d, task, now()).map((u) => u.name) : [];
    },
    // The words that stop an action until a paper is decided. As above: never
    // answer a request with more than these words.
    blocked: (actor, id) => describe(actor, repo.instance(id), true).blocked ?? null,
    mine,
    homeItems: (actor, status, projectId) =>
      collect(actor, { status, projectId }).rows.map(summary(actor)),
    signoff,
    definitions,
    activate,
  };
}
