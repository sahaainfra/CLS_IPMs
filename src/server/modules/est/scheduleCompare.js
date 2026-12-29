import { sameUnit } from "../../../shared/rateSchedules.js";
import { check, valid } from "../eng/validators.js";
import { libraryRight } from "../mdm/sorLibrary.js";
import { rateOf } from "../mdm/sorRate.js";
import { scale } from "./analysis.js";
// The schedule item that an analysis is compared with: which edition and year,
// which index, and the rate they give. A project's own schedule takes the index
// that is typed; a schedule of the company takes the one of the place and date.
export function compareWith(g, projectItems, settings, day) {
  const { sorId, unit } = settings;
  if (!sorId) return null;
  const own = projectItems.find((x) => x.id === sorId);
  if (own) {
    check(sameUnit(own.unit, unit), 422, "Choose a released schedule item");
    const milli = settings.costIndex || 100000;
    return {
      id: own.id,
      edition: own.edition,
      year: own.year,
      code: own.code,
      unit: own.unit,
      place: null,
      milli,
      from: null,
      paise: scale(own.rate_paise, milli),
      library: false,
    };
  }
  const s = libraryRight(g.deps, g.actor);
  check(
    valid(sorId) &&
      s.find("ra_sor_items", sorId) &&
      (!settings.sorPlace || valid(settings.sorPlace)),
    422,
    "Choose a released schedule item",
  );
  const r = rateOf(s, sorId, { place: settings.sorPlace || "", day }),
    index = r.steps.find((x) => x.kind === "INDEX")?.index;
  check(sameUnit(r.item.unit, unit), 422, "Choose a released schedule item");
  return {
    id: r.item.id,
    edition: r.book.code,
    year: r.book.year,
    code: r.item.code,
    unit: r.item.unit,
    place: r.place,
    milli: index?.milli ?? 100000,
    from: index?.from ?? null,
    paise: r.paise,
    library: true,
    noIndex: r.noIndex,
  };
}
