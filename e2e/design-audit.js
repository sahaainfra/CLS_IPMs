// The approved screen (docs/erp/design-d) in numbers. Every page, record and
// pop-up is measured with the same rules, so a new page cannot drift from it.
export const band = (width) => (width >= 1080 ? 62 : width >= 700 ? 56 : 50);
export const titleSize = (width) =>
  width >= 700 ? 23 : width <= 375 ? 20 : 21;
export const logoSize = (width) => (width >= 700 ? 32 : width <= 375 ? 28 : 30);

// Runs in the page. Returns [kind, words, measure] for everything that is off.
export async function designFaults(page, { heading = true } = {}) {
  const { width } = page.viewportSize();
  await page.evaluate(() => document.fonts.ready);
  return page.evaluate(
    ({ heading, height, type, logo }) => {
      const faults = [];
      const modal = document.querySelector("dialog:modal");
      const scope = modal ?? document.querySelector(".frame .content");
      if (!scope) return [["no page", "", ""]];
      const shown = (el) => {
        const r = el.getBoundingClientRect();
        return el.checkVisibility() && r.width > 1 && r.height > 1;
      };
      const words = (el) =>
        el.innerText.replace(/\s+/g, " ").trim().slice(0, 60);
      const fail = (kind, el, measure = "") =>
        faults.push([kind, typeof el === "string" ? el : words(el), measure]);
      const middle = (r) => (r.top + r.bottom) / 2;
      // The painted line of the words, not the box around them.
      const ink = (el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        const lines = [...range.getClientRects()].filter(
          (r) => r.width && r.height,
        );
        if (!lines.length) return null;
        return {
          top: Math.min(...lines.map((r) => r.top)),
          bottom: Math.max(...lines.map((r) => r.bottom)),
          left: Math.min(...lines.map((r) => r.left)),
          right: Math.max(...lines.map((r) => r.right)),
        };
      };

      // 1. The heading band, its logo, title and action on one centre line.
      if (!modal && heading) {
        const header = [...scope.querySelectorAll(".deskHeader")].find(shown);
        if (!header)
          fail("no heading band", scope.querySelector("h1,h2") ?? "");
        else {
          const row = header.querySelector(".deskBand") ?? header;
          const box = row.getBoundingClientRect();
          if (Math.abs(box.height - height) > 1.5)
            fail(
              "band height",
              header,
              Math.round(box.height) + " not " + height,
            );
          const glyph = row.querySelector(".deskGlyph");
          const title = row.querySelector("h1");
          if (!glyph || !title) fail("band without logo or title", header);
          else {
            const g = glyph.getBoundingClientRect();
            if (g.width > logo + 0.5 || g.height > logo + 0.5)
              fail(
                "logo size",
                header,
                Math.round(g.width) + "x" + Math.round(g.height),
              );
            const size = parseFloat(getComputedStyle(title).fontSize);
            if (Math.abs(size - type) > 0.6)
              fail("title size", title, size + " not " + type);
            const line = ink(title);
            if (line) {
              if (line.bottom - line.top > size * 1.9)
                fail("title wraps", title);
              if (Math.abs(middle(line) - middle(g)) > 2)
                fail(
                  "title off the logo's line",
                  title,
                  (middle(line) - middle(g)).toFixed(1),
                );
            }
            for (const el of row.querySelectorAll(
              ":scope > button:not(.pageBack), :scope > .deskAction",
            ))
              if (
                shown(el) &&
                Math.abs(middle(el.getBoundingClientRect()) - middle(g)) > 2
              )
                fail("action off the title's line", el);
          }
        }
      }
      for (const glyph of scope.querySelectorAll(".deskGlyph"))
        if (shown(glyph) && glyph.getBoundingClientRect().width > 32.5)
          fail("logo over 32 px", glyph.parentElement);

      // 2. Section bars: height, words on the centre line, arrow on the right.
      const bars = [
        ...scope.querySelectorAll(".deskToggle, details > summary"),
      ].filter(
        (el) =>
          shown(el) &&
          !el.matches(".workRow, .planRegisterRow, .treeLeaf, .barRow") &&
          !el.closest(".deskHeader, .drawer, td, th, .chips, .downloads"),
      );
      for (const bar of bars) {
        const style = getComputedStyle(bar);
        const box = bar.getBoundingClientRect();
        const edge =
          style.backgroundClip === "padding-box"
            ? parseFloat(style.borderTopWidth)
            : 0;
        const drawn = box.height - 2 * edge;
        const label = ink(bar.querySelector(":scope > span") ?? bar);
        const lines = label
          ? (label.bottom - label.top) / (parseFloat(style.fontSize) * 1.3)
          : 0;
        if (drawn < 39.5 || (drawn > 44.5 && lines < 1.6))
          fail("section bar height", bar, drawn.toFixed(0));
        if (label && Math.abs(middle(label) - middle(box)) > 2)
          fail(
            "section bar words off centre",
            bar,
            (middle(label) - middle(box)).toFixed(1),
          );
        if (!bar.matches("summary") && !bar.hasAttribute("aria-expanded"))
          fail("section bar without state", bar);
      }

      // 3. Numeric columns, headings included, end on the right.
      const amount =
        /^[-−+(]*\s*(?:₹|Rs\.?)?\s*[-−+]?(\d[\d,]*(?:\.\d+)?)\s*(%|(?:\/\s?)?[^\d\s—·/]{1,12}(?:\s?\/\s?[^\d\s]{1,10})?)?\)?$/u;
      // Codes, years and dates read from the left like words.
      const figure = {
        test(text) {
          const found = text.match(amount);
          if (!found) return false;
          const [, digits, unit = ""] = found;
          if (
            /^(jan|feb|mar|apr|may|june?|july?|aug|sept?|oct|nov|dec)/i.test(
              unit,
            )
          )
            return false;
          return !(/^\d{4,}$/.test(digits) && !unit && !/[₹(+−-]/.test(text));
        },
      };
      const empty = /^([—–-]|)$/;
      for (const table of scope.querySelectorAll("table")) {
        if (!shown(table) || getComputedStyle(table).display !== "table")
          continue;
        const heads = [...table.querySelectorAll("thead tr:last-child > *")];
        const rows = [...table.querySelectorAll("tbody tr, tfoot tr")].filter(
          (r) =>
            shown(r) &&
            getComputedStyle(r).display === "table-row" &&
            r.children.length === heads.length,
        );
        heads.forEach((head, i) => {
          if (head.dataset.code !== undefined) return;
          const cells = rows
            .map((r) => r.children[i])
            .filter(
              (c) =>
                c.colSpan === 1 &&
                !c.querySelector("input,select,button,textarea"),
            );
          const filled = cells.filter((c) => !empty.test(words(c)));
          if (!filled.length) return;
          const first = (c) => c.innerText.trim().split("\n")[0].trim();
          const figures = filled.filter((c) => figure.test(first(c)));
          if (figures.length < filled.length * 0.7) return;
          const left = (c) =>
            !["right", "end"].includes(getComputedStyle(c).textAlign);
          if (figures.some(left))
            fail("numeric column not on the right", head, first(figures[0]));
          else if (shown(head) && left(head))
            fail("numeric heading not on the right", head);
        });
      }

      // 4. Nothing pushes the page sideways or loses its end.
      const over = document.documentElement.scrollWidth - innerWidth;
      if (over > 0) fail("sideways overflow", "", over + " px");
      if (modal && modal.scrollWidth > modal.clientWidth + 1)
        fail(
          "sideways overflow in the pop-up",
          modal,
          modal.scrollWidth - modal.clientWidth + " px",
        );
      for (const el of scope.querySelectorAll(
        "button, summary, h1, h2, h3, th, td, dt, dd, .status, label, a[href]",
      )) {
        if (!shown(el) || (el.matches("h1") && el.closest(".deskHeader")))
          continue;
        const css = getComputedStyle(el);
        if (
          el.scrollWidth > el.clientWidth + 1 &&
          ["hidden", "clip"].includes(css.overflowX) &&
          css.display !== "inline"
        )
          fail("cut-off text", el, el.scrollWidth - el.clientWidth + " px");
      }
      // An amount stays on one line.
      for (const el of scope.querySelectorAll("td, dd, strong, b")) {
        if (
          !shown(el) ||
          el.children.length ||
          !/^[-−]?₹[\d,.]+$/.test(words(el))
        )
          continue;
        const line = ink(el);
        if (
          line &&
          line.bottom - line.top > parseFloat(getComputedStyle(el).fontSize) * 2
        )
          fail("amount wraps", el);
      }

      // 5. A pop-up keeps its title, close button and actions in view.
      if (modal) {
        const box = modal.getBoundingClientRect();
        const bar = modal.querySelector(".heading");
        const title = bar?.querySelector("h1,h2,h3");
        const close =
          bar && [...bar.querySelectorAll("button")].filter(shown).at(-1);
        if (title && close && shown(title)) {
          const line = ink(title);
          if (
            line &&
            line.bottom - line.top < 40 &&
            Math.abs(middle(line) - middle(close.getBoundingClientRect())) > 2.5
          )
            fail("pop-up title off the close button's line", title);
        }
        if (box.bottom > innerHeight + 1 || box.top < -1)
          fail("pop-up leaves the screen", modal);
      }
      return faults;
    },
    {
      heading,
      height: band(width),
      type: titleSize(width),
      logo: logoSize(width),
    },
  );
}
