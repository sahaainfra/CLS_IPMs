import { actionList, HeaderActions } from "./PageHeader";
export function PhoneActionBar({ children, t = (s) => s }) {
  const actions = actionList(children);
  // Keep the primary action next to the overflow button on a narrow screen.
  if (actions.length > 2) {
    const primary = actions.findIndex((item) =>
      item.props.className?.split(" ").includes("primary"),
    );
    if (primary > 0) actions.unshift(...actions.splice(primary, 1));
  }
  return (
    <div className="phoneAction">
      <HeaderActions limit={actions.length > 2 ? 1 : 2} t={t}>
        {actions}
      </HeaderActions>
    </div>
  );
}
