import { chooseLanguage, preference } from "../core/words.js";
import { passwordCheck } from "./loginLimits.js";
import {directoryPage,requiresMfa} from "./directory.js";
import { accountPage, roleRows, saveProfile, scope } from "./account.js";
import { iamHome } from "./home.js";
import { readAccess } from "./access.js";
import { passwordPolicy, passwordRules } from "../../../shared/password.js";
import { demoProjects } from "../core/demo.js";
import { codeOptions } from "../core/numbering/service.js";
import { validate } from "./validators.js";
import { repository } from "./repository.js";
import { randomInt, randomBytes } from "node:crypto";
import { TOTP, Secret } from "otpauth";
import {
  hash,
  matches,
  token,
  digest,
  box,
} from "../../platform/auth/crypto.js";
import {
  cookie,
  minute,
  day,
  securityCookies,
} from "../../platform/auth/index.js";
import { can, identity } from "../../platform/authz/index.js";
import { transaction } from "../../platform/db/index.js";
import { writeAudit } from "../../platform/audit/index.js";
import { isEnabled } from "../core/flags.js";
import { readTheme } from "../core/theme.js";
const fail = (status, message) => ({ status, message });
const invalid = fail(403, "Invalid or expired credentials");
const locked = (minutesLeft) => ({
  ...fail(423, "Temporarily locked"),
  details: { minutesLeft },
});
const ok = { data: { ok: true } };
const iso = (n) => new Date(n).toISOString();

export function service({ db, config, key, clock = Date.now, deliver }) {
  const sessionActor = (actor) => ({
    ...actor,
    ...preference({db,config},actor),
    company: db
      .prepare("SELECT name FROM core_companies WHERE id=?")
      .get(actor.companyId)?.name,
    projects: demoProjects({ db, config }, actor).filter((p) =>
      can(actor, "iam.session.view", { projectId: p.code }),
    ),
    theme: readTheme({ db, config }, actor.companyId).theme,
    codeSeries: codeOptions(db, config, actor),
    revisionDemo: !!config.demo && actor.companyId === "CLS",
    flags: [
      "ff.core.words1",
  "ff.core.words2",
      "ff.workflow.protocol",
      "ff.core.revisions",
      "ff.core.files",
      "ff.core.numbering",
      "ff.ui.home",
      "ff.ui.p0307",
      "ff.plant.p1709",
      "ff.plant.p1710",
      "ff.fin.p2319",
      "ff.fin.p2357",
    ].filter((key) => isEnabled(db, key, config.mode, actor.companyId)),
  });
  const crypto = box(key);
  const records = repository(db);
  const { get, run } = records;
  const dummy = hash(token());
  function perform(req, res, action, permission) {
    if (action === "profile") return { data: saveProfile(db,req,iso(clock())) };
    const body = req.body ?? {};
    if (
      action === "reset" &&
      body.code !== undefined &&
      body.token === undefined &&
      typeof body === "object"
    )
      body.token = body.code;
    const time = clock(),
      now = iso(time);
    if (!isEnabled(db, "ff.iam.p0203", config.mode, req.actor?.companyId))
      return fail(404, "Not enabled");
    if (
      req.query.projectId !== undefined &&
      (typeof req.query.projectId !== "string" || !req.query.projectId.trim())
    )
      return fail(422, "Invalid project");
    function deviceInfo() {
      const registered = records.device(
        digest(cookie(req, "cls_device")),
        time,
      );
      return {
        passwordPolicy: passwordPolicy(
          req.actor
            ? records.policy(req.actor.companyId)?.min_length
            : undefined,
        ),
        hasPin: !!registered,
        pinName: registered
          ? records.user(registered.user_id)?.name
          : undefined,
        channels: ["sms", "email"],
      };
    }
    if (permission && !req.actor) {
      const details =
        action === "me"
          ? {
              ...deviceInfo(),
            }
          : {};
      return { ...fail(401, "Sign in required"), details };
    }
    if (
      permission &&
      !can(
        req.actor,
        permission,
        req.query.projectId ? { projectId: req.query.projectId } : {},
      )
    )
      return fail(403, "Access denied");
    if (!validate(action, body)) return fail(422, "Check the supplied fields");
    if (action === "language") {
      const owner = req.get("X-Upload-Owner");
      if (owner && owner !== encodeURIComponent(JSON.stringify([req.actor.companyId, req.actor.userId])))
        return fail(403, "Wrong session");
      if (Object.keys(body).some((key) => key !== "language") || Object.keys(req.query).length)
        return fail(403, "Change only your own language");
      chooseLanguage({db,config},req.actor,body.language,iso(clock()));
      return { data: preference({db,config},req.actor) };
    }
    if (action === "me")
      return {
        data: {
          ...sessionActor(req.actor),
          ...deviceInfo(),
        },
      };
    const login = body.user?.trim().toLowerCase();
    const device = digest(cookie(req, "cls_device"));
    const userId = req.actor?.userId;
    let uid = userId,
      challenge,
      phone;
    if (["send", "login", "forgot"].includes(action)) {
      uid = records.byLogin(login);
    } else if (action === "verify" || action === "reset") {
      challenge = records.challenge(
        digest(action === "verify" ? body.challenge : body.token),
        time,
      );
      if (
        !challenge ||
        !(action === "reset"
          ? challenge.purpose === "reset"
          : ["otp", "mfa"].includes(challenge.purpose))
      )
        return invalid;
      uid = challenge.user_id;
    } else if (action === "pinVerify") {
      phone = records.device(device, time);
      if (!phone) return invalid;
      uid = phone.user_id;
    }
    let user = uid && records.user(uid);
    if (user?.demo && !config.demo) user = null;
    const event = (name, info = {}) =>
      writeAudit(
        db,
        user.company_id,
        "iam_security",
        user.id,
        null,
        { event: name, ...info },
        user.id,
      );
    function throttle(subject, limit, duration = 15 * minute) {
      const id = digest(
        (subject.startsWith("cooldown:") ? "otp" : action) + ":" + subject,
      );
      const old = get("SELECT * FROM iam_limits WHERE id=?", id);
      if (old?.expires_at > time) {
        if (old.hits >= limit) return true;
        run(
          "UPDATE iam_limits SET hits=hits+1,updated_at=?,version=version+1 WHERE id=?",
          now,
          id,
        );
      } else
        run(
          "INSERT INTO iam_limits(id,hits,expires_at,created_at,updated_at,created_by,updated_by) VALUES(?,1,?,?,?,'system','system') ON CONFLICT(id) DO UPDATE SET hits=1,expires_at=excluded.expires_at,updated_at=excluded.updated_at,version=iam_limits.version+1",
          id,
          time + duration,
          now,
          now,
        );
      return false;
    }
    if (["send", "login", "forgot"].includes(action)) {
      const limited =
        throttle("ip:" + req.ip, action === "login" ? 100 : 50) ||
        (action !== "login" && throttle("login:" + (uid || login), 6));
      if (limited)
        return action === "forgot" ? ok : fail(429, "Try again later");
    }
    if (user && !isEnabled(db, "ff.iam.p0203", config.mode, user.company_id))
      user = null;
    if (user && ["login", "send", "forgot"].includes(action))
      event("request", { action });
    function issue(purpose, value, duration, session = null) {
      const raw = token();
      run(
        `INSERT INTO iam_challenges(id,company_id,user_id,purpose,proof,expires_at,session_id,created_at,updated_at,created_by,updated_by)
 VALUES (?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(user_id,purpose) DO UPDATE SET id=excluded.id,proof=excluded.proof,expires_at=excluded.expires_at,session_id=excluded.session_id,updated_at=excluded.updated_at,version=iam_challenges.version+1`,
        digest(raw),
        user.company_id,
        user.id,
        purpose,
        value,
        time + duration,
        session,
        now,
        now,
        user.id,
        user.id,
      );
      event("issued", { purpose });
      return raw;
    }
    function mandatory() {
      return requiresMfa(db,identity(db,user));
    }
    function sendOtp(channel, verified = false, remember = false) {
      const to = user?.[channel === "sms" ? "mobile" : "email"];
      const response = {
        data: {
          challenge: token(),
          next: "otp",
          factor: channel,
          channels: ["sms", "email"],
          masked: channel === "sms" ? "••••" : "•••@•••",
          resendAfter: 30,
        },
      };
      if (throttle("cooldown:" + (user?.id ?? login), 1, 30000))
        return {
          ...fail(429, "Wait before resending"),
          details: { resendAfter: 30 },
        };
      if (!to || user.locked_until > time) return response;
      const code = String(randomInt(100000, 1000000));
      response.data.challenge = issue(
        "otp",
        JSON.stringify({ hash: hash(code), verified, remember, tries: 0 }),
        5 * minute,
      );
      if (verified)
        response.data.masked =
          channel === "sms"
            ? "••••" + to.slice(-4)
            : to[0] + "•••@" + to.split("@")[1];
      return {
        ...response,
        messageToSend: { to, channel, code, expiresAt: iso(time + 5 * minute) },
      };
    }
    if (action === "send") {
      const previous =
        body.challenge && records.challenge(digest(body.challenge), time);
      const grant =
        previous &&
        previous.user_id === uid &&
        previous.purpose === "otp" &&
        previous.proof.startsWith("{")
          ? JSON.parse(previous.proof)
          : null;
      return sendOtp(body.channel, !!grant?.verified, !!grant?.remember);
    }
    if (action === "forgot") {
      if (!user) return ok;
      event("forgot");
      if (!user.email && !user.mobile) return ok;
      const raw = issue("reset", "", 30 * minute);
      return {
        ...ok,
        messageToSend: {
          to: user.email || user.mobile,
          channel: user.email ? "email" : "sms",
          code: raw,
          resetLink: config.origin + "/#reset?token=" + raw,
          expiresAt: iso(time + 30 * minute),
        },
      };
    }
    function checkPassword() {
      return passwordCheck({
        db, run, crypto, login, time, invalid, locked,
        address: req.ip,
        account: user ? "id:" + user.id : "unknown:" + login,
        verify: {
          captcha: body.captcha,
          answer: body.answer,
          password: () => matches(body.password, user?.password_hash ?? dummy) && !!user,
        },
        audit: user ? event : () => {},
      });
    }
    if (!user) return action === "login" ? checkPassword() : invalid;
    function update(fields) {
      const assignments = Object.keys(fields)
        .map((k) => k + "=?")
        .join(",");
      run(
        "UPDATE iam_users SET " +
          assignments +
          ",updated_at=?,updated_by=?,version=version+1 WHERE id=?",
        ...Object.values(fields),
        now,
        user.id,
        user.id,
      );
      Object.assign(user, fields);
    }
    function unlock() {
      if (user.locked_until) event("unlock");
      if (user.attempts || user.locked_until)
        update({ attempts: 0, locked_until: 0 });
    }
    function wrong() {
      const attempts = user.attempts + 1;
      update({
        attempts,
        locked_until: attempts >= 5 ? time + 15 * minute : 0,
      });
      event(attempts >= 5 ? "lock" : "failed", { action, attempts });
      if (attempts >= 5) return locked(15);
      return invalid;
    }
    const opts = securityCookies(config);
    if (action === "logout") {
      run("DELETE FROM iam_sessions WHERE id=?", req.sessionId);
      res.clearCookie("cls_session", opts);
      res.clearCookie("cls_binding", opts);
      event("logout");
      return ok;
    }
    if (user.locked_until > time && action !== "reset") {
      // The login request has already been audited. No password is evaluated during a lock.
      return locked(Math.ceil((user.locked_until - time) / minute));
    }
    if (user.locked_until && user.locked_until <= time) unlock();
    function session(trusted = false) {
      unlock();
      const raw = trusted ? "r." + token() : token(),
        binding = trusted ? token() : "",
        ttl = trusted ? 30 * day : day / 2;
      if (req.sessionId)
        run("DELETE FROM iam_sessions WHERE id=?", req.sessionId);
      run(
        "INSERT INTO iam_sessions(id,company_id,user_id,trusted,expires_at,created_at,updated_at,created_by,updated_by) VALUES (?,?,?,?,?,?,?,?,?)",
        trusted ? digest(raw + ":" + binding) : digest(raw),
        user.company_id,
        user.id,
        +trusted,
        time + ttl,
        now,
        now,
        user.id,
        user.id,
      );
      if (trusted) res.cookie("cls_binding", binding, { ...opts, maxAge: ttl });
      else if (cookie(req, "cls_binding")) res.clearCookie("cls_binding", opts);
      res.cookie("cls_session", raw, { ...opts, maxAge: ttl });
      if (body.language !== undefined)
        chooseLanguage({db,config}, {companyId:user.company_id,userId:user.id},body.language,iso(clock()),true);
      event("session", { trusted });
      return { data: sessionActor(identity(db, user)) };
    }
    function second(remember = !!body.remember) {
      return user.totp
        ? {
            data: {
              challenge: issue("mfa", remember ? "remember" : "", 5 * minute),
              factor: "totp",
              factors: ["totp", "backup"],
              next: "totp",
            },
          }
        : session(remember);
    }
    function step(secret) {
      const otp = new TOTP({ secret: Secret.fromBase32(secret) });
      const delta = otp.validate({
        token: body.code,
        timestamp: time,
        window: 1,
      });
      if (delta === null) return false;
      const counter = Math.floor(time / 30000) + delta;
      if (counter <= user.last_step) return false;
      update({ last_step: counter });
      return true;
    }
    switch (action) {
      case "login": {
        const failure = checkPassword();
        if (failure) return failure;
        if (!user.totp && mandatory())
          return sendOtp(user.mobile ? "sms" : "email", true, !!body.remember);
        return second();
      }
      case "verify": {
        if (challenge.purpose === "otp") {
          if (!challenge.proof.startsWith("{")) return invalid;
          const proof = JSON.parse(challenge.proof);
          if (!matches(body.code, proof.hash)) {
            proof.tries++;
            if (proof.tries >= 3)
              run("DELETE FROM iam_challenges WHERE id=?", challenge.id);
            else
              run(
                "UPDATE iam_challenges SET proof=?,version=version+1,updated_at=? WHERE id=?",
                JSON.stringify(proof),
                now,
                challenge.id,
              );
            event("failed", { action, tries: proof.tries });
            return invalid;
          }
          run("DELETE FROM iam_challenges WHERE id=?", challenge.id);
          if (!proof.verified && mandatory() && !user.totp)
            return { ...invalid, details: { passwordRequired: true } };
          return second(body.remember ?? proof.remember);
        }
        if (!user.totp) return invalid;
        if (body.code.length === 12) {
          const used = run(
            "DELETE FROM iam_backup_codes WHERE user_id=? AND proof=?",
            user.id,
            digest(body.code),
          );
          if (!used.changes) return wrong();
          event("backup-used");
        } else if (!step(crypto.open(user.totp))) return wrong();
        run("DELETE FROM iam_challenges WHERE id=?", challenge.id);
        return session(body.remember ?? challenge.proof === "remember");
      }
      case "pinSet": {
        const raw = token();
        run("DELETE FROM iam_devices WHERE id=?", device);
        run(
          "INSERT INTO iam_devices(id,company_id,user_id,pin_hash,expires_at,created_at,updated_at,created_by,updated_by) VALUES (?,?,?,?,?,?,?,?,?)",
          digest(raw),
          user.company_id,
          user.id,
          hash(body.pin),
          time + 30 * day,
          now,
          now,
          user.id,
          user.id,
        );
        res.cookie("cls_device", raw, { ...opts, maxAge: 30 * day });
        event("pin-set");
        return session(true);
      }
      case "pinVerify":
        if (!matches(body.pin, phone.pin_hash)) {
          const expired = throttle("pin:" + device, 4, 30 * day);
          if (expired) run("DELETE FROM iam_devices WHERE id=?", device);
          event("failed", { action, expired });
          return { ...invalid, details: { passwordRequired: expired } };
        }
        run(
          "DELETE FROM iam_limits WHERE id=?",
          digest("pinVerify:pin:" + device),
        );
        if (mandatory() && !user.totp)
          return { ...invalid, details: { passwordRequired: true } };
        return second(true);
      case "setup": {
        if (user.totp) return fail(409, "Authenticator already enrolled");
        const otp = new TOTP({
          issuer: "CLS Infra",
          label: user.login,
          secret: new Secret({ size: 20 }),
        });
        issue(
          "setup",
          crypto.seal(otp.secret.base32),
          10 * minute,
          req.sessionId,
        );
        return { data: { secret: otp.secret.base32, qr: otp.toString() } };
      }
      case "confirm": {
        const setup = get(
          "SELECT * FROM iam_challenges WHERE user_id=? AND purpose='setup' AND session_id=? AND expires_at>?",
          user.id,
          req.sessionId,
          time,
        );
        if (!setup || user.totp) return invalid;
        if (!step(crypto.open(setup.proof))) return wrong();
        unlock();
        update({ totp: setup.proof });
        run("DELETE FROM iam_challenges WHERE user_id=?", user.id);
        run(
          "DELETE FROM iam_sessions WHERE user_id=? AND id<>?",
          user.id,
          req.sessionId,
        );
        run("DELETE FROM iam_devices WHERE user_id=?", user.id);
        issue("backup", "", 5 * minute, req.sessionId);
        event("totp-enabled");
        return ok;
      }
      case "backup": {
        const grant = run(
          "DELETE FROM iam_challenges WHERE user_id=? AND purpose='backup' AND session_id=? AND expires_at>?",
          user.id,
          req.sessionId,
          time,
        );
        if (!grant.changes) return invalid;
        const codes = Array.from({ length: 10 }, () =>
          randomBytes(6).toString("hex").toUpperCase(),
        );
        for (const code of codes)
          run(
            "INSERT INTO iam_backup_codes(id,user_id,company_id,proof,created_at,updated_at,created_by,updated_by) VALUES(?,?,?,?,?,?,?,?)",
            token(),
            user.id,
            user.company_id,
            digest(code),
            now,
            now,
            user.id,
            user.id,
          );
        event("backup-issued");
        return { data: { codes } };
      }
      case "change":
      case "reset": {
        if (action === "change" && !matches(body.current, user.password_hash))
          return wrong();
        const configRow = records.policy(user.company_id);
        const policy = passwordPolicy(configRow?.min_length);
        if (
          !configRow ||
          !Object.values(passwordRules(body.password, policy)).every(Boolean)
        )
          return {
            ...fail(422, "Password policy not met"),
            details: { passwordPolicy: policy },
          };
        const previous = db
          .prepare(
            "SELECT password_hash FROM iam_password_history WHERE user_id=? ORDER BY user_version DESC LIMIT 2",
          )
          .all(user.id);
        if (
          [user, ...previous].some((r) =>
            matches(body.password, r.password_hash),
          )
        )
          return {
            ...fail(422, "Choose a different password"),
            details: { reused: true },
          };
        run(
          "INSERT INTO iam_password_history(id,company_id,user_id,password_hash,user_version,created_at,updated_at,created_by,updated_by) VALUES (?,?,?,?,?,?,?,?,?)",
          token(),
          user.company_id,
          user.id,
          user.password_hash,
          user.version,
          now,
          now,
          user.id,
          user.id,
        );
        run(
          "DELETE FROM iam_password_history WHERE user_id=? AND id NOT IN (SELECT id FROM iam_password_history WHERE user_id=? ORDER BY user_version DESC LIMIT 2)",
          user.id,
          user.id,
        );
        update({ password_hash: hash(body.password) });
        unlock();
        const ended = run(
          "DELETE FROM iam_sessions WHERE user_id=?",
          user.id,
        ).changes;
        for (const table of ["iam_devices", "iam_challenges"])
          run("DELETE FROM " + table + " WHERE user_id=?", user.id);
        for (const name of ["cls_session", "cls_binding", "cls_device"])
          res.clearCookie(name, opts);
        event("sessions-ended", { count: ended });
        event(action === "reset" ? "reset" : "password-changed");
        return ok;
      }
      default:
        throw Error("Unknown operation");
    }
  }
  return (req, res, action, permission) => {
    if(action.startsWith("directory:")){
      const projects=scope(db,config,req.actor,permission,req.query.projectId);
      return directoryPage(db,req.actor,projects,action.slice(10));
    }
    if (["account","roles","profile"].includes(action)) {
      const projects=scope(db,config,req.actor,permission,req.query.projectId);
      if(action==="roles")return roleRows(db,req.actor,projects);
      if(action==="account")return accountPage(db,req,projects,clock(),records.device(digest(cookie(req,"cls_device")),clock()));
    }
    if (action === "home")
      return iamHome({ db, config, clock }, req.actor, req.query.projectId, req.query.view);
    if (action === "access") return readAccess({ db, config }, req.actor, req.query.projectId);
    // Deduplicate writes without retaining or replaying secrets or cookies.
    const result = transaction(db, () => {
      const key = req.get("Idempotency-Key");
      if (action === "me" || !key) return perform(req, res, action, permission);
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(key))
        return fail(422, "Invalid idempotency key");
      const now = clock();
      const id = digest("write:" + action + ":" + (["profile","language"].includes(action) && req.actor ? req.actor.userId + ":" : "") + key);
      if (get("SELECT 1 FROM iam_limits WHERE id=? AND expires_at>?", id, now))
        return fail(409, "Already processed");
      const result = perform(req, res, action, permission);
      if (!result.status) {
        run("DELETE FROM iam_limits WHERE expires_at<=?", now);
        run(
          "INSERT INTO iam_limits(id,hits,expires_at,created_at,updated_at,created_by,updated_by) VALUES(?,1,?,?,?,'system','system')",
          id,
          now + day,
          iso(now),
          iso(now),
        );
      }
      return result;
    });
    if (result.status)
      throw Object.assign(Error(result.message), {
        status: result.status,
        iamDetails: result.details,
      });
    if (result.messageToSend)
      setImmediate(() =>
        Promise.resolve()
          .then(() => deliver(result.messageToSend))
          .catch(() => console.error("IAM delivery unavailable")),
      );
    return result.data;
  };
}
