import {translateWord} from "../../../shared/words/say.js";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/inter";
import "@fontsource/noto-sans-telugu/400.css";
import "@fontsource/noto-sans-telugu/600.css";
import "@fontsource/noto-sans-telugu/700.css";
import "../../design-tokens.css";
import AppShell from "./AppShell";
function Demo() {
  const [signedOut, leave] = useState(false);
  function signOut() {
    history.replaceState(null, "", "#/home");
    if (location.pathname.startsWith("/src/client/platform/shell/"))
      location.assign("/");
    else leave(true);
  }
  if (signedOut)
    return (
      <div className="frame padBox">
        <h1>{translateWord("Signed out of the demo")}</h1>
        <button onClick={() => leave(false)}>{translateWord("Open demo workspace")}</button>
      </div>
    );
  return <AppShell signOut={signOut} />;
}
createRoot(document.getElementById("root")).render(<Demo />);
