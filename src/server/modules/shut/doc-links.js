// The movements of Shuttering: a loss and a transfer enter the books.
import { defineDocument } from "../fin/docLinks.js";
import {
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
