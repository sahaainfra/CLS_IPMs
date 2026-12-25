import { actionList, HeaderActions } from "./PageHeader";
// `note` is one line above the actions, such as the total that is approved.
export function PhoneActionBar({ children, note = null, t = (s) => s }) {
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
      {note && actions.length > 0 && <p className="actionNote">{note}</p>}
      <HeaderActions limit={actions.length > 2 ? 1 : 2} t={t}>
        {actions}
      </HeaderActions>
    </div>
  );
}
