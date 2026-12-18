import { createRoot } from "react-dom/client";
import "@fontsource-variable/inter";
import "@fontsource/noto-sans-telugu/400.css";
import "@fontsource/noto-sans-devanagari/400.css";
import "./client/design-tokens.css";
import LoginPage from "./client/modules/iam/pages/LoginPage";
createRoot(document.getElementById("root")).render(<LoginPage />);
