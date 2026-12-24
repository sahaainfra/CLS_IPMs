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

export function usePhone(width = 767) {
  const query = useMemo(
    () => matchMedia("(max-width: " + width + "px)"),
    [width],
  );
  return useSyncExternalStore(
    (notify) => {
      query.addEventListener("change", notify);
      return () => query.removeEventListener("change", notify);
    },
    () => query.matches,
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

export function PageHeader({
  title,
  parent = "",
  back,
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
  const iconOnly =
    actions.length === 1 &&
    isValidElement(actions[0]) &&
    actions[0].type === "details";
  return (
    <header className="heading pageHeader">
      <button
        type="button"
        className="pageBack"
        aria-label={parent || t("Back")}
        onClick={back}
      >
        <ArrowLeft size={18} />
      </button>
      {parent && <span className="nonphone muted">{parent}</span>}
      <div className="pageTitle">
        <h1>{title}</h1>
        {switcher && (
          <>
            <ChevronDown size={16} />
            {switcher}
          </>
        )}
      </div>
      {status && <span className="status">{status}</span>}
      {project}
      {icon}
      <HeaderActions limit={phone && !iconOnly ? 0 : 2} t={t}>
        {actions}
      </HeaderActions>
    </header>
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
