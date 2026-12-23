import { check } from "../eng/validators.js";
export const days = (a, b) =>
  Math.round((Date.parse(a) - Date.parse(b)) / 86400000);
// Forward and backward passes use inclusive calendar days and finish-to-start links.
export function network(tasks, links, deadline) {
  const nodes = new Map(
    tasks.map((t) => [
      t.code,
      {
        ...t,
        duration: days(t.finish, t.starts) + 1,
        parents: [],
        children: [],
        early: 0,
      },
    ]),
  );
  for (const l of links) {
    const a = nodes.get(l.predecessor),
      b = nodes.get(l.successor);
    check(a && b && a !== b, 422, "Invalid dependency");
    a.children.push(b);
    b.parents.push(a);
  }
  const order = [];
  for (const t of nodes.values()) {
    t.left = t.parents.length;
    if (!t.left) order.push(t);
  }
  for (const t of order)
    for (const c of t.children) {
      c.early = Math.max(c.early, t.early + t.duration);
      if (!--c.left) order.push(c);
    }
  check(order.length === tasks.length, 422, "Circular dependency");
  if (!tasks.length)
    return { activities: [], openEnds: 0, negative: 0, finish: null };
  const length = Math.max(...order.map((t) => t.early + t.duration));
  const finish = order
    .map((t) => t.finish)
    .sort()
    .at(-1);
  const overrun = deadline ? Math.max(0, days(finish, deadline)) : 0;
  for (const t of [...order].reverse())
    t.latest =
      (t.children.length
        ? Math.min(...t.children.map((c) => c.latest))
        : length) - t.duration;
  const activities = tasks.map((t) => {
    const n = nodes.get(t.code);
    const slack = n.latest - n.early;
    return {
      ...t,
      duration: n.duration,
      critical: +(slack === 0),
      float: slack - overrun,
      predecessors: n.parents.map((p) => p.code),
      successors: n.children.map((c) => c.code),
      openEnd: !n.children.length && t.finish !== finish,
    };
  });
  return {
    activities,
    length,
    finish,
    negative: activities.filter((t) => t.float < 0).length,
    openEnds: activities.filter((t) => t.openEnd).length,
  };
}
