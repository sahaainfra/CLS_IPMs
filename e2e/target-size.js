import { expect } from "@playwright/test";

export async function checkTargets(targets, note = "Control size") {
  expect(await targetFaults(targets), note).toEqual([]);
}

export async function targetFaults(targets) {
  return targets.evaluateAll((nodes) => {
    const touch = matchMedia("(max-width: 1023px), (pointer: coarse)").matches;
    // Sign-in and recovery use layout.css directly on the document root.
    const frame = document.querySelector(".frame");
    const larger = frame
      ? frame.classList.contains("comfortable")
      : document.documentElement.dataset.layout === "comfortable";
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
      // The labelled card is the interactive target for a radio or checkbox.
      const hitBox =
        (el.matches("input:is([type=radio],[type=checkbox])") &&
          el.closest("label")) ||
        el;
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
      // A record can be opened by pressing anywhere on the row, and a figure
      // by pressing anywhere on its tile. Their separate size rules apply to
      // the whole surface. All still have to pass the physical hit test.
      const row = el.matches(
        [
          ".workRow",
          ".treeLeaf",
          ".wfItem",
          ".payRow",
          ".projCard",
          ".raBooks>button",
          ".msHomeNext>button",
          ".planLine>button",
          ".nodeTree>button",
          ".projTypes>button",
          ".typeStrip>button",
          ".msStrip button",
          ".msNext button",
          ".planTask",
          ".planRegisterRow",
          ".rmcMachines button",
          ".rmcTruck",
          ".calRow",
        ].join(","),
      );
      const figure = el.matches(
        ":is(.stats,.planTiles,.reportTiles,.riskMetrics,.opsMetrics,.priceTiles)>button",
      );
      const control =
        el.matches("button,select,input,summary,[role=button],a[href]") &&
        !el.matches(
          "button:has(img),a[href]:has(img),input:is([type=radio],[type=checkbox],[type=file]),.target,.projectCard,.calDay",
        ) &&
        !el.closest(
          ".bottom,.updates .tiles,.quickGrid,.links,.profile,.projectCards,.mediaBubble,.photoField,.scanField,.pickers,.scanBox",
        );
      if (row) {
        const minimum = touch ? (larger ? 68 : 52) : larger ? 44 : 32;
        if (rect.height < minimum)
          failures.push([name, "short row", rect.height, minimum]);
      } else if (figure) {
        const minimum = touch ? (larger ? 58 : 46) : larger ? 64 : 52;
        if (rect.height < minimum)
          failures.push([name, "short tile", rect.height, minimum]);
      } else if (control) {
        // The arrow rows that open and close are 40 to 44 px in every layout.
        // A long translated title may take a second line there.
        const bar =
          el.matches(".deskToggle") ||
          (el.matches("details > summary") &&
            !el.matches(".workRow,.planRegisterRow,.barRow") &&
            !el.closest(".deskHeader, td, th") &&
            el.closest(".content"));
        const limits = bar
          ? [40, el.scrollHeight > 46 ? 64 : 44]
          : el.matches(".singleProject")
            ? [28, 32]
            : range;
        if (drawn < limits[0] || drawn > limits[1])
          failures.push([name, "paint", drawn, limits]);
      }
      if (!touch) continue;
      for (let p = el.parentElement; p; p = p.parentElement) {
        if (
          !restore.has(p) &&
          (p.scrollHeight > p.clientHeight || p.scrollWidth > p.clientWidth)
        )
          restore.set(p, [p.scrollLeft, p.scrollTop]);
      }
      hitBox.scrollIntoView({
        block: "center",
        inline: "center",
        behavior: "instant",
      });
      rect = hitBox.getBoundingClientRect();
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
          Math.floor(x + dx),
          Math.floor(y + dy),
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
}
