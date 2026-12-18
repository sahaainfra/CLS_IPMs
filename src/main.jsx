import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/inter";
import "@fontsource/noto-sans-telugu/400.css";
import "@fontsource/noto-sans-devanagari/400.css";
import "./client/design-tokens.css";
import LoginPage from "./client/modules/iam/pages/LoginPage";
import AppShell from "./client/platform/shell/AppShell";

const sessionKey = "cls:demoWorkspace";
function App() {
  const [workspace, show] = useState(
    () =>
      location.hash.startsWith("#/") &&
      sessionStorage.getItem(sessionKey) === "open" &&
      location.search !== "?expired",
  );
  const [signedOut, setSignedOut] = useState(false);
  function enter() {
    sessionStorage.setItem(sessionKey, "open");
    history.replaceState(null, "", "#/home");
    document.documentElement.lang = "en";
    show(true);
  }
  function leave(screen = "") {
    sessionStorage.removeItem(sessionKey);
    setSignedOut(!screen);
    history.replaceState(null, "", screen ? "#" + screen : location.pathname);
    show(false);
  }
  useEffect(() => {
    if (!workspace) sessionStorage.removeItem(sessionKey);
  }, [workspace]);
  return workspace ? (
    <AppShell signOut={() => leave()} accountAction={leave} />
  ) : (
    <LoginPage onSuccess={enter} signedOut={signedOut} />
  );
}
createRoot(document.getElementById("root")).render(<App />);
