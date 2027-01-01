import {resetWords} from "./client/platform/liveWords";
import { LanguageProvider } from "./client/platform/LanguagePicker";
import { lazy, Suspense, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/inter";
import "@fontsource/noto-sans-telugu/400.css";
import "@fontsource/noto-sans-telugu/600.css";
import "@fontsource/noto-sans-telugu/700.css";
import "@fontsource/noto-sans-devanagari/400.css";
import "./client/design-tokens.css";
import LoginPage from "./client/modules/iam/pages/LoginPage";
import { ErrorBoundary } from "./client/platform/shell/ErrorBoundary";
import AppShell from "./client/platform/shell/AppShell";

import { applySavedTheme, applyTheme } from "./client/platform/theme";
import { request } from "./client/modules/iam/api/auth";
applySavedTheme();
const CheckPaper = lazy(() => import("./client/modules/core/CheckPaper"));
// The code of a paper opens its check page, with or without a login.
const checkCode = location.hash.match(/^#check\?([\w-]{10,60})$/)?.[1];
const VendorOrder = lazy(() => import("./client/modules/proc/VendorOrder"));
// The page of a vendor, opened without a login by the message it was sent.
const vendorSecret = location.hash.match(/^#vendor-order\?([0-9a-f]{64})$/)?.[1];
// The letter of a subcontractor opens from its link without a login.
const AnswerBalance = lazy(
  () => import("./client/modules/ctr/AnswerBalance"),
);
const letterLink = location.hash.match(/^#statement\?([a-f0-9]{64})$/)?.[1];
const ConsultantPortal = lazy(() => import("./client/modules/qa/ConsultantPortal"));
const onlyWitness = (actor) =>
  actor.permissions?.includes("qa.consultant.witness") && !actor.permissions.includes("ui.home.view");
function App() {
  const [device, setDevice] = useState({});
  const [actor, setActor] = useState(undefined);
  const [account, showAccount] = useState("");
  const [notice, notify] = useState("");
  function leave(message) {
    resetWords();
    history.replaceState(null, "", location.pathname);
    showAccount("");
    notify(message);
    setActor(null);
  }
  function enter(data) {
    setDevice(data);
    document.documentElement.lang = data.language;
    history.replaceState(null, "", "#/home");
    showAccount("");
    setActor(data);
  }
  useEffect(() => {
    request("me")
      .then((data) => {
        setDevice(data);
        if (location.hash.startsWith("#reset?")) setActor(null);
        else if (!location.hash.startsWith("#/")) enter(data);
        else setActor(data);
      })
      .catch((e) => {
        setDevice(e.details || {});
        setActor(null);
      });
  }, []);
  const theme = actor?.theme;
  useEffect(() => {
    if (theme) applyTheme(theme);
  }, [theme]);
  useEffect(() => {
    if (!actor) return;
    function refresh() {
      request("me")
        .then((data) => {
          if (data.userId !== actor.userId) leave("expired");
          else if (JSON.stringify(data) !== JSON.stringify(actor))
            setActor(data);
        })
        .catch((e) => {
          if (e.status === 401 || e.status === 403) leave("expired");
        });
    }
    window.addEventListener("focus", refresh);
    const interval = setInterval(refresh, 60000);
    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", refresh);
    };
  }, [actor]);
  async function logout() {
    try {
      await request("auth/logout", {});
    } catch (e) {
      if (e.status !== 401) {
        window.alert("Sign out failed. Please try again.");
        return;
      }
    }
    leave("signedOut");
  }
  if (actor === undefined) return null;
  // A person of the client has one page of their own and nothing of the ERP around it.
  if (actor && !account && onlyWitness(actor))
    return (
      <LanguageProvider actor={actor} setActor={setActor}>
        <Suspense fallback={null}>
          <ConsultantPortal actor={actor} signOut={logout} />
        </Suspense>
      </LanguageProvider>
    );
  if (actor && !account)
    return (
      <LanguageProvider actor={actor} setActor={setActor}>
      <AppShell
        actor={actor}
        signOut={logout}
        accountAction={(screen) => {
          history.replaceState(null, "", "#" + screen);
          showAccount(screen);
        }}
      />
      </LanguageProvider>
    );
  return (
    <LoginPage
      device={device}
      clearPin={() => setDevice((old) => ({ ...old, hasPin: false }))}
      account={account}
      onSuccess={async () => enter(await request("me"))}
      onChangePassword={() => leave("changed")}
      initialNotice={notice}
    />
  );
}
createRoot(document.getElementById("root")).render(
  <ErrorBoundary>
    {vendorSecret ? (
      <Suspense fallback={null}>
        <VendorOrder secret={vendorSecret} />
      </Suspense>
    ) : checkCode ? (
      <Suspense fallback={null}>
        <CheckPaper code={checkCode} />
      </Suspense>
    ) : letterLink ? (
      <Suspense fallback={null}>
        <AnswerBalance link={letterLink} />
      </Suspense>
    ) : (
      <App />
    )}
  </ErrorBoundary>,
);
