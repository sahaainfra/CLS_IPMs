import { useEffect } from "react";

// A selection may arrive after server data or navigation. Move only the strip,
// never the page or the containing record.
export function useActiveTabs() {
  useEffect(() => {
    const root = document.querySelector(".frame");
    function reveal() {
      for (const strip of root.querySelectorAll(
        ".segments,.chips,[role=tablist]",
      )) {
        if (strip.scrollWidth <= strip.clientWidth) continue;
        const choice = strip.querySelector(
          "[aria-pressed=true],[aria-selected=true],[aria-current=page]",
        );
        if (!choice) continue;
        const box = choice.getBoundingClientRect(),
          bounds = strip.getBoundingClientRect();
        if (box.left < bounds.left || box.right > bounds.right)
          strip.scrollLeft +=
            box.left - bounds.left - (bounds.width - box.width) / 2;
      }
    }
    const changes = new MutationObserver(reveal);
    changes.observe(root, {
      childList: true,
      subtree: true,
      attributeFilter: ["aria-pressed", "aria-current", "aria-selected"],
    });
    window.addEventListener("resize", reveal);
    reveal();
    return () => {
      changes.disconnect();
      window.removeEventListener("resize", reveal);
    };
  }, []);
}
