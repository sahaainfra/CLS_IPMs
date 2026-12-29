// The papers of Shuttering that enter the books.
import { defineDocument } from "../fin/docLinks.js";
import {
  lossType,
  movesPath,
  shutMoney,
  shutView,
  transferType,
} from "../../../shared/shuttering.js";
for (const [type, label, names] of [
  [lossType, "Loss of shuttering", []],
  [transferType, "Shuttering transfer", ["SHUT_MOVE", "SHUT_RECEIVE"]],
])
  defineDocument(type, {
    module: "shut",
    label,
    table: "shut_moves",
    right: shutView,
    money: shutMoney,
    page: movesPath,
    names,
    day: (r) => r.day,
  });
