// The events of the concrete plant that enter the books.
import {
  awaitPostingEvent,
  definePostingEvent,
} from "../fin/posting/registry.js";
const module = "rmc",
  step = 8;
definePostingEvent("rmc.batch.approved", {
  module,
  step,
  label: "Batch of concrete approved",
  memo: "Its materials are in the cost of the plant since their issue, and the concrete is charged at its delivery",
});
awaitPostingEvent("rmc.delivery.accepted", {
  module,
  step,
  label: "Concrete delivered to the works",
  act: "The site accepts the delivery ticket",
});
awaitPostingEvent("rmc.month.closed", {
  module,
  step,
  label: "Month of the concrete plant closed",
  act: "The plant closes its month",
});
