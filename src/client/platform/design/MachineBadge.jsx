import { FileText, Fuel, TriangleAlert } from "lucide-react";
import { machineIcon } from "./machineIcon";
import { CONSTRUCTION_GLYPHS } from "./construction-icons";
import { iconMap } from "./icon-map";
import "./machine.css";
export function MachineBadge({
  machine = {},
  size = 40,
  icon = machineIcon(machine),
}) {
  const Symbol = { FileText, Fuel, TriangleAlert }[icon];
  return (
    <span
      className={"machineBadge badge" + size}
      aria-hidden="true"
      data-testid={"icon-" + icon}
    >
      {Symbol ? (
        <Symbol strokeWidth={1.75} />
      ) : (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinejoin="round"
          strokeLinecap="round"
        >
          {Object.hasOwn(iconMap, icon) && CONSTRUCTION_GLYPHS[icon]}
        </svg>
      )}
    </span>
  );
}
