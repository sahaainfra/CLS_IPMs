import { flushSync } from "react-dom";
import { useId, useRef, useState } from "react";
import {
  Box,
  Building2,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Calculator,
  Folder,
  GraduationCap,
  Receipt,
  FileCheck2,
  ChartColumn,
  LogOut,
  MessageCircleWarning,
  ScanLine,
  HardHat,
  House,
  Landmark,
  ListChecks,
  MessageSquare,
  Package,
  Ruler,
  Settings,
  ShoppingCart,
  Truck,
  UserRound,
  Users,
  Warehouse,
  Wrench,
  ShieldCheck,
} from "lucide-react";

const glyphs = {
  home: House,
  work: ListChecks,
  "my-day": CalendarDays,
  calendar: CalendarDays,
  att: CalendarDays,
  leave: CalendarDays,
  collab: MessageSquare,
  me: UserRound,
  hr: Users,
  labour: Users,
  "my-hr": Users,
  "my-team": Users,
  payroll: Calculator,
  pay: Calculator,
  expenses: Calculator,
  iam: ShieldCheck,
  account: UserRound,
  settings: Settings,
  admin: Settings,
  core: Settings,
  mdm: Package,
  proj: Building2,
  plan: ClipboardList,
  bud: Calculator,
  est: Ruler,
  finance: Landmark,
  proc: ShoppingCart,
  inv: Warehouse,
  ctr: HardHat,
  plant: Wrench,
  rmc: Truck,
  reports: ClipboardList,
  field: ScanLine,
  site: HardHat,
  safety: ShieldCheck,
  quality: ListChecks,
  training: GraduationCap,
  performance: ChartColumn,
  grievances: MessageCircleWarning,
  disciplinary: ShieldCheck,
  exit: LogOut,
  bill: Receipt,
  billing: Receipt,
  welcome: House,
  "mis-close": FileCheck2,
  budgets: Calculator,
  drawings: Ruler,
  engg: Ruler,
  bim: Box,
  tenders: ClipboardList,
  bd: ClipboardList,
  shut: Package,
  agentic: ListChecks,
  ui: Settings,
};
const adminGlyphs = {
  items: Package,
  "master-data": Package,
  "rate-analyses": Calculator,
  "rate-library": Calculator,
  "schedule-of-rates": Calculator,
  "financial-years": Landmark,
  "cost-centres": Landmark,
  partners: Building2,
  projects: Building2,
  organisation: Building2,
  "org-chart": Users,
  security: ShieldCheck,
  "effective-access": ShieldCheck,
  "approval-matrix": ListChecks,
  "company-holidays": CalendarDays,
  holidays: CalendarDays,
  users: Users,
  roles: ShieldCheck,
  assignments: Users,
  dashboards: ChartColumn,
};
export function moduleGlyph(path) {
  const [, part, page] = path.split(/[/?]/);
  if (part === "admin" && Object.hasOwn(adminGlyphs, page))
    return adminGlyphs[page];
  return Object.hasOwn(glyphs, part) ? glyphs[part] : Folder;
}
export function ModuleGlyph() {
  const Icon = moduleGlyph(
    typeof location === "undefined" ? "" : location.hash,
  );
  return <Icon size={20} aria-hidden="true" />;
}

export function RecordLink({ children, onOpen, icon: Icon = Building2 }) {
  if (!onOpen) return <strong>{children}</strong>;
  return (
    <button type="button" className="deskRecord" onClick={onOpen}>
      <Icon size={17} aria-hidden="true" />
      <span>{children}</span>
      <ChevronRight size={15} aria-hidden="true" />
    </button>
  );
}

export function DeskSection({
  title,
  icon: Icon,
  summary = null,
  className = "",
  count = null,
  initial = true,
  children,
}) {
  const [expanded, set] = useState(initial);
  const id = useId(),
    trigger = useRef(null);
  return (
    <section
      className={["deskSection", className].filter(Boolean).join(" ")}
      onInvalidCapture={() => {
        // Reveal the first invalid field before the browser attempts focus.
        if (!expanded) flushSync(() => set(true));
      }}
      onKeyDown={(e) => {
        if (
          expanded &&
          !e.defaultPrevented &&
          e.key === "Escape" &&
          e.target instanceof Element &&
          e.target.closest("dialog") === e.currentTarget.closest("dialog")
        ) {
          e.stopPropagation();
          set(false);
          trigger.current.focus();
        }
      }}
    >
      <h2>
        <button
          ref={trigger}
          className="deskToggle"
          type="button"
          aria-expanded={expanded}
          aria-controls={id}
          onClick={() => set((v) => !v)}
        >
          <Icon size={18} aria-hidden="true" />
          <span>{title}</span>
          {count != null && <span className="deskCount">{count}</span>}
          {summary && <small>{summary}</small>}
          <ChevronDown aria-hidden="true" size={16} />
        </button>
      </h2>
      <div id={id} hidden={!expanded}>
        {children}
      </div>
    </section>
  );
}

export function DeskTabs({
  label = undefined,
  children,
  navigation = false,
  className = "",
  ...attributes
}) {
  const Element = navigation ? "nav" : "div";
  return (
    <Element
      role={navigation ? undefined : "group"}
      aria-label={label}
      {...attributes}
      className={["deskTabs", "chips", className].filter(Boolean).join(" ")}
      onKeyDown={(e) => {
        const keys = ["ArrowLeft", "ArrowRight", "Home", "End"];
        if (!keys.includes(e.key) || !(e.target instanceof HTMLButtonElement))
          return;
        const buttons = Array.from(
          e.currentTarget.querySelectorAll("button:enabled"),
        );
        const at = buttons.indexOf(e.target);
        if (at < 0) return;
        e.preventDefault();
        const i =
          e.key === "Home"
            ? 0
            : e.key === "End"
              ? buttons.length - 1
              : (at + buttons.length + (e.key === "ArrowLeft" ? -1 : 1)) %
                buttons.length;
        const next = buttons[i];
        if (next instanceof HTMLButtonElement) next.focus();
      }}
    >
      {children}
    </Element>
  );
}
