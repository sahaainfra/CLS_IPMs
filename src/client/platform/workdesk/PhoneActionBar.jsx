import { actionList, HeaderActions } from "./PageHeader";
export function PhoneActionBar({ children, t = (s) => s }) {
  const actions = actionList(children);
  return (
    <div className="phoneAction">
      <HeaderActions limit={actions.length > 2 ? 1 : 2} t={t}>
        {actions}
      </HeaderActions>
    </div>
  );
}
