// People of another company who sign in here: each such role opens the doors of its own
// portal and nothing else of the ERP. Every module checks its rights as well; this is
// the one place that also holds for a route that forgot, and for every later one.
const portals = {
  CONSULTANT: /^\/portal\/qa\//,
};
// The own sign-in, second step, password and language, and what every page needs to be
// drawn: the words, the colours and whether the server is there.
const own =
  /^\/(?:(?:iam\/)?auth\/[a-z/-]+|(?:iam\/)?me|iam\/me\/language|iam\/account|core\/words\/live|core\/theme|health)$/;
export const onlyPartner = (actor) =>
  !!actor?.roles?.length && actor.roles.every((r) => Object.hasOwn(portals, r.code));
export function partnerDoor(req, _res, next) {
  const { actor, path } = req;
  if (
    !actor ||
    !onlyPartner(actor) ||
    own.test(path) ||
    actor.roles.some((r) => portals[r.code].test(path))
  )
    return next();
  next(Object.assign(Error("Only the partner portal is open to you"), { status: 403 }));
}
