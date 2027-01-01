// The papers of Site work that enter the books.
import { defineDocument } from "../fin/docLinks.js";
import { labourType, measureType } from "../../../shared/site.js";
defineDocument(labourType, {
  module: "site",
  label: "Daily labour",
  table: "site_daily_labour",
  right: "site.labour.view",
  money: "fin.posting.view",
  page: "/site/labour",
  day: (r) => r.day,
});
defineDocument(measureType, {
  module: "site",
  label: "Work done of the day",
  table: "site_daily_measure_sheets",
  right: "site.dailymeasure.view",
  page: "/site/measure",
  day: (r) => r.day,
  amount: () => null,
});
