import { randomUUID } from "node:crypto";
import { can } from "../../../platform/authz/index.js";
import { workflow } from "../../../platform/workflow/service.js";
import { check } from "../../eng/validators.js";
import { instant, store, today } from "../../updates/store.js";
import {
  catalog,
  enabled,
  validateWord,
  liveChanges,
  wordVersion,
  roomFor,
} from "./catalog.js";
const changes = "core_word_changes",
  reviews = "core_word_reviews",
  editors = "core_word_editors";
const defaults = {
  words_second_person: 1,
  words_suggest: 1,
  words_new_word_note: 0,
};
export function wording(deps, actor) {
  check(actor?.userId, 401, "Sign in required");
  const { db } = deps;
  const { c, me, one, all, save, find, person, assign, finish } = store(
    deps,
    actor,
  );
  check(enabled(deps, c), 404, "Word changes disabled");
  const access = (action = "view") =>
    check(can(actor, "core.words." + action), 403, "Access denied");
  const options = () =>
    one("SELECT * FROM core_word_options WHERE company_id=?", c) ?? defaults;
  const named = (lang, authority) =>
    one(
      "SELECT * FROM core_word_editors WHERE company_id=? AND language=? AND authority=? AND deleted_at IS NULL",
      c,
      lang,
      authority,
    );
  function requirePerson(lang, authority) {
    check(["te", "hi"].includes(lang), 422, "Only Telugu and Hindi can change");
    access(authority);
    check(
      named(lang, authority)?.person === me,
      403,
      "Not assigned for this language",
    );
  }
  const latest = (id, lang) =>
    one(
      "SELECT * FROM core_word_changes WHERE company_id=? AND word_id=? AND language=? AND revision IS NOT NULL AND deleted_at IS NULL ORDER BY revision DESC LIMIT 1",
      c,
      id,
      lang,
    );
  function current(id, lang) {
    const word = catalog.get(id);
    check(
      word && word.kind !== "never_translated",
      422,
      "Unknown or protected word",
    );
    check(["te", "hi"].includes(lang), 422, "Only Telugu and Hindi can change");
    const row = latest(id, lang);
    return {
      word,
      text: row
        ? row.state === "Undone"
          ? row.old_text
          : row.new_text
        : word[lang],
      short: row
        ? row.state === "Undone"
          ? row.old_short
          : row.new_short
        : word[lang + "_short"] || "",
    };
  }
  function configure(body) {
    check(
      can(actor, "core.company.manage"),
      403,
      "System Administrator required",
    );
    if (body.authority) {
      const { authority, language, login } = body;
      check(
        ["te", "hi"].includes(language) &&
          ["edit", "approve"].includes(authority),
        422,
        "Select a language and responsibility",
      );
      const user = one(
        "SELECT id FROM iam_users WHERE company_id=? AND login=? AND deleted_at IS NULL",
        c,
        String(login),
      );
      check(
        user && can(person(user.id), "core.words.view"),
        422,
        "Choose an eligible account",
      );
      check(
        named(language, authority === "edit" ? "approve" : "edit")?.person !==
          user.id,
        422,
        "Choose a different approver",
      );
      const before = named(language, authority);
      if (before?.person === user.id) return before;
      if (authority === "approve")
        check(
          !one(
            "SELECT 1 FROM core_word_changes WHERE company_id=? AND language=? AND state='Waiting'",
            c,
            language,
          ),
          409,
          "Decide pending words before reassignment",
        );
      save(editors, { authority, language, person: user.id }, before);
      return named(language, authority);
    }
    const fields = {};
    for (const key of Object.keys(defaults))
      if (Object.hasOwn(body, key)) {
        check(typeof body[key] === "boolean", 422, "Use on or off");
        fields[key] = Number(body[key]);
      }
    check(Object.keys(fields).length, 422, "Choose a setting");
    const before = options();
    save("core_word_options", fields, before.id ? before : null);
    return options();
  }
  function review(id, b, importKey = null) {
    access();
    const { language, answer } = b;
    const { text, short } = current(id, language);
    check(["Right", "Choice"].includes(answer), 422, "Choose Right or Choice");
    check(text === b.textSeen, 409, "Wording has changed");
    const reviewer = importKey ? b.reviewer : actor.name;
    check(
      typeof reviewer === "string" && reviewer.trim() && reviewer.length <= 160,
      422,
      "Name the reviewer",
    );
    const key = save(reviews, {
      word_id: id,
      language,
      answer,
      reviewed_by: reviewer,
      reviewed_at: instant(deps),
      text_seen: text,
      short_seen: short,
      import_key: importKey,
    });
    return find(reviews, key);
  }
  function publish(row) {
    const { text, short } = current(row.word_id, row.language);
    check(
      row.old_text === text && row.old_short === short,
      409,
      "Wording has changed",
    );
    save(
      changes,
      {
        state: "Live",
        approved_by: me,
        live_from: instant(deps),
        revision: wordVersion(db, c) + 1,
      },
      row,
    );
  }
  function propose(id, b, suggestion = false, importKey = null) {
    const { language, reason = "", short = "" } = b;
    const { word, text, short: previous } = current(id, language);
    const settings = options();
    if (suggestion) {
      check(settings.words_suggest, 403, "Suggestions disabled");
      check(
        !one(
          "SELECT id FROM core_word_changes WHERE company_id=? AND word_id=? AND language=? AND suggested_by=? AND state='Suggested'",
          c,
          id,
          language,
          me,
        ),
        409,
        "You already suggested a change",
      );
      check(
        one(
          "SELECT count(*) n FROM core_word_changes w WHERE company_id=? AND created_by=? AND state IN ('Suggested','Not taken') AND date(created_at,'+330 minutes')=? AND NOT EXISTS (SELECT 1 FROM wf_instances i WHERE i.company_id=w.company_id AND i.doc_type='WORD_CHANGE' AND i.doc_id=w.id)",
          c,
          me,
          today(deps),
        ).n < 50,
        429,
        "Daily limit reached",
      );
    } else {
      requirePerson(language, "edit");
      check(
        !one(
          "SELECT id FROM core_word_changes WHERE company_id=? AND word_id=? AND language=? AND state='Waiting'",
          c,
          id,
          language,
        ),
        409,
        "A change is waiting",
      );
    }
    const source =
      b.suggestionId && !suggestion ? find(changes, b.suggestionId) : null;
    if (b.suggestionId)
      check(
        source?.state === "Suggested" &&
          source.language === language &&
          source.word_id === id,
        409,
        "Suggestion unavailable",
      );
    const value = b.text ?? source?.new_text;
    const result = validateWord(word, language, value, short, reason);
    check(
      typeof short === "string" && (value !== text || short !== previous),
      422,
      "Enter different wording",
    );
    if (b.textSeen !== undefined)
      check(b.textSeen === text, 409, "Wording has changed");
    const key = save(changes, {
      kind: word.kind,
      word_id: id,
      language,
      reason,
      old_text: text,
      new_text: value,
      old_short: previous,
      new_short: short,
      release_text: word[language],
      suggested_by: source?.suggested_by ?? me,
      source_id: source?.id ?? null,
      state: suggestion ? "Suggested" : "Waiting",
      import_key: importKey,
    });
    const row = find(changes, key);
    if (source)
      save(
        changes,
        { state: "Not taken", decision_reason: "Included in " + key },
        source,
      );
    if (!suggestion) {
      if (settings.words_second_person || importKey) {
        const approver = named(language, "approve")?.person;
        check(
          approver && approver !== me,
          422,
          "Name a second person for this language",
        );
        const projectId =
          actor.roles.find((r) => r.projectId)?.projectId ??
          one(
            "SELECT code FROM proj_projects WHERE company_id=? AND deleted_at IS NULL ORDER BY code LIMIT 1",
            c,
          )?.code ??
          "COMPANY";
        workflow(deps).submit(
          actor,
          {
            docType: "WORD_CHANGE",
            docId: key,
            docNo: "WORD-" + key,
            amount: 0,
            projectId,
          },
          randomUUID(),
        );
        assign(
          "WORD-" + key,
          approver,
          projectId,
          "core",
          "Word waiting for approval",
          word.en,
          today(deps),
          "/settings/words?word=" + encodeURIComponent(id),
          "core.words.approve",
        );
      } else publish(row);
    }
    return { ...find(changes, key), ...result };
  }
  function decide(id, action, b, session) {
    const row = find(changes, id);
    check(row, 404, "Change not found");
    if (row.state === "Suggested" && action === "not-taken") {
      requirePerson(row.language, "edit");
      save(
        changes,
        { state: "Not taken", decision_reason: String(b.reason ?? "") },
        row,
      );
    } else if (action === "undo") {
      requirePerson(
        row.language,
        can(actor, "core.words.approve") &&
          named(row.language, "approve")?.person === me
          ? "approve"
          : "edit",
      );
      check(
        row.state === "Live" && latest(row.word_id, row.language)?.id === id,
        409,
        "Only the current correction can be undone",
      );
      save(
        changes,
        {
          state: "Undone",
          undone_by: me,
          revision: wordVersion(db, c) + 1,
          pulled_at: null,
        },
        row,
      );
    } else {
      requirePerson(row.language, "approve");
      check(row.created_by !== me, 403, "A second person must approve");
      check(row.state === "Waiting", 409, "Already decided");
      const task = one(
        "SELECT t.id FROM wf_instances w JOIN wf_tasks t ON t.instance_id=w.id WHERE w.company_id=? AND w.doc_type='WORD_CHANGE' AND w.doc_id=? AND t.action IS NULL",
        c,
        id,
      );
      check(task, 409, "No pending task");
      workflow(deps).transition(
        actor,
        task.id,
        "act",
        {
          action: action === "approve" ? "approve" : "reject",
          comment: b.reason ?? "",
        },
        randomUUID(),
        session,
      );
    }
    return find(changes, id);
  }
  function detail(id) {
    access();
    const word = catalog.get(id);
    check(word, 404, "Word not found");
    const history = all(
      "SELECT * FROM core_word_changes WHERE company_id=? AND word_id=? ORDER BY created_at DESC,version DESC LIMIT 100",
      c,
      id,
    );
    const evidence = all(
      "SELECT * FROM core_word_reviews WHERE company_id=? AND word_id=? ORDER BY reviewed_at DESC LIMIT 100",
      c,
      id,
    );
    const values = {};
    if (word.kind !== "never_translated")
      for (const lang of ["te", "hi"]) {
        const { text, short } = current(id, lang);
        values[lang] = {
          text,
          short,
          checked: evidence.some(
            (r) =>
              r.language === lang &&
              r.text_seen === text &&
              r.short_seen === short,
          ),
        };
      }
    return { word, values, room: roomFor(id), history, reviews: evidence };
  }
  return {
    configure,
    review,
    propose,
    decide,
    detail,
    current,
    requirePerson,
    named,
    publish,
    options,
    access,
    finish,
    live: (since) => ({
      ...liveChanges(db, c, since),
      suggest: !!options().words_suggest,
      note: !!options().words_new_word_note,
    }),
  };
}
export function withWords(deps) {
  const { db } = deps;
  const change = (d) =>
    db
      .prepare("SELECT * FROM core_word_changes WHERE company_id=? AND id=?")
      .get(d.company_id, d.doc_id);
  const resolver = {
    chain: "WORD_CHANGE",
    companyWide: true,
    canView: (a, id) =>
      enabled(deps, a.companyId) &&
      can(a, "core.words.view") &&
      !!change({ company_id: a.companyId, doc_id: id }),
    assignee: (d) =>
      db
        .prepare(
          "SELECT person FROM core_word_editors WHERE company_id=? AND authority='approve' AND language=? AND deleted_at IS NULL",
        )
        .get(d.company_id, change(d).language)?.person,
    beforeAction(a, d, task, action) {
      const row = change(d);
      wording(deps, a).requirePerson(row.language, "approve");
      check(
        row.created_by !== a.userId && task.assignee === a.userId,
        403,
        "A second person must approve",
      );
      check(
        ["approve", "reject"].includes(action),
        422,
        "Approve or decline the wording",
      );
    },
    onDecision(a, d) {
      const row = change(d),
        service = wording(deps, a);
      if (d.status === "APPROVED") service.publish(row);
      else if (["REJECTED", "WITHDRAWN"].includes(d.status)) {
        const { save, one } = store(deps, a);
        save(
          changes,
          {
            state: "Not taken",
            decision_reason:
              one(
                "SELECT comment FROM wf_tasks WHERE instance_id=? AND action IS NOT NULL ORDER BY updated_at DESC LIMIT 1",
                d.id,
              )?.comment ?? "",
          },
          row,
        );
      } else return;
      service.finish("WORD-" + row.id);
    },
  };
  return {
    ...deps,
    workflowResolvers: { ...deps.workflowResolvers, WORD_CHANGE: resolver },
  };
}
