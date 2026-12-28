import {
  isValidElement,
  cloneElement,
  Fragment,
  Children,
  useMemo,
  useRef,
  useSyncExternalStore,
} from "react";
import {
  ArrowLeft,
  ChevronDown,
  Ellipsis,
  SlidersHorizontal,
  X,
} from "lucide-react";

import { ModuleGlyph } from "./DeskParts";

export function usePhone(width = 767) {
  const query = useMemo(
    () =>
      typeof matchMedia === "undefined"
        ? null
        : matchMedia("(max-width: " + width + "px)"),
    [width],
  );
  return useSyncExternalStore(
    (notify) => {
      if (!query) return;
      query.addEventListener("change", notify);
      return () => query.removeEventListener("change", notify);
    },
    () => query?.matches ?? false,
    () => false,
  );
}

function Sheet({
  label,
  icon,
  active = false,
  children,
  close,
  dismiss = false,
}) {
  const ref = useRef(null);
  return (
    <>
      <button
        type="button"
        className="sheetToggle"
        aria-label={label}
        aria-haspopup="dialog"
        data-active={active}
        onClick={() => ref.current.showModal()}
      >
        {icon}
      </button>
      <dialog ref={ref} aria-label={label} className="kitSheet">
        <div className="heading">
          <h2>{label}</h2>
          <button
            type="button"
            aria-label={close}
            onClick={() => ref.current.close()}
          >
            <X size={18} />
          </button>
        </div>
        <div
          className="sheetContents"
          onClick={(e) => {
            if (
              dismiss &&
              e.target instanceof Element &&
              e.target.closest("button,a")
            )
              ref.current.close();
          }}
        >
          {children}
        </div>
      </dialog>
    </>
  );
}

/** @returns {import("react").ReactElement<{className?:string}>[]} */
export function actionList(children, prefix = "") {
  const actions = [];
  // Keep fragment keys distinct from their siblings. A newly mounted submit
  // button must never reuse the Next button while its click is being handled.
  Children.forEach(children, (child, index) => {
    if (!isValidElement(child)) return;
    const key = prefix + (child.key == null ? index : "$" + child.key);
    if (child.type === Fragment)
      actions.push(...actionList(child.props.children, key + "/"));
    else actions.push(cloneElement(child, { key }));
  });
  return actions;
}
export function HeaderActions({ children, limit = 2, t = (s) => s }) {
  const actions = actionList(children);
  return (
    <>
      {actions.slice(0, limit)}
      {actions.length > limit && (
        <Sheet
          label={t("More")}
          close={t("Close")}
          dismiss
          icon={<Ellipsis size={18} />}
        >
          {actions.slice(limit)}
        </Sheet>
      )}
    </>
  );
}

/** The words of a title that may carry markup, for its tooltip. */
function plainWords(node) {
  if (node == null || typeof node === "boolean") return "";
  if (Array.isArray(node)) return node.map(plainWords).join("");
  return isValidElement(node)
    ? plainWords(/** @type {any} */ (node.props).children)
    : String(node);
}

export function PageHeader({
  title,
  glyph = null,
  headingRef = null,
  formTitle = false,
  subtitle = null,
  className = "",
  detail = null,
  parent = "",
  back = null,
  switcher = null,
  status = null,
  project = null,
  icon = null,
  primary = null,
  phoneAction = false,
  secondary = null,
  more = null,
  t = (s) => s,
}) {
  const phone = usePhone();
  const actions = actionList([
    phone && phoneAction ? null : primary,
    secondary,
    more,
  ]);
  const Container = formTitle ? "div" : "header";
  const iconOnly =
    actions.length === 1 &&
    isValidElement(actions[0]) &&
    actions[0].type === "details";
  // One band of a fixed height: logo, title and action share a centre line.
  // Whatever else belongs to the heading stands in its own row underneath.
  return (
    <>
      <Container
        className={["heading pageHeader deskHeader", className]
          .filter(Boolean)
          .join(" ")}
      >
        {back ? (
          <button
            type="button"
            className="pageBack"
            title={t("Back")}
            aria-label={parent || t("Back")}
            onClick={back}
          >
            <span className="deskGlyph" aria-hidden="true">
              {glyph || <ModuleGlyph />}
              <ArrowLeft className="deskReturn" size={14} />
            </span>
          </button>
        ) : (
          <span className="deskGlyph" aria-hidden="true">
            {glyph || <ModuleGlyph />}
          </span>
        )}
        {parent && <span className="nonphone muted">{parent}</span>}
        <div className="pageTitle" title={plainWords(title) || undefined}>
          <h1 ref={headingRef} tabIndex={headingRef ? -1 : undefined}>
            {title}
          </h1>
          {subtitle}
          {switcher && (
            <span className="deskSwitch">
              <ChevronDown size={16} aria-hidden="true" />
              {switcher}
            </span>
          )}
        </div>
        {status && <span className="status">{status}</span>}
        {project}
        {icon}
        <HeaderActions
          limit={phone && !iconOnly ? (primary && !phoneAction ? 1 : 0) : 2}
          t={t}
        >
          {actions}
        </HeaderActions>
      </Container>
      {detail && <div className="deskDetail">{detail}</div>}
    </>
  );
}

export function Toolbar({
  search,
  filters = null,
  tabs = null,
  active = false,
  filterSheet = false,
  t = (s) => s,
}) {
  const phone = usePhone();
  return (
    <div className="kitToolbar">
      {search}
      {phone || filterSheet ? (
        <Sheet
          label={t("Filters")}
          close={t("Close")}
          active={active}
          icon={<SlidersHorizontal size={18} />}
        >
          {filters}
          {!filterSheet && tabs}
        </Sheet>
      ) : (
        <>
          {filters}
          {tabs}
        </>
      )}
      {filterSheet && tabs}
    </div>
  );
}
