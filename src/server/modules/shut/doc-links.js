// The movements of Shuttering: a loss and a transfer enter the books.
import { defineDocument } from "../fin/docLinks.js";
import {
  billEntity,
  hirePath,
  hireType,
  lossType,
  movesPath,
  shutMoney,
  shutView,
  transferType,
} from "../../../shared/shuttering.js";
defineDocument("SHUT_MOVE", {
  module: "shut",
  label: "Shuttering movement",
  table: "shut_moves",
  right: shutView,
  money: shutMoney,
  page: movesPath,
  names: [lossType, transferType, "SHUT_RECEIVE"],
  day: (r) => r.day,
});
// The bill of a hirer, from the check of its figures to the books (ERP-390).
defineDocument(hireType, {
  module: "shut",
  label: "Hire bill of shuttering",
  table: billEntity,
  right: shutView,
  money: shutMoney,
  page: hirePath,
  day: (r) => r.bill_on,
});
