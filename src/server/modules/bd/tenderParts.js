import { can } from "../../platform/authz/index.js";
import { tenderFlag as flag, tenderView as view } from "../../../shared/bd.js";
import {
  documentKinds,
  eligibilityRows,
  liveStages,
  taskAreas,
  tenderDataPath,
} from "../../../shared/tenders.js";
import { check } from "../eng/validators.js";
import { isEnabled } from "../core/flags.js";
import { files } from "../core/files/service.js";
import { editions } from "../mdm/books.js";
import { atomic, instant, store, today } from "../updates/store.js";
import { openTender, seesTender } from "./access.js";
import {
  amount,
  choice,
  day,
  inOrder,
  member,
  moment,
  note,
  orNull,
  text,
  whole,
} from "./fields.js";
// What a tender collects while we work on it: the team and its tasks, what the
// NIT asks of us, corrigenda, queries, documents, the schedules and the BOQ.
const edit = "bd.tender.edit";
// Refused or taken back, a tender is closed at any stage.
export const isLive = (tender) =>
  liveStages.includes(tender.stage) &&
  !["REJECTED", "WITHDRAWN"].includes(tender.state);
const forWork = (deps, a, id, right = edit) => {
  const g = openTender(deps, a, id, right);
  check(isLive(g.tender), 409, "The tender is closed");
  return g;
};
const rowsOf = (s, table, tender) =>
  s.all(
    `SELECT * FROM ${table} WHERE company_id=? AND tender_id=? AND deleted_at IS NULL`,
    s.c,
    tender,
  );
const next = (s, table, column, tender) =>
  s.one(
    `SELECT coalesce(max(${column}),0)+1 AS n FROM ${table} WHERE company_id=? AND tender_id=?`,
    s.c,
    tender,
  ).n;
export function addMember(deps, a, id, b) {
  const { s, tender } = forWork(deps, a, id),
    person = member(s, b?.userId),
    old = s.one(
      "SELECT * FROM tdr_team WHERE company_id=? AND tender_id=? AND user_id=?",
      s.c,
      tender.id,
      person.userId,
    );
  check(!old || old.deleted_at, 409, "This person is on the team");
  return {
    id: s.save(
      "tdr_team",
      {
        tender_id: tender.id,
        user_id: person.userId,
        duty: note(b.duty),
        deleted_at: null,
      },
      old ?? null,
    ),
  };
}
const taskItem = (id) => "BD-TASK-" + id;
export function addTask(deps, a, id, b) {
  const { s, tender } = forWork(deps, a, id),
    person = member(s, b?.assigneeId),
    fields = {
      tender_id: tender.id,
      area: choice(taskAreas, b.area ?? "OTHER", "Choose the kind of task"),
      title: text(b.title, "Enter the task"),
      assignee_id: person.userId,
      due_at: day(b.dueOn),
    };
  check(
    person.userId === tender.owner_id ||
      person.userId === tender.created_by ||
      can(person, "bd.tender.manage") ||
      rowsOf(s, "tdr_team", tender.id).some((m) => m.user_id === person.userId),
    422,
    "Add the person to the team first",
  );
  return atomic(deps.db, () => {
    const task = s.save("tdr_team_tasks", fields);
    // It stands on the My Work of the person too. A tender is filed under one
    // project, and only a person of that project has a list for it.
    if (
      ["ui.home.view", view].every((right) =>
        can(person, right, { projectId: tender.filed_under }),
      )
    )
      s.assign(
        taskItem(task),
        person.userId,
        tender.filed_under,
        "bd",
        fields.title,
        tender.reference + " · " + tender.name_of_work,
        fields.due_at,
        tenderDataPath + "?id=" + tender.id,
        view,
      );
    return { id: task };
  });
}
// The person who has the task closes it, or whoever runs the tender.
export function finishTask(deps, a, id, task) {
  const { s, tender } = openTender(deps, a, id),
    row = s.find("tdr_team_tasks", task);
  check(row?.tender_id === tender.id, 404, "Task not found");
  check(
    row.assignee_id === a.userId || can(a, edit),
    403,
    "This task belongs to another person",
  );
  check(!row.done_at, 409, "The task is done already");
  return atomic(deps.db, () => {
    s.save("tdr_team_tasks", { done_at: instant(deps) }, row);
    s.finish(taskItem(row.id));
    return { id: row.id, done: true };
  });
}
// Turnover x years x factor of the NIT, less the work we still have to do.
export const capacityOf = ({
  turnoverPaise,
  yearsMilli,
  factorMilli,
  balancePaise,
}) =>
  Math.round(
    (Math.round((turnoverPaise * yearsMilli) / 1000) * factorMilli) / 1000,
  ) - balancePaise;
function readCapacity(v) {
  const inputs = {
    turnoverPaise: amount(v?.turnoverPaise, "Check the turnover"),
    yearsMilli: whole(v.yearsMilli, "Check the years", 1, 100000),
    factorMilli: whole(v.factorMilli, "Check the factor", 1, 100000),
    balancePaise: amount(v.balancePaise, "Check the balance work"),
  };
  const ours = capacityOf(inputs);
  // A whole number of paise at every step.
  check(
    [
      inputs.turnoverPaise * inputs.yearsMilli,
      (inputs.turnoverPaise * inputs.yearsMilli * inputs.factorMilli) / 1000,
    ].every((n) => n <= Number.MAX_SAFE_INTEGER),
    422,
    "Check the turnover",
  );
  return { inputs, ours };
}
export function checkEligibility(deps, a, id, code, b) {
  const { s, tender } = forWork(deps, a, id);
  choice(eligibilityRows, code, "Choose what is checked");
  const row = rowsOf(s, "tdr_eligibility", tender.id).find(
      (r) => r.code === code,
    ),
    credential = b?.credentialId
      ? s.find("tdr_credentials", b.credentialId)
      : null;
  check(row, 404, "Choose what is checked");
  check(
    !b?.credentialId || credential?.state === "APPROVED",
    422,
    "Choose an approved credential",
  );
  const fields = {
    requirement: note(b?.requirement) ?? row.requirement,
    required_paise: orNull(amount, b?.requiredPaise),
    nit_page: note(b?.nitPage),
    credential_id: credential?.id ?? null,
    waived_reason: null,
    inputs: null,
    ours: note(b?.ours),
    ours_paise: orNull(amount, b?.oursPaise),
  };
  return atomic(deps.db, () => {
    if (code === "BID_CAPACITY" && !b?.waivedReason) {
      // The service works it out: nobody types that we pass.
      const { inputs, ours } = readCapacity(b?.capacity),
        needed =
          fields.required_paise ??
          tender.capacity_needed_paise ??
          tender.estimated_paise;
      check(needed != null, 422, "Enter the capacity the NIT asks for");
      Object.assign(fields, {
        required_paise: needed,
        inputs: JSON.stringify(inputs),
        ours_paise: Math.max(0, ours),
        met: ours >= needed ? "YES" : "NO",
      });
      s.save("tdr_tenders", { capacity_paise: ours }, tender);
    } else if (b?.waivedReason)
      Object.assign(fields, {
        met: "CHECK",
        waived_reason: text(b.waivedReason, "Say why it does not apply"),
      });
    else {
      check(["YES", "NO", "CHECK"].includes(b?.met), 422, "Say yes or no");
      fields.met = b.met;
    }
    s.save("tdr_eligibility", fields, row);
    return { id: row.id, met: fields.met };
  });
}
const datesOf = {
  prebidAt: "prebid_at",
  submissionAt: "submission_at",
  openingAt: "opening_at",
};
// A corrigendum counts from the moment it is entered: a date that moved is in
// the tender at once, with the older one in the log.
export function addAddendum(deps, a, id, b) {
  const { s, tender } = forWork(deps, a, id);
  check(
    !["SUBMITTED", "OPENED"].includes(tender.stage),
    409,
    "The bid is submitted already",
  );
  const moved = b?.dates ?? {};
  check(
    typeof moved === "object" &&
      Object.keys(moved).every((k) => Object.hasOwn(datesOf, k)),
    422,
    "Check the dates",
  );
  const dates = Object.fromEntries(
      Object.entries(moved).map(([k, v]) => [datesOf[k], moment(v)]),
    ),
    affects = [
      ...new Set([
        ...(b?.affectsDocuments ? ["DOCUMENTS"] : []),
        ...(Object.keys(dates).length ? ["DATES"] : []),
      ]),
    ],
    fields = {
      tender_id: tender.id,
      issued_on: day(b?.issuedOn),
      title: text(b.title, "Enter what the corrigendum says", 300),
      summary: note(b.summary),
      impact: JSON.stringify({ affects }),
    };
  check(fields.issued_on <= today(deps), 422, "Check the date");
  inOrder({ ...tender, ...dates });
  return atomic(deps.db, () => {
    const number =
        "Corrigendum " +
        (s.one(
          "SELECT count(*) n FROM tdr_addenda WHERE company_id=? AND tender_id=?",
          s.c,
          tender.id,
        ).n +
          1),
      addendum = s.save("tdr_addenda", { ...fields, number });
    if (Object.keys(dates).length) {
      for (const [field, value] of Object.entries(dates))
        if (tender[field] !== value)
          s.save("tdr_date_log", {
            tender_id: tender.id,
            field,
            old_value: tender[field],
            new_value: value,
            addendum_id: addendum,
            reason: number + ": " + fields.title,
          });
      s.save("tdr_tenders", dates, tender);
    }
    return { id: addendum, number };
  });
}
export function acknowledgeAddendum(deps, a, id, addendum) {
  const { s, tender } = forWork(deps, a, id),
    row = s.find("tdr_addenda", addendum);
  check(row?.tender_id === tender.id, 404, "Corrigendum not found");
  check(!row.acknowledged_at, 409, "The corrigendum is taken in already");
  s.save(
    "tdr_addenda",
    { acknowledged_at: instant(deps), acknowledged_by: a.userId },
    row,
  );
  return { id: row.id };
}
export function addQuery(deps, a, id, b) {
  const { s, tender } = forWork(deps, a, id),
    fields = {
      tender_id: tender.id,
      clause: note(b?.clause),
      question: text(b?.question, "Enter the question", 1000),
    };
  return atomic(deps.db, () => {
    const number = next(s, "tdr_queries", "number", tender.id);
    return { id: s.save("tdr_queries", { ...fields, number }), number };
  });
}
export function sendQuery(deps, a, id, query, b) {
  const { s, tender } = forWork(deps, a, id),
    row = s.find("tdr_queries", query);
  check(row?.tender_id === tender.id, 404, "Query not found");
  check(row.state === "DRAFT", 409, "The query is sent already");
  const asked = day(b?.askedOn ?? today(deps)),
    replyBy = orNull(day, b?.replyBy);
  check(
    asked <= today(deps) && (!replyBy || replyBy >= asked),
    422,
    "Check the date",
  );
  s.save(
    "tdr_queries",
    { state: "SENT", asked_on: asked, reply_by: replyBy },
    row,
  );
  return { id: row.id, state: "SENT" };
}
export function answerQuery(deps, a, id, query, b) {
  const { s, tender } = forWork(deps, a, id),
    row = s.find("tdr_queries", query);
  check(row?.tender_id === tender.id, 404, "Query not found");
  check(row.state === "SENT", 409, "Send the query first");
  const answered = day(b?.answeredOn ?? today(deps));
  check(
    answered >= row.asked_on && answered <= today(deps),
    422,
    "Check the date",
  );
  s.save(
    "tdr_queries",
    {
      state: "ANSWERED",
      answer: text(b?.answer, "Enter the answer", 2000),
      answered_on: answered,
    },
    row,
  );
  return { id: row.id, state: "ANSWERED" };
}
// The register of documents. A file goes through the one file service, and its
// link writes the line of the register, whichever page it came from.
export function addDocument(deps, a, id, b, key) {
  const { s, tender } = forWork(deps, a, id),
    fields = readDocument(b);
  return atomic(deps.db, () => {
    if (!b.fileId)
      return {
        id: s.save("tdr_documents", { ...fields, tender_id: tender.id }),
      };
    files(deps).attach(
      a,
      {
        entityType: "tdr_tenders",
        entityId: tender.id,
        fileId: b.fileId,
        kind: fields.kind,
        caption: fields.title,
        datedOn: fields.dated_on,
      },
      key + ":file",
    );
    return {
      id: s.one(
        "SELECT id FROM tdr_documents WHERE company_id=? AND file_id=?",
        s.c,
        b.fileId,
      ).id,
    };
  });
}
const readDocument = (b) => ({
  kind: choice(documentKinds, b?.kind, "Choose the kind of document"),
  title: text(b.title, "Enter the name of the document"),
  dated_on: orNull(day, b.datedOn),
});
export const fileRule = (deps) => (a, id) => {
  const s = store(deps, a),
    tender = s.find("tdr_tenders", id),
    seen =
      !!tender &&
      isEnabled(deps.db, flag, deps.config.mode, a.companyId) &&
      can(a, view) &&
      seesTender(s, a, id);
  return {
    projectId: tender?.filed_under ?? null,
    canView: seen,
    canAttach: seen && can(a, edit) && isLive(tender),
    attachmentKinds: Object.keys(documentKinds),
    // The register names each file, so a file is not taken out below it.
    canRemove: false,
    onAttach: (kind, link, input) =>
      s.save("tdr_documents", {
        ...readDocument({ kind, title: link.caption, datedOn: input.datedOn }),
        tender_id: id,
        file_id: link.file_id,
      }),
  };
};
// Schedules and quantities stand still once the bid is being made.
const pricing = (tender) =>
  check(
    ["OPEN", "GO_NO_GO", "COSTING"].includes(tender.stage),
    409,
    "The bid is with the approvers",
  );
// The schedules the tender is priced from and compared with. The list is saved
// as a whole. A price comes only from an edition that was released.
export function saveSchedules(deps, a, id, b, right = edit) {
  const { s, tender } = forWork(deps, a, id, right),
    known = editions(s),
    list = b?.schedules;
  check(Array.isArray(list) && list.length <= 20, 422, "Choose the schedules");
  pricing(tender);
  const rows = list.map((x, i) => {
    const useAs = x?.useAs ?? "PRICE",
      own = note(x?.ownPlace);
    check(["PRICE", "COMPARE"].includes(useAs), 422, "Choose the schedules");
    const book = own
      ? null
      : known.find((k) => k.code === x?.code && k.year_label === x.year);
    check(own || book, 422, "Choose the edition");
    check(
      own ||
        useAs === "COMPARE" ||
        ["APPROVED", "SUPERSEDED"].includes(book.state),
      422,
      "A tender is priced from a released edition only",
    );
    return {
      tender_id: tender.id,
      position: i + 1,
      use_as: useAs,
      book_id: book?.id ?? null,
      own_place: own,
      index_milli: orNull(
        whole,
        x.indexMilli,
        "Check the cost index",
        1,
        1000000,
      ),
      index_place: note(x.indexPlace),
    };
  });
  const names = rows.map((r) => r.book_id ?? r.own_place);
  check(new Set(names).size === names.length, 422, "A schedule is there twice");
  const priced = rows.filter((r) => r.use_as === "PRICE").map((r) => r.book_id);
  check(
    s
      .all(
        "SELECT DISTINCT i.book_id FROM tdr_boq_items q JOIN ra_sor_items i ON i.id=q.sor_item_id WHERE q.company_id=? AND q.tender_id=? AND q.deleted_at IS NULL",
        s.c,
        tender.id,
      )
      .every((r) => priced.includes(r.book_id)),
    409,
    "The BOQ takes its rates from a schedule that is not on the list",
  );
  return atomic(deps.db, () => {
    const main = rows.find((r) => r.use_as === "PRICE" && r.book_id);
    for (const old of rowsOf(s, "tdr_schedules", tender.id))
      s.save("tdr_schedules", { deleted_at: instant(deps) }, old);
    for (const row of rows) s.save("tdr_schedules", row);
    // The first released edition is the one the NIT names.
    s.save("tdr_tenders", { schedule_book_id: main?.book_id ?? null }, tender);
    return { count: rows.length };
  });
}
// The bill of quantities. An item that stands in a schedule of the tender takes
// its words, its unit and its rate from there. A heading is no item.
export function saveBoq(deps, a, id, b) {
  const { s, tender } = forWork(deps, a, id),
    list = b?.items;
  pricing(tender);
  check(
    Array.isArray(list) && list.length > 0 && list.length <= 5000,
    422,
    "Enter 1 to 5,000 items",
  );
  const works = JSON.parse(tender.disciplines),
    schedule = new Map(
      s
        .all(
          `SELECT i.id,i.code,i.full_description,i.unit,b.code AS book,b.year_label AS year,b.discipline FROM ra_sor_items i JOIN ra_sor_books b ON b.id=i.book_id
           JOIN tdr_schedules t ON t.book_id=b.id AND t.tender_id=? AND t.use_as='PRICE' AND t.deleted_at IS NULL WHERE i.company_id=? AND i.rate_kind<>'NOT_PRICED' AND i.is_deleted_in_edition=0 AND i.deleted_at IS NULL`,
          tender.id,
          s.c,
        )
        .map((r) => [[r.book, r.year, r.code].join("|"), r]),
    ),
    rows = list.map((x, i) => {
      const line = "Check row " + (i + 1) + " of the BOQ",
        from = x?.book
          ? schedule.get([x.book, x.year, x.code].join("|"))
          : null;
      check(!x?.book || from, 422, line);
      const discipline = from?.discipline ?? x?.discipline;
      check(works.includes(discipline), 422, line);
      return {
        tender_id: tender.id,
        position: i + 1,
        discipline,
        part: text(x?.part, line),
        code: text(x.code, line, 40),
        description: from?.full_description ?? text(x.description, line, 4000),
        unit: from?.unit ?? text(x.unit, line, 20),
        quantity_milli: whole(x.quantityMilli, line, 1, 1e12),
        sor_item_id: from?.id ?? null,
      };
    });
  return atomic(deps.db, () => {
    for (const old of rowsOf(s, "tdr_boq_items", tender.id))
      s.save("tdr_boq_items", { deleted_at: instant(deps) }, old);
    for (const row of rows) s.save("tdr_boq_items", row);
    return { count: rows.length };
  });
}
const post = (path, run, status = 201) => [
  "post",
  "/bd/tenders/:id/" + path,
  edit,
  (d, a, r, key) => run(d, a, r, key),
  status,
];
export const partRoutes = [
  post("team", (d, a, r) => addMember(d, a, r.params.id, r.body)),
  post("tasks", (d, a, r) => addTask(d, a, r.params.id, r.body)),
  // Whoever has the task sees the tender and closes it.
  [
    "post",
    "/bd/tenders/:id/tasks/:task/done",
    view,
    (d, a, r) => finishTask(d, a, r.params.id, r.params.task),
  ],
  [
    "put",
    "/bd/tenders/:id/eligibility/:code",
    edit,
    (d, a, r) => checkEligibility(d, a, r.params.id, r.params.code, r.body),
  ],
  post("addenda", (d, a, r) => addAddendum(d, a, r.params.id, r.body)),
  post(
    "addenda/:addendum/acknowledge",
    (d, a, r) => acknowledgeAddendum(d, a, r.params.id, r.params.addendum),
    200,
  ),
  post("queries", (d, a, r) => addQuery(d, a, r.params.id, r.body)),
  post(
    "queries/:query/send",
    (d, a, r) => sendQuery(d, a, r.params.id, r.params.query, r.body),
    200,
  ),
  post(
    "queries/:query/answer",
    (d, a, r) => answerQuery(d, a, r.params.id, r.params.query, r.body),
    200,
  ),
  post("documents", (d, a, r, key) =>
    addDocument(d, a, r.params.id, r.body, key),
  ),
  [
    "put",
    "/bd/tenders/:id/schedules",
    edit,
    (d, a, r) => saveSchedules(d, a, r.params.id, r.body),
  ],
  [
    "put",
    "/bd/tenders/:id/boq",
    edit,
    (d, a, r) => saveBoq(d, a, r.params.id, r.body),
  ],
];
