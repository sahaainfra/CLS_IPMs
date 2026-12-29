// The share of the head office cost in a project is a figure of its budget.
import { definePostingEvent } from "../fin/posting/registry.js";
definePostingEvent("bud.overhead.allocated", {
  module: "bud",
  step: 12,
  label: "Head office cost shared with the projects",
  memo: "The books keep this cost at the head office. The share counts in the budget",
});
