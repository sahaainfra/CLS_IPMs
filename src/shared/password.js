export function passwordPolicy(minimum = 8) {
  return { minLength: Math.max(8, minimum), history: 3 };
}
export function passwordRules(password, policy = passwordPolicy()) {
  return {
    length: Array.from(password).length >= policy.minLength,
    letter: /\p{L}/u.test(password),
    number: /[0-9]/.test(password),
  };
}
