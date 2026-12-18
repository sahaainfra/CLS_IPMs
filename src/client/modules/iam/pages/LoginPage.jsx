import { useState, useEffect, useRef } from "react";
import {
  Camera,
  MessageSquare,
  Check,
  HardHat,
  Users,
  Shield,
  Eye,
  EyeOff,
  ArrowLeft,
  Delete,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { words, languages } from "../strings";
import "./login.css";

const codes = [
  "4827-1923",
  "7194-2601",
  "3826-4481",
  "9043-2651",
  "1632-0974",
  "5120-3768",
];
const key = "JBSWY3DPEHPK3PXP";
const screens = [
  "credentials",
  "pin",
  "mfa",
  "enrol",
  "backup",
  "forgot",
  "reset",
  "password",
];
/** @type {Array<[typeof Camera,string]>} */
const features = [
  [Camera, "photos"],
  [MessageSquare, "chat"],
  [Check, "approve"],
  [HardHat, "mobile"],
];
function route() {
  const name = location.hash.slice(1);
  return screens.includes(name) ? name : "credentials";
}
function Field({
  name,
  t,
  value,
  onChange,
  secret = false,
  error = "",
  suffix = "",
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="field">
      <label htmlFor={name}>
        {t(name)} {suffix}
      </label>
      <div className="control">
        {secret ? <Shield /> : <Users />}
        <input
          id={name}
          autoComplete="off"
          type={secret && !visible ? "password" : "text"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={!!error}
          aria-describedby={error ? name + "-error" : undefined}
        />
        {secret && (
          <button
            type="button"
            className="link eye"
            aria-label={t(visible ? "hide" : "show")}
            onClick={() => setVisible(!visible)}
          >
            {visible ? <EyeOff /> : <Eye />}
          </button>
        )}
      </div>
      {error && (
        <small role="alert" id={name + "-error"}>
          {t(error)}
        </small>
      )}
    </div>
  );
}
function Digits({ t, value, change, invalid }) {
  return (
    <div className="digits">
      {Array.from({ length: 6 }, (_, i) => (
        <span
          key={i}
          aria-hidden="true"
          className={value.length === i ? "active" : ""}
        >
          {value[i]}
        </span>
      ))}
      <input
        aria-label={t("mfa")}
        aria-invalid={invalid}
        aria-describedby={invalid ? "error" : undefined}
        autoComplete="one-time-code"
        inputMode="numeric"
        value={value}
        onChange={(e) => change(e.target.value.replace(/\D/g, "").slice(0, 6))}
      />
    </div>
  );
}
function Copy({ t, text }) {
  const [status, setStatus] = useState("copy");
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setStatus("copied");
    } catch {
      setStatus("manual");
    }
  }
  return (
    <button type="button" onClick={copy} aria-live="polite">
      {t(status)}
    </button>
  );
}
export default function LoginPage() {
  const [lang, language] = useState("en");
  const t = (name) => words[name][Object.keys(languages).indexOf(lang)];
  const [step, setStep] = useState(route);
  const [values, setValues] = useState(
    /** @type {Record<string,string>} */ ({}),
  );
  const [errors, setErrors] = useState(
    /** @type {Record<string,string>} */ ({}),
  );
  const [remember, trust] = useState(false);
  const [saved, acknowledge] = useState(false);
  const [attempts, count] = useState(0);
  const [notice, notify] = useState(
    location.search === "?expired" ? "expired" : "",
  );
  const [factor, select] = useState("WhatsApp");
  const [timer, tick] = useState(45);
  const [sent, setSent] = useState(false);
  const [sample, setSample] = useState("482719");
  const heading = useRef(null);
  const pinInput = useRef(null);
  const login = step === "credentials";
  const pin = step === "pin";
  const mfa = step === "mfa";
  const password = step === "reset" || step === "password";
  const otp = values.otp || "";
  const pass = values.newPass || "";
  const rules = {
    length: pass.length >= 8,
    number: /\d/.test(pass),
    match: !!pass && pass === values.confirm,
  };
  const sms = factor === "SMS" || factor === "WhatsApp";
  function go(next, message = "") {
    setStep(next);
    setValues({});
    setErrors({});
    notify(message);
    acknowledge(false);
    setSent(false);
    select("WhatsApp");
    tick(45);
    setSample("482719");
    history.replaceState(
      null,
      "",
      location.pathname +
        (next === "credentials" || next === "success" ? "" : "#" + next),
    );
  }
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  useEffect(() => {
    const navigate = () => go(route());
    window.addEventListener("hashchange", navigate);
    return () => window.removeEventListener("hashchange", navigate);
  }, []);
  useEffect(() => {
    window.scrollTo(0, 0);
    heading.current.focus({ preventScroll: true });
  }, [step]);
  useEffect(() => {
    if (!mfa || !sms || !timer) return;
    const id = setTimeout(() => tick(timer - 1), 1000);
    return () => clearTimeout(id);
  }, [timer, mfa, sms]);
  function update(name, value) {
    setValues((previous) => ({ ...previous, [name]: value }));
    setErrors((previous) => ({ ...previous, [name]: "", general: "" }));
  }
  function field(name, secret = false, suffix = "") {
    return (
      <Field
        name={name}
        t={t}
        value={values[name] || ""}
        onChange={(v) => update(name, v)}
        secret={secret}
        error={errors[name]}
        suffix={suffix}
      />
    );
  }
  function action(label, handler, style = "") {
    return (
      <button type="button" className={style} onClick={handler}>
        {t(label)}
      </button>
    );
  }
  function switchFactor(next) {
    select(next);
    tick(45);
    update("otp", "");
    setValues({});
    setErrors({});
    setSample(String(100000 + Math.floor(Math.random() * 900000)));
  }
  function submit(event) {
    event.preventDefault();
    const missing = /** @type {Record<string,string>} */ ({});
    if (login || step === "forgot") {
      if (!values.user?.trim()) missing.user = "required";
      if (login && !values.pass) missing.pass = "required";
      if (login && attempts >= 2 && values.captcha !== "7428")
        missing.captcha = "invalid";
      if (Object.keys(missing).length) {
        setErrors(missing);
        count(attempts + 1);
        return;
      }
      if (!login) {
        setSent(true);
        return;
      }
      count(0);
      go("mfa");
      return;
    }
    if (password) {
      if (!Object.values(rules).every(Boolean)) {
        setErrors({ confirm: "invalid" });
        return;
      }
      go("credentials", "changed");
      return;
    }
    if (step === "backup" && !saved) return;
    if (
      (pin && values.pin !== "1234") ||
      (step === "enrol" && otp !== "482719") ||
      (mfa &&
        (factor === "backup"
          ? !codes.includes(values.useBackup)
          : otp !== sample))
    ) {
      setErrors(
        factor === "backup" ? { useBackup: "invalid" } : { general: "invalid" },
      );
      return;
    }
    go(step === "enrol" ? "backup" : "success");
  }
  const logo = (
    <div className="logo">
      <span>
        <svg
          width="28"
          height="28"
          viewBox="0 0 28 28"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M3 25h11M6 25V5h19M9 25V5m0 5 6-5m5 0v7" />
          <rect x="17" y="12" width="6" height="5" rx="1" />
        </svg>
      </span>
      <div>
        <strong>{t("brand")}</strong>
        <div>{t("sub")}</div>
      </div>
    </div>
  );
  const check = (
    <label className="check">
      <input
        type="checkbox"
        checked={remember}
        onChange={(e) => trust(e.target.checked)}
      />
      {mfa ? (
        t("trust")
      ) : (
        <>
          <span className="small">{t("phone")}</span>
          <span className="wide">{t("computer")}</span>
        </>
      )}
    </label>
  );
  const digits = (
    <Digits
      t={t}
      value={otp}
      invalid={!!errors.general}
      change={(v) => update("otp", v)}
    />
  );
  const primary = login
    ? "credentials"
    : pin
      ? "credentials"
      : password
        ? "save"
        : mfa
          ? "verify"
          : step === "forgot"
            ? "link"
            : "next";
  return (
    <main>
      <aside>
        {logo}
        <h2>{t("tag")}</h2>
        {features.map(([Icon, name]) => (
          <div className="feature" key={name}>
            <span>
              <Icon size={20} />
            </span>
            {t(name)}
          </div>
        ))}
        <footer>{t("projects")}</footer>
      </aside>
      <section>
        <article>
          {login ? (
            <header>{logo}</header>
          ) : (
            step !== "success" && (
              <button
                className="link back"
                aria-label={t("back")}
                onClick={() =>
                  go(
                    step === "enrol"
                      ? "mfa"
                      : step === "backup"
                        ? "enrol"
                        : "credentials",
                  )
                }
              >
                <ArrowLeft />
              </button>
            )
          )}
          {mfa && (
            <div className="badge">
              <Shield />
            </div>
          )}
          <h1 ref={heading} tabIndex={-1}>
            {t(mfa && factor === "backup" ? "useBackup" : step)}
          </h1>
          {notice && (
            <p role="status" className="notice">
              {t(notice)}
            </p>
          )}
          <form onSubmit={submit} autoComplete="off">
            {login && (
              <>
                <p>{t("hint")}</p>
                {field("user")}
                {field("pass", true)}
                {action("forgot", () => go("forgot"), "link right")}
                {attempts >= 2 && field("captcha", false, "7428")}
                {check}
              </>
            )}
            {pin && (
              <>
                <p>Ravi Sahaa · {t("demo")} · 1234</p>
                <input
                  className="pin"
                  ref={pinInput}
                  type="password"
                  inputMode="numeric"
                  aria-label={t("pin")}
                  aria-describedby={errors.general ? "error" : undefined}
                  value={values.pin || ""}
                  onChange={(e) =>
                    update("pin", e.target.value.replace(/\D/g, "").slice(0, 8))
                  }
                />
                <div className="pad">
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9, null, 0, "erase"].map((n) =>
                    n === null ? (
                      <span key="space" />
                    ) : (
                      <button
                        type="button"
                        key={n}
                        aria-label={n === "erase" ? t("erase") : String(n)}
                        onClick={() => {
                          const current = values.pin || "";
                          update(
                            "pin",
                            n === "erase"
                              ? current.slice(0, -1)
                              : (current + n).slice(0, 8),
                          );
                          pinInput.current.focus();
                        }}
                      >
                        {n === "erase" ? <Delete /> : n}
                      </button>
                    ),
                  )}
                </div>
              </>
            )}
            {mfa && (
              <>
                {factor === "backup" ? (
                  field("useBackup", false, codes[0])
                ) : (
                  <>
                    <p>
                      {sms ? t("via") + " " + factor : t("mfa")} ·{" "}
                      <b>{sample}</b>
                    </p>
                    {digits}
                  </>
                )}
                {sms && (
                  <div className="row">
                    <button
                      type="button"
                      disabled={timer > 0}
                      className="link"
                      onClick={() => switchFactor(factor)}
                    >
                      {t("resend")}{" "}
                      {timer > 0 ? "0:" + String(timer).padStart(2, "0") : ""}
                    </button>
                    <button
                      type="button"
                      className="link"
                      onClick={() =>
                        switchFactor(factor === "SMS" ? "WhatsApp" : "SMS")
                      }
                    >
                      {t("send")} {factor === "SMS" ? "WhatsApp" : "SMS"}
                    </button>
                  </div>
                )}
                {check}
              </>
            )}
            {step === "enrol" && (
              <>
                <p>{t("scan")}</p>
                <div className="qr">
                  <QRCodeSVG
                    size={128}
                    value={"otpauth://totp/CLS-Demo?secret=" + key}
                  />
                </div>
                <div className="row">
                  <code>{key}</code>
                  <Copy text={key} t={t} />
                </div>
                <p>{t("enter")} 482719</p>
                {digits}
              </>
            )}
            {step === "backup" && (
              <>
                <div className="codes">
                  {codes.map((code) => (
                    <code key={code}>{code}</code>
                  ))}
                </div>
                <div className="row">
                  <Copy t={t} text={codes.join("\n")} />
                  <a
                    download="demo-codes.txt"
                    href={
                      "data:text/plain;charset=utf-8," +
                      encodeURIComponent(codes.join("\n"))
                    }
                  >
                    {t("download")}
                  </a>
                </div>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={saved}
                    onChange={(e) => acknowledge(e.target.checked)}
                  />
                  {t("saved")}
                </label>
              </>
            )}
            {step === "forgot" &&
              (sent ? (
                <>
                  <p role="status">{t("sent")}</p>
                  {action("open", () => go("reset"), "primary")}
                </>
              ) : (
                <>
                  <p>{t("forgotHint")}</p>
                  {field("user")}
                </>
              ))}
            {password && (
              <>
                {field("newPass", true)}
                {field("confirm", true)}
                <div aria-live="polite">
                  {Object.entries(rules).map(([rule, ok]) => (
                    <div className={ok ? "good" : ""} key={rule}>
                      {ok ? "✓" : "○"} {t(rule)}
                    </div>
                  ))}
                </div>
              </>
            )}
            {errors.general && (
              <small role="alert" id="error">
                {t(errors.general)}
              </small>
            )}
            {!sent && step !== "success" && (
              <button
                className="primary"
                disabled={step === "backup" && !saved}
              >
                {t(primary)}
              </button>
            )}
            {login && (
              <button
                type="button"
                className="pinOption"
                onClick={() => go("pin")}
              >
                <Shield size={17} />
                {t("usePin")}
              </button>
            )}
            {pin && action("instead", () => go("credentials"))}
            {mfa && (
              <>
                {sms ? (
                  action("auth", () => switchFactor("app"))
                ) : (
                  <button type="button" onClick={() => switchFactor("SMS")}>
                    {t("send")} SMS
                  </button>
                )}
                {factor !== "backup" &&
                  action("useBackup", () => switchFactor("backup"))}
                {factor === "app" && action("setup", () => go("enrol"), "link")}
              </>
            )}
            {step === "forgot" &&
              action("return", () => go("credentials"), "link")}
            {step === "success" && (
              <>
                {action("password", () => go("password"))}
                {action("setup", () => go("enrol"))}
                {action(
                  "out",
                  () => {
                    trust(false);
                    go("credentials", "signedOut");
                  },
                  "primary",
                )}
              </>
            )}
          </form>
          <nav aria-label={t("language")}>
            <strong>{t("language")}</strong>
            {Object.entries(languages).map(([code, label]) => (
              <button
                key={code}
                lang={code}
                aria-pressed={lang === code}
                onClick={() => language(code)}
              >
                {label}
              </button>
            ))}
          </nav>
          <footer>
            {t("demo")}
            <div>{t("help")}</div>
          </footer>
        </article>
      </section>
    </main>
  );
}
