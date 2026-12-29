import { tenderFlag as flag } from "../../../shared/bd.js";
import { bdPaper } from "./access.js";
// What shows that we can do the work: finished works, turnover, registrations and
// certificates, and the tenders that use them. Later prompts add to this file.
export const tables = ["tdr_credentials", "tdr_tender_credentials"];
export const routes = [];
export const resolvers = (deps) => ({
  BD_CREDENTIAL: bdPaper(deps, {
    type: "BD_CREDENTIAL",
    table: "tdr_credentials",
    right: "bd.credential.view",
    flag,
  }),
});
