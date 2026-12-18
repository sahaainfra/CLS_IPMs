const valid = (v, max = 512) =>
  typeof v === "string" && v.length > 0 && v.length <= max;
export function validate(action, b) {
  if (Array.isArray(b) || typeof b !== "object") return false;
  const required = {
    login: ["user", "password"],
    send: ["user", "channel"],
    verify: ["challenge", "code"],
    pinSet: ["pin"],
    pinVerify: ["pin"],
    confirm: ["code"],
    forgot: ["user"],
    reset: ["token", "password"],
    change: ["current", "password"],
  };
  if ((required[action] || []).some((k) => !valid(b[k]))) return false;
  if (b.user !== undefined && (!valid(b.user, 100) || !b.user.trim()))
    return false;
  if (b.remember !== undefined && typeof b.remember !== "boolean") return false;
  if (action === "login" && b.captcha !== undefined && !valid(b.captcha, 512))
    return false;
  if (b.challenge !== undefined && !valid(b.challenge)) return false;
  if (action === "send" && !["sms", "email"].includes(b.channel)) return false;
  if (["pinSet", "pinVerify"].includes(action) && !/^\d{4,6}$/.test(b.pin))
    return false;
  if (action === "verify" && !/^(\d{6}|[A-F0-9]{12})$/.test(b.code))
    return false;
  return action !== "confirm" || /^\d{6}$/.test(b.code);
}
