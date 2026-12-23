import { expect } from "@playwright/test";

export async function checkTargets(targets, note = "Control size") {
  const issues = await targets.evaluateAll((nodes) => {
    const touch = matchMedia("(max-width: 1023px), (pointer: coarse)").matches;
    const larger = document
      .querySelector(".frame")
      ?.classList.contains("comfortable");
    const range = touch ? [0, larger ? 48 : 40] : larger ? [36, 42] : [28, 34];
    const modal = document.querySelector("dialog:modal");
    const restore = new Map();
    const failures = [];
    for (const el of nodes) {
      if (
        !el.checkVisibility() ||
        el.closest("[inert]") ||
        (modal && !modal.contains(el))
      )
        continue;
      let rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height) continue;
      const name = (
        el.getAttribute("aria-label") ||
        el.innerText ||
        el.outerHTML
      )
        .trim()
        .slice(0, 60);
      const style = getComputedStyle(el);
      let drawn = rect.height;
      if (
        style.borderTopColor === "rgba(0, 0, 0, 0)" &&
        style.backgroundClip === "padding-box"
      )
        drawn -=
          parseFloat(style.borderTopWidth) +
          parseFloat(style.borderBottomWidth);
      // Rows, navigation entries and tiles have their own height standards.
      const control =
        el.matches("button,select,input,summary,[role=button],a[href]") &&
        !el.matches(
          "input:is([type=radio],[type=checkbox],[type=file]),.workRow,.target,.projectCard",
        ) &&
        !el.closest(
          ".bottom,.stats,.quickGrid,.links,.profile,.projectCards,.mediaBubble,.photoField,.scanField,.pickers,.scanBox",
        );
      if (control && (drawn < range[0] || drawn > range[1]))
        failures.push([name, "paint", drawn, range]);
      if (!touch) continue;
      for (let p = el.parentElement; p; p = p.parentElement) {
        if (
          !restore.has(p) &&
          (p.scrollHeight > p.clientHeight || p.scrollWidth > p.clientWidth)
        )
          restore.set(p, [p.scrollLeft, p.scrollTop]);
      }
      el.scrollIntoView({
        block: "center",
        inline: "center",
        behavior: "instant",
      });
      rect = el.getBoundingClientRect();
      const x = rect.left + rect.width / 2,
        y = rect.top + rect.height / 2;
      // Sample the last pixel inside each edge of a 44 x 44 target.
      const edge = 22 - 0.5;
      for (const [dx, dy] of [
        [0, 0],
        [-edge, 0],
        [edge, 0],
        [0, -edge],
        [0, edge],
      ]) {
        const hit = document.elementFromPoint(
          dx > 0 ? Math.floor(x + dx) : x + dx,
          dy > 0 ? Math.floor(y + dy) : y + dy,
        );
        if (
          !el.contains(hit) &&
          !Array.from(el.labels || []).some((label) => label.contains(hit))
        ) {
          failures.push([name, "touch", dx, dy, hit?.outerHTML.slice(0, 60)]);
          break;
        }
      }
    }
    for (const [p, [left, top]] of restore)
      p.scrollTo({ left, top, behavior: "instant" });
    return failures;
  });
  expect(issues, note).toEqual([]);
}
