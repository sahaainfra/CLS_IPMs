import { say } from "../../../shared/words/say.js";
import { Component } from "react";

const reloaded = "cls:page-reload";
// A new release removes the page files of the old one, so an open app cannot
// load them. Browsers word this error differently.
const lostFile = (error) =>
  /dynamically imported module|importing a module script|unable to preload/i.test(
    error?.message ?? "",
  );
// One reload fetches the new release. Offline the reload itself would fail.
// Queued uploads are in IndexedDB, so a reload keeps them.
function reloadOnce() {
  if (!navigator.onLine) return;
  try {
    if (Date.now() - Number(sessionStorage.getItem(reloaded)) < 60000) return;
    sessionStorage.setItem(reloaded, String(Date.now()));
  } catch {
    // Without storage a second reload could not be told from the first.
    return;
  }
  location.reload();
}
// Shows a message in place of a page that failed. `at` is the page's address:
// opening another page clears the message.
/** @extends {Component<{at?:string,home?:()=>void,children?:any},{error:any,at?:string}>} */
export class ErrorBoundary extends Component {
  state = { error: null, at: this.props.at };
  static getDerivedStateFromError(error) {
    return { error: error ?? Error("Page failed") };
  }
  static getDerivedStateFromProps({ at }, state) {
    return at === state.at ? null : { at, error: null };
  }
  componentDidCatch(error) {
    if (lostFile(error)) reloadOnce();
  }
  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="panel padBox pageError" role="alert">
        <b>{say("en","This page could not open.")}</b>
        <p lang="te">{say("te","This page could not open.")}</p>
        <div className="chips">
          <button
            className="primary"
            onClick={() =>
              // React keeps a failed page file, so only a reload loads it.
              lostFile(error)
                ? location.reload()
                : this.setState({ error: null })
            }
          >
            {say("en","Try again")} · <span lang="te">{say("te","Try again")}</span>
          </button>
          <button
            onClick={() => {
              if (this.props.home) return this.props.home();
              location.hash = "#/home";
              location.reload();
            }}
          >
            {say("en","Home")} · <span lang="te">{say("te","Home")}</span>
          </button>
        </div>
      </div>
    );
  }
}
