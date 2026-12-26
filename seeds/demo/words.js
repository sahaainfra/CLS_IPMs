import { identity } from "../../src/server/platform/authz/index.js";
import {
  wording,
  withWords,
} from "../../src/server/modules/core/wording/service.js";
import { catalog } from "../../src/server/modules/core/wording/catalog.js";

export function seedWords(db, config) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  if (
    db
      .prepare("SELECT 1 FROM core_word_editors WHERE company_id='CLS' LIMIT 1")
      .get()
  )
    return;
  const deps = withWords({ db, config });
  function service(login) {
    const actor = identity(
      db,
      db
        .prepare("SELECT * FROM iam_users WHERE company_id='CLS' AND login=?")
        .get(login),
    );
    return wording(deps, actor);
  }
  const admin = service("sridhar.v");
  for (const [authority, login] of [
    ["edit", "admin.cls"],
    ["approve", "it.admin"],
  ])
    admin.configure({ authority, login, language: "te" });
  const editor = service("admin.cls"),
    approver = service("it.admin");
  const clerk = editor.propose("site_clerk", { language: "te", text: "గుమస్తా" });
  approver.decide(clerk.id, "approve", {});
  approver.decide(clerk.id, "undo", {});
  const machine = editor.propose("machinery", {
    language: "te",
    text: "యంత్రాలు",
    reason: "Review this alternative with the site team",
  });
  approver.decide(machine.id, "not-taken", { reason: "స్టాఫ్ అంతా మెషినరీ అనే అంటారు" });
  service("naresh.p").propose(
    "machinery",
    { language: "hi", text: "मशीनें" },
    true,
  );
  for (const word of [...catalog.values()]
    .filter((t) => t.kind === "term" && t.no > 100)
    .slice(0, 40))
    editor.review(word.id, {
      answer: "Right",
      language: "te",
      textSeen: word.te,
    });
}
