import { expect } from "@playwright/test";
// The measures of Design D that a new page can break.
export async function designD(page, root = ":is(.notePage, .enggPage, .billPage)") {
  await page.evaluate(() => document.fonts.ready);
  const faults = await page.evaluate((root) => {
    const found = [],
      shown = (e) => e.getClientRects().length > 0,
      box = (e) => e.getBoundingClientRect(),
      middle = (e) => box(e).top + box(e).height / 2;
    for (const logo of [...document.querySelectorAll(".deskGlyph")].filter(
      shown,
    ))
      if (box(logo).width > 32.5 || box(logo).height > 32.5)
        found.push("logo " + box(logo).width);
    for (const bar of [
      ...document.querySelectorAll(root + " .deskToggle"),
    ].filter(shown))
      for (const part of bar.children)
        if (Math.abs(middle(part) - middle(bar)) > 2)
          found.push("section bar " + bar.textContent);
    for (const cell of [...document.querySelectorAll(root + " .num")].filter(
      shown,
    ))
      if (!["right", "end"].includes(getComputedStyle(cell).textAlign))
        found.push("figure " + cell.textContent);
    return found;
  }, root);
  expect(faults).toEqual([]);
}
