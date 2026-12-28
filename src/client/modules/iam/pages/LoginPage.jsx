import { ShieldCheck } from "lucide-react";
import { PageHeader } from "../../../platform/workdesk/PageHeader";
import { passwordPolicy, passwordRules } from "../../../../shared/password.js";
import { ProductName } from "../../../platform/ProductName";
import { request } from "../api/auth";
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
import { loginText, languages } from "../strings";
import "./login.css";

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
  const name = location.hash.slice(1).split("?")[0];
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
          autoComplete={
            name === "user"
              ? "username"
              : name === "pass" || name === "current"
                ? "current-password"
                : secret
                  ? "new-password"
                  : "off"
          }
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
export default function LoginPage({
  device,
  clearPin,
  onSuccess,
  account,
  onChangePassword,
  initialNotice,
}) {
  const [lang, language] = useState(
    () => sessionStorage.getItem("cls:loginLang") || localStorage.getItem("cls:loginLang") || "en",
  );
  const t = loginText(lang);
  const [step, setStep] = useState(route);
  const [values, setValues] = useState(
    /** @type {Record<string,string>} */ ({}),
  );
  const [errors, setErrors] = useState(
    /** @type {Record<string,string>} */ ({}),
  );
  const [remember, trust] = useState(false);
  const [saved, acknowledge] = useState(false);
  const [busy, setBusy] = useState(false);
  const [codes, setCodes] = useState([]);
  const [setup, setSetup] = useState({ secret: "", qr: "" });
  const [challenge, setChallenge] = useState("");
  const [user, setUser] = useState("");
  const setting = account === "pin";
  const [captcha, setCaptcha] = useState(null);
  const [minutes, setMinutes] = useState(15);
  const [resetToken, setResetToken] = useState(() =>
    new URLSearchParams(location.hash.split("?")[1]).get("token"),
  );
  const [notice, notify] = useState(
    initialNotice || (location.search === "?expired" ? "expired" : ""),
  );
  const [offer, setOffer] = useState(null);
  const [factor, select] = useState("app");
  useEffect(() => {
    if (resetToken) history.replaceState(null, "", "#reset");
  }, [resetToken]);
  useEffect(() => {
    if (step !== "enrol" || !account) return;
    request("auth/totp/setup", {})
      .then(setSetup)
      .catch((e) =>
        setErrors({ general: e.status === 409 ? "enrolled" : "invalid" }),
      );
  }, [step, account]);
  const [timer, tick] = useState(30);
  const [sent, setSent] = useState(false);

  const heading = useRef(null);
  const pinInput = useRef(null);
  const login = step === "credentials";
  const pin = step === "pin";
  const mfa = step === "mfa";
  const password = step === "reset" || step === "password";
  const otp = values.otp || "";
  const pass = values.newPass || "";
  const [policy, setPolicy] = useState(
    () => device.passwordPolicy ?? passwordPolicy(),
  );
  const rules = {
    ...passwordRules(pass, policy),
    match: !!pass && pass === values.confirm,
  };
  const sms = factor === "SMS" || factor === "email";
  function go(next, message = "") {
    setStep(next);
    setValues({});
    setErrors({});
    notify(message);
    acknowledge(false);
    setSent(false);

    tick(30);

    history.replaceState(
      null,
      "",
      location.pathname + (next === "credentials" ? "" : "#" + next),
    );
  }
  useEffect(() => {
    document.documentElement.lang = lang;
    sessionStorage.setItem("cls:loginLang", lang);
  }, [lang]);
  useEffect(() => {
    const navigate = () => {
      if (location.hash.startsWith("#reset?"))
        setResetToken(
          new URLSearchParams(location.hash.split("?")[1]).get("token"),
        );
      go(route());
    };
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
      <button type="button" className={style} disabled={busy} onClick={handler}>
        {t(label)}
      </button>
    );
  }
  function switchFactor(next) {
    select(next);
    setValues({});
    setErrors({});
  }
  async function run(fn) {
    if (busy) return;
    setBusy(true);
    setErrors({});
    try {
      await fn();
    } catch (e) {
      if (password && e.status === 422) {
        if (e.details?.passwordPolicy) setPolicy(e.details.passwordPolicy);
        return setErrors({
          newPass: e.details?.reused ? "history" : "invalid",
        });
      }
      if (password && e.status === 403)
        return setErrors(
          step === "reset" ? { newPass: "badLink" } : { current: "invalid" },
        );
      if (e.details?.passwordRequired) {
        if (pin) clearPin();
        return go("credentials", "needPassword");
      }
      if (e.details?.resendAfter) return setErrors({ general: "waitCode" });
      setMinutes(e.details?.minutesLeft ?? 15);
      if (login && e.status === 403) {
        setCaptcha(e.details?.captcha || null);
        setValues((old) => ({ ...old, answer: "" }));
        return setErrors({ pass: "loginInvalid" });
      }
      setErrors({
        general: [423, 429].includes(e.status)
          ? "locked"
          : e.status && e.status < 500
            ? "invalid"
            : "unavailable",
      });
    } finally {
      setBusy(false);
    }
  }
  function send(channel) {
    const id = login ? values.user : user;
    if (!id?.trim()) return setErrors({ user: "required" });
    return run(async () => {
      const result = await request("auth/otp/send", {
        user: id,
        channel: channel.toLowerCase(),
        ...(mfa ? { challenge } : {}),
      });
      setUser(id);
      setOffer(result);
      setChallenge(result.challenge);
      select(channel);
      go("mfa");
    });
  }
  async function submit(event) {
    event.preventDefault();
    if (login || step === "forgot") {
      const missing = /** @type {Record<string,string>} */ ({});
      if (!values.user?.trim()) missing["user"] = "required";
      if (login && captcha && !values.answer) missing.answer = "required";
      if (login && !values.pass) missing["pass"] = "required";
      if (Object.keys(missing).length) return setErrors(missing);
    }
    if (password) {
      if (step === "password" && !values.current)
        return setErrors({ current: "required" });
      if (!pass) return setErrors({ newPass: "required" });
      if (!rules.length || !rules.letter || !rules.number)
        return setErrors({ newPass: "invalid" });
      if (!rules.match) return setErrors({ confirm: "invalid" });
    }
    await run(async () => {
      if (step === "forgot") {
        await request("auth/forgot", { user: values.user });
        setSent(true);
        return;
      }
      if (password) {
        await request(step === "password" ? "auth/password" : "auth/reset", {
          current: values.current,
          code: resetToken,
          password: pass,
        });
        setResetToken(null);
        clearPin();
        onChangePassword();
        go("credentials", "changed");
        return;
      }
      if (step === "enrol") {
        await request("auth/totp/confirm", { code: otp });
        setSetup({ secret: "", qr: "" });
        setCodes((await request("auth/backup-codes", {})).codes);
        go("backup");
        return;
      }
      if (step === "backup") {
        if (saved && codes.length) await onSuccess();
        return;
      }
      const selected = localStorage.getItem("cls:loginLang") ? {language:lang} : {};
      const data = login
        ? await request("auth/login", {
            ...selected,
            user: values.user,
            password: values.pass,
            remember,
            ...(captcha
              ? { captcha: captcha.proof, answer: values.answer.trim() }
              : {}),
          })
        : pin
          ? await request(setting ? "auth/pin/set" : "auth/pin/verify", {
              ...selected,
              pin: values.pin,
            })
          : await request("auth/otp/verify", {
              ...selected,
              challenge,
              remember,
              code:
                factor === "backup"
                  ? values.useBackup?.trim().toUpperCase()
                  : otp,
            });
      if (data.challenge) {
        setChallenge(data.challenge);
        setOffer(data);
        if (login) setUser(values.user);
        select(
          data.factor === "sms"
            ? "SMS"
            : data.factor === "email"
              ? "email"
              : "app",
        );
        go("mfa");
        return;
      }
      await onSuccess();
    });
  }
  const check = (
    <label className="check">
      <input
        type="checkbox"
        checked={remember}
        onChange={(e) => trust(e.target.checked)}
      />
      {t("trust")}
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
        <ProductName />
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
        <article className={login ? "credentials" : ""}>
          {login ? (
            <header>
              <ProductName />
            </header>
          ) : (
            <button
              className="link back"
              aria-label={t("back")}
              disabled={busy}
              onClick={() =>
                account || setting ? run(onSuccess) : go("credentials")
              }
            >
              <ArrowLeft />
            </button>
          )}
          {mfa && (
            <div className="badge">
              <Shield />
            </div>
          )}
          <PageHeader formTitle glyph={<ShieldCheck size={21} />} headingRef={heading} title={t(
              pin && setting
                ? "setPin"
                : mfa && factor === "backup"
                  ? "useBackup"
                  : step,
            )} />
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
                {captcha && field("answer", false, captcha.question + "?")}
                {action("forgotLink", () => go("forgot"), "link right")}

                {check}
              </>
            )}
            {pin && (
              <>
                <p>
                  {!setting && device.pinName && (
                    <strong>{device.pinName} · </strong>
                  )}
                  {t("pinHint")}
                </p>
                <input
                  className="pin"
                  autoComplete="off"
                  ref={pinInput}
                  type="password"
                  inputMode="numeric"
                  aria-label={t("pin")}
                  aria-describedby={errors.general ? "error" : undefined}
                  value={values.pin || ""}
                  onChange={(e) =>
                    update("pin", e.target.value.replace(/\D/g, "").slice(0, 6))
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
                              : (current + n).slice(0, 6),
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
                  field("useBackup")
                ) : (
                  <>
                    <p>
                      {sms
                        ? t("via") + " " + factor + " " + offer.masked
                        : t("enter")}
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
                      onClick={() => send(factor)}
                    >
                      {t("resend")}{" "}
                      {timer > 0 ? "0:" + String(timer).padStart(2, "0") : ""}
                    </button>
                    {offer.channels
                      .filter((c) => c !== factor.toLowerCase())
                      .map((c) => (
                        <button
                          type="button"
                          disabled={timer > 0 || busy}
                          key={c}
                          className="link"
                          onClick={() => send(c === "sms" ? "SMS" : c)}
                        >
                          {t(c)}
                        </button>
                      ))}
                  </div>
                )}
                {check}
              </>
            )}
            {step === "enrol" && (
              <>
                <p>1. {t("scan")}</p>
                {setup.qr && (
                  <>
                    <div className="qr">
                      <QRCodeSVG size={128} value={setup.qr} />
                    </div>
                    <div className="row">
                      <code>{setup.secret}</code>
                      <Copy text={setup.secret} t={t} />
                    </div>
                  </>
                )}
                <p>2. {t("enter")}</p>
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
                    download="CLS-backup-codes.txt"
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
                </>
              ) : (
                <>
                  <p>{t("forgotHint")}</p>
                  {field("user")}
                </>
              ))}
            {password && (
              <>
                {step === "password" && field("current", true)}
                {field("newPass", true)}
                {field("confirm", true)}
                <div aria-live="polite">
                  {Object.entries(rules).map(([rule, ok]) => (
                    <div className={ok ? "good" : ""} key={rule}>
                      {ok ? "✓" : "○"}{" "}
                      {t(rule).replace("8", String(policy.minLength))}
                    </div>
                  ))}
                  <p>{t("history")}</p>
                </div>
              </>
            )}
            {errors.general && (
              <small role="alert" id="error">
                {t(errors.general).replace("15", String(minutes))}
              </small>
            )}
            {!sent && (
              <button
                className="primary"
                disabled={
                  busy ||
                  (step === "backup" && (!saved || !codes.length)) ||
                  (step === "enrol" && !setup.secret)
                }
              >
                {t(pin && setting ? "setPin" : primary)}
              </button>
            )}
            {login && device.hasPin && (
              <button
                type="button"
                className="pinOption"
                onClick={() => go("pin")}
              >
                <Shield size={17} />
                {t("usePin")}
              </button>
            )}
            {login && (
              <div className="row">
                {device.channels?.includes("sms") &&
                  action("sms", () => send("SMS"), "link")}
                {device.channels?.includes("email") &&
                  action("email", () => send("email"), "link")}
              </div>
            )}
            {pin && !setting && action("instead", () => go("credentials"))}
            {mfa &&
              offer?.factors?.includes("backup") &&
              (factor === "backup"
                ? action("auth", () => switchFactor("app"))
                : action("useBackup", () => switchFactor("backup")))}
            {step === "forgot" &&
              action("return", () => go("credentials"), "link")}
          </form>
          <nav aria-label={t("language")}>
            <strong>{t("language")}</strong>
            {Object.entries(languages).map(([code, label]) => (
              <button
                key={code}
                lang={code}
                aria-pressed={lang === code}
                onClick={() => {localStorage.setItem("cls:loginLang", code);language(code)}}
              >
                {label}
              </button>
            ))}
          </nav>
          <footer>
            <div>{t("help")}</div>
          </footer>
        </article>
      </section>
    </main>
  );
}
