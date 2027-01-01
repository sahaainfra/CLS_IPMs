import { withWords } from "./modules/core/wording/service.js";
import { withCompanyWords } from "./modules/core/wording/catalog.js";
import { serverWording } from "../shared/words/serverWording.js";
import { mountBuiltApp } from "./platform/http/builtApp.js";
import { trackFailures } from "./platform/http/errors.js";
import {withPlan} from "./modules/plan/service.js";
import {withFinance} from "./modules/fin/index.js";
import {withProc} from "./modules/proc/index.js";
import {withInv} from "./modules/inv/index.js";
import {withCtr} from "./modules/ctr/index.js";
import {withEngg} from "./modules/engg/index.js";
import {withSite} from "./modules/site/index.js";
import {withBd} from "./modules/bd/index.js";
import {withBill} from "./modules/bill/index.js";
import {withShut} from "./modules/shut/index.js";
import {withBim} from "./modules/bim/index.js";
import {withQa} from "./modules/qa/index.js";
import {withHse} from "./modules/hse/index.js";
import {withBudget} from "./modules/bud/service.js";
import {withProjects} from "./modules/proj/provision.js";
import {withEst} from "./modules/est/index.js";
import { withRmc } from "./modules/rmc/index.js";
import { withPlant } from "./modules/plant/index.js";
import {withMdm} from "./modules/mdm/index.js";
import {withOps} from "./modules/ops/index.js";
import {withUpdates} from "./modules/updates/index.js";
import {withAgentic} from "./modules/ui/agentic.js";
import {withComments} from "./modules/ui/comments.js";
import { withPay } from "./modules/pay/index.js";
import { withHr } from "./modules/hr/index.js";
import { withAccess } from "./modules/iam/access.js";
import { withSetup } from "./modules/core/setup.js";
import { withDemoRevisions } from "./modules/core/revisionDemo.js";
import { authKey,actorMiddleware } from "./platform/auth/index.js";
import { auditChannel } from "./platform/audit/index.js";
import express from "express";
import helmet from "helmet";
import { randomUUID } from "node:crypto";
import { partnerDoor } from "./platform/authz/partnerDoor.js";
import { registry } from "./modules/registry.js";
export function createApp(input) {
  const deps = [
    withWords,
    withEngg,
    withSite,
    withCtr,
    withBd,
    withBill,
    withShut,
    withBim,
    withQa,
    withHse,
    withInv,
    withProc,
    withFinance,
    withPlan,
    withBudget,
    withProjects,
    withEst,
    withRmc,
    withPlant,
    withMdm,
    withDemoRevisions,
    withSetup,
    withAccess,
    withHr,
    withPay,
    withAgentic,
    withComments,
    withOps,
    withUpdates,
  ].reduce((done, add) => add(done), input);
  deps.authKey=authKey(input.config);
  const app = express();
  app.set("trust proxy", input.config.trustProxy ?? false);
  app.use(helmet());
  app.use((req, res, next) => {
    req.id = randomUUID();
    res.set("X-Request-Id", req.id);
    next();
  });
  app.use(trackFailures);
  app.use(express.json({ limit: "1mb" }));
  app.use(auditChannel);
  app.use(actorMiddleware(deps));
  app.use((req,res,next)=>withCompanyWords(deps,req.actor?.companyId,next));
  const api = express.Router();
  api.use(partnerDoor);
  for (const module of registry) module.mount(api, deps);
  app.use("/api/v1", api);
  mountBuiltApp(app,input.config);
  app.use((req, res, next) =>
    next(Object.assign(Error("Not found"), { status: 404 })),
  );
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    const codes = {
      400: "INVALID_JSON",
      401: "UNAUTHORIZED",
      409: "CONFLICT",
      423: "LOCKED",
      429: "RATE_LIMIT",
      403: "FORBIDDEN",
      404: "NOT_FOUND",
      413: "BODY_TOO_LARGE",
      415: "UNSUPPORTED_MEDIA",
      422: "VALIDATION",
      503: "DB_UNAVAILABLE",
    };
    const status = codes[err.status] ? err.status : 500;
    // What must be kept although the save was undone, like a refused drawing.
    if (status !== 500) err.afterRollback?.();
    if (status === 500) res.locals.failure = err;
    const message =
      {
        400: "Invalid JSON",
        // A module that knows its own limit says it.
        413: err.limitSaid
          ? err.message
          : req.path.startsWith("/api/v1/core/files")
            ? "File or chunk exceeds its size limit"
            : "Request exceeds 1 MB",
        500: "Internal server error",
      }[status] || err.message;
    res.status(status).json({
      error: {
        code: err.duplicateWarning ? "DUPLICATE_WARNING" : codes[status] || "INTERNAL",
        message,
        wording: status === 500 ? undefined : serverWording(message),
        details: {
          requestId: req.id,
          ...(status === 500 ? {} : err.iamDetails),
          ...(status !== 500 && err.fieldErrors ? { fields: err.fieldErrors } : {}),
        },
      },
    });
  });
  return app;
}
