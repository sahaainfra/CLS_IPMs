import { useEffect, useRef, useState } from "react";
// The page draws a detail beside the list and one inside it, and hides one of
// them. Only the visible one loads the approval.
export function WhenVisible({ children }) {
  const box = useRef(null),
    [seen, set] = useState(false);
  useEffect(() => {
    const watch = new ResizeObserver(() => set(!!box.current?.offsetParent));
    watch.observe(box.current);
    return () => watch.disconnect();
  }, []);
  return (
    <div ref={box} className="finOnce">
      {seen && children}
    </div>
  );
}
