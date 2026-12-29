// The release of a version goes only through the approval. It replaces the
// version that was released before, and from then on the site sees the new one.
import {
  bimFlag as flag,
  canBeSent,
  modelManage,
  modelView,
  releaseType as type,
} from "../../../shared/bim.js";
import { emit } from "../../platform/events/index.js";
import { can } from "../../platform/authz/index.js";
import { isEnabled } from "../core/flags.js";
import { sendForApproval } from "../engg/papers.js";
import { check, valid } from "../eng/validators.js";
import { atomic, instant, store } from "../updates/store.js";
import { versionFields } from "./events.js";
import { record } from "./models.js";
import {
  maySee,
  models,
  releasedOf,
  usesBim,
  versions,
  versionScope,
} from "./service.js";
const notNewer = (g, v) => {
  const released = releasedOf(g, v.model_id);
  check(
    !released || released.version_no < v.version_no,
    409,
    "A newer version of this model is released",
  );
  return released;
};
export function sendVersion(deps, r, key) {
  const g = versionScope(deps, r.actor, r.params.id, modelManage),
    { version, model } = g;
  check(
    !["RELEASED", "SUPERSEDED"].includes(version.state),
    409,
    "This version is released already",
  );
  check(!version.sent, 409, "This version waits for approval already");
  check(model.state === "ACTIVE", 409, "This model is retired");
  check(
    canBeSent.includes(version.state),
    409,
    "The file of this version is not checked yet",
  );
  notNewer(g, version);
  return atomic(deps.db, () => {
    g.s.save(versions, { sent: 1, sent_back: null }, version);
    sendForApproval(
      g,
      {
        type,
        id: version.id,
        number: model.title.slice(0, 150) + ", version " + version.version_no,
      },
      key,
    );
    return version.model_id;
  });
}
function released(g, version) {
  const old = notNewer(g, version),
    at = instant(g.deps);
  if (old)
    g.s.save(
      versions,
      { state: "SUPERSEDED", superseded_at: at, superseded_by_id: version.id },
      old,
    );
  g.s.save(
    versions,
    { state: "RELEASED", sent: 0, released_at: at, released_by: g.actor.userId },
    version,
  );
  emit(g.deps, g.actor, "bim.version.released", {
    ...versionFields(version),
    supersedes: old?.id ?? null,
    releasedAt: at,
  });
}
export const releaseResolver = (deps) => {
  const read = (actor, id) => store(deps, actor).find(versions, id),
    scope = (actor, v) => ({
      deps,
      actor,
      s: store(deps, actor),
      projectId: v.project_id,
    });
  return {
    chain: type,
    lateHours: 24,
    canView(actor, id, projectId) {
      const v = read(actor, id);
      return (
        !!v &&
        v.project_id === projectId &&
        isEnabled(deps.db, flag, deps.config.mode, actor.companyId) &&
        can(actor, modelView, { projectId }) &&
        usesBim(store(deps, actor), projectId) &&
        maySee(scope(actor, v), v)
      );
    },
    submitContext(actor, projectId, id) {
      const v = read(actor, id);
      check(v?.project_id === projectId && v.sent, 403, "Submit your draft");
      return {};
    },
    card: (x) => {
      const v = deps.db
        .prepare("SELECT model_id FROM bim_model_versions WHERE company_id=? AND id=?")
        .get(x.company_id, x.doc_id);
      return { link: "/bim/models?id=" + v?.model_id + "&project=" + x.project_id };
    },
    // Nothing is rejected for good: it goes back to the maker with a remark. A
    // paper that is taken back could never be sent again, so only the manager
    // gives it back.
    enrich: (actor, x, result) => {
      result.canAct = result.canAct.filter((v) => v !== "reject");
      result.canWithdraw = false;
    },
    beforeAction(actor, x, task, action, body) {
      const v = read(actor, x.doc_id);
      check(
        v?.sent && ["approve", "return"].includes(action),
        409,
        "Choose a submitted document",
      );
      check(action !== "return" || valid(body?.comment), 422, "Give a reason");
    },
    onDecision(actor, x) {
      const v = read(actor, x.doc_id),
        g = scope(actor, v);
      if (!v.sent) return;
      if (x.status === "APPROVED") {
        check(
          g.s.find(models, v.model_id).state === "ACTIVE",
          409,
          "This model is retired",
        );
        released(g, v);
      } else if (x.status === "RETURNED")
        g.s.save(
          versions,
          {
            sent: 0,
            sent_back:
              g.s.one(
                "SELECT comment FROM wf_history WHERE instance_id=? AND action='return' ORDER BY ordinal DESC LIMIT 1",
                x.id,
              )?.comment ?? null,
          },
          v,
        );
    },
    resend(actor, x, key) {
      // Its own sending comes back here once the paper is on its way.
      if (read(actor, x.doc_id).sent) return false;
      sendVersion(
        deps,
        { actor, params: { id: x.doc_id } },
        key ?? "resend-" + x.id + "-" + x.cycle,
      );
      return true;
    },
  };
};
export const routes = [
  [
    "post",
    "/bim/versions/:id/submit",
    modelManage,
    (deps, r, key) => record(deps, r.actor, sendVersion(deps, r, key)),
  ],
];
