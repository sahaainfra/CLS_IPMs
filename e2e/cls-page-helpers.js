import { checkTargets } from "./target-size";
import { expect } from "@playwright/test";
export { everySize } from "./admin-checks";
export async function noOverflow(page) {
  await page.evaluate(() => document.fonts.ready);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    ),
  ).toBeLessThanOrEqual(0);
}
export async function bigEnough(page) {
  await checkTargets(
    page.locator(
      'a[href],button,input,textarea,select,summary,[role=button],[role=link],[tabindex="0"]',
    ),
  );
}

export async function tileMatchesList(
  page,
  tile,
  rows = page.locator(".peopleGrid article"),
) {
  const count = Number(
    (await tile.locator("strong").innerText()).replaceAll(",", ""),
  );
  expect(Number.isInteger(count)).toBe(true);
  await tile.click();
  await expect(rows).toHaveCount(count);
}
export async function updateView(page, w, n, name) {
  for (const comfortable of [true, false]) {
    await page
      .locator(".frame")
      .evaluate(
        (el, value) => el.classList.toggle("comfortable", value),
        comfortable,
      );
    await noOverflow(page);
    await bigEnough(page);
  }
  if (process.env.UPDATE_SHOTS)
    await page.screenshot({
      path: "audit-reports/fresh-ui/051" + n + "/" + name + "-" + w + ".png",
    });
}

// Compare the painted text rectangles, including labels nested inside a button.
// Hidden overflow can occur on any ancestor, even if the text node itself fits.
export async function noCutText(page) {
  await page.evaluate(() => document.fonts.ready);
  const result = await page.evaluate(() => {
    const faults = [],
      labels = [],
      measurements = [];
    const visible = (r) =>
      r.width > 0 &&
      r.height > 0 &&
      r.bottom > 0 &&
      r.top < innerHeight &&
      r.left < innerWidth &&
      r.right > 0;
    const walker = document.createTreeWalker(
      document.body,
      NodeFilter.SHOW_TEXT,
    );
    const scope = document.querySelector("dialog[open]") || document.body;
    while (walker.nextNode()) {
      const node = walker.currentNode,
        el = node.parentElement;
      if (
        !node.textContent.trim() ||
        !scope.contains(el) ||
        el.closest("script,style,option,svg,textarea,[hidden]")
      )
        continue;
      // Range measurement can force layout of unpainted disclosure content.
      let closed = el.closest("details:not([open])");
      while (closed?.querySelector(":scope > summary")?.contains(node))
        closed = closed.parentElement?.closest("details:not([open])");
      if (closed) continue;
      // On phone cards the column headings remain in the accessibility tree.
      const head = el.closest("thead");
      if (head) {
        const style = getComputedStyle(head);
        if (
          style.position === "absolute" &&
          style.clipPath === "inset(50%)" &&
          style.overflow === "hidden"
        )
          continue;
      }
      const cs = getComputedStyle(el);
      if (cs.visibility !== "visible" || cs.opacity === "0") continue;
      const text = node.textContent.trim();
      const range = document.createRange();
      range.selectNodeContents(node);
      // A fixed opaque bar hides the scrolled rows below it. Only compare painted text.
      const rects = Array.from(range.getClientRects())
        .filter(visible)
        .map((rect) => {
          let { top, bottom, left, right } = rect;
          // Text beyond a scrollport is laid out but cannot overlap a visible sibling.
          for (
            let ancestor = el;
            ancestor && ancestor !== document.body;
            ancestor = ancestor.parentElement
          ) {
            const style = getComputedStyle(ancestor);
            const bounds = ancestor.getBoundingClientRect();
            if (["scroll", "auto"].includes(style.overflowY)) {
              top = Math.max(top, bounds.top + ancestor.clientTop);
              bottom = Math.min(
                bottom,
                bounds.top + ancestor.clientTop + ancestor.clientHeight,
              );
            }
            if (["scroll", "auto"].includes(style.overflowX)) {
              left = Math.max(left, bounds.left + ancestor.clientLeft);
              right = Math.min(
                right,
                bounds.left + ancestor.clientLeft + ancestor.clientWidth,
              );
            }
          }
          return new DOMRect(
            left,
            top,
            Math.max(0, right - left),
            Math.max(0, bottom - top),
          );
        })
        .filter(visible)
        .filter((rect) => {
          const top = document.elementFromPoint(
            Math.max(0, Math.min(innerWidth - 1, rect.x + rect.width / 2)),
            Math.max(0, Math.min(innerHeight - 1, rect.y + rect.height / 2)),
          );
          const layer = top?.closest(".bottom,.top,dialog[open]");
          return (
            !layer ||
            layer.contains(el) ||
            !["fixed", "sticky"].includes(getComputedStyle(layer).position)
          );
        });
      if (!rects.length) continue;
      const control = el.closest(
        "button,.bottom a,th,h1,h2,h3,[role=tab],.status,.figure",
      );
      if (!control && el.closest("[title]")?.getAttribute("title") === text)
        continue;
      const fail = (reason) => faults.push({ reason, text });
      if (
        innerWidth === 360 &&
        control?.matches("button:not(.workRow),.bottom a") &&
        new Set(rects.map((r) => Math.round(r.top))).size > 1
      )
        fail("two lines");
      let parent = el;
      while (parent && parent !== document.body) {
        const css = getComputedStyle(parent),
          box = parent.getBoundingClientRect();
        if (
          ["hidden", "clip"].includes(css.overflowX) &&
          rects.some((r) => r.left < box.left - 1 || r.right > box.right + 1)
        )
          fail("cut horizontally");
        if (
          ["hidden", "clip"].includes(css.overflowY) &&
          rects.some((r) => r.top < box.top - 2 || r.bottom > box.bottom + 2)
        )
          fail("cut vertically");
        parent = parent.parentElement;
      }
      if (rects.length > 1) {
        for (const m of node.textContent.matchAll(/[\p{L}\p{N}\p{M}]+/gu)) {
          range.setStart(node, m.index);
          range.setEnd(node, m.index + m[0].length);
          if (
            new Set(
              Array.from(range.getClientRects(), (r) => Math.round(r.top)),
            ).size > 1
          )
            fail("broken word");
        }
      }
      // Only discount intersections painted over by an opaque action bar.
      // Keep testing clipping, wrapping and collisions inside the bar.
      const bar = el.closest(".phoneAction");
      for (const rect of rects) {
        if (
          labels.some(({ rect: old, bar: other }) => {
            const left = Math.max(old.left, rect.left);
            const right = Math.min(old.right, rect.right);
            const top = Math.max(old.top, rect.top);
            const bottom = Math.min(old.bottom, rect.bottom);
            if (right - left <= 2 || bottom - top <= 3) return false;
            if (bar === other || (bar && other)) return true;
            const layer = bar || other;
            const style = getComputedStyle(layer);
            if (
              !["sticky", "fixed"].includes(style.position) ||
              style.opacity !== "1" ||
              !style.backgroundColor.startsWith("rgb(")
            )
              return true;
            const cover = layer.getBoundingClientRect();
            return (
              left < cover.left ||
              right > cover.right ||
              top < cover.top ||
              bottom > cover.bottom ||
              !layer.contains(
                document.elementFromPoint(
                  (left + right) / 2,
                  (top + bottom) / 2,
                ),
              )
            );
          })
        )
          fail("overlap");
        labels.push({ rect, bar });
      }
      if (innerWidth === 360) {
        const box = control || el,
          style = getComputedStyle(box);
        const px = Math.floor(
          box.clientWidth -
            parseFloat(style.paddingLeft) -
            parseFloat(style.paddingRight),
        );
        if (px > 0)
          measurements.push({
            text,
            px,
            size: parseFloat(cs.fontSize),
            place: document.title + " · " + box.tagName.toLowerCase(),
            path: location.hash.slice(1),
          });
      }
    }
    return {
      faults,
      measurements,
      lang: document.documentElement.lang,
      width: innerWidth,
      path: location.hash || location.pathname,
    };
  });
  if (result.faults.length)
    throw Object.assign(
      Error(
        [
          result.path,
          result.width,
          result.lang,
          JSON.stringify(result.faults),
        ].join(" "),
      ),
      { result },
    );
  return result.measurements;
}
