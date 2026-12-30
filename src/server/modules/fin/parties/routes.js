import { partyLetterKey } from "../../../../shared/finParties.js";
import { sendPaper } from "../../core/documentFormats.js";
import { ownReport } from "../../core/ownedReports.js";
import { subledgerCheck } from "./check.js";
import {
  getLetter,
  letterFile,
  letterReply,
  letterSheet,
  letterSent,
  listLetters,
  makeLetter,
} from "./letters.js";
import { listParties, oneParty } from "./party.js";
import { statement, statementFile, statementSheet } from "./statement.js";
// The download log reads the paper again before it signs one.
ownReport("fin", (deps, a, key, q) =>
  key === partyLetterKey
    ? letterSheet(deps, a, q.letter)
    : statementSheet(deps, a, q.type, q.party, q),
);
// The calls of the party ledgers. They join the list of Accounts.
export const partyRoutes = [
  ["get", "/fin/subledgers/check", (d, a, r) => subledgerCheck(d, a, r.query)],
  ["get", "/fin/parties", (d, a, r) => listParties(d, a, r.query)],
  [
    "get",
    "/fin/parties/:type/:id",
    (d, a, r) => oneParty(d, a, r.params.type, r.params.id, r.query),
  ],
  [
    "get",
    "/fin/balance-confirmations",
    (d, a, r) => listLetters(d, a, r.query),
  ],
  [
    "post",
    "/fin/balance-confirmations",
    (d, a, r, key) => makeLetter(d, a, r.body, key),
    201,
  ],
  [
    "get",
    "/fin/balance-confirmations/:id",
    (d, a, r) => getLetter(d, a, r.params.id),
  ],
  [
    "put",
    "/fin/balance-confirmations/:id/sent",
    (d, a, r) => letterSent(d, a, r.params.id, r.body),
  ],
  [
    "put",
    "/fin/balance-confirmations/:id/reply",
    (d, a, r) => letterReply(d, a, r.params.id, r.body),
  ],
];
/** The statement, as figures or as a file, and the letter as a file. */
export const partyPapers = [
  [
    "get",
    "/fin/parties/:type/:id/statement",
    async (deps, req, res) => {
      const { type, id } = req.params,
        { format, view } = req.query;
      res.set("Cache-Control", "private, no-store");
      if (!view && (!format || format === "json"))
        return res.json({
          data: statement(deps, req.actor, type, id, req.query),
        });
      return sendPaper(
        res,
        await statementFile(deps, req.actor, type, id, req.query),
      );
    },
  ],
  [
    "get",
    "/fin/balance-confirmations/:id/print",
    async (deps, req, res) => {
      res.set("Cache-Control", "private, no-store");
      return sendPaper(
        res,
        await letterFile(deps, req.actor, req.params.id, req.query),
      );
    },
  ],
];
