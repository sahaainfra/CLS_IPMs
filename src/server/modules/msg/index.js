export const msg = {
  code: "msg",
  routePrefix: "/msg",
  tables: ["msg_receipts"],
  mount() {},
};
export function unreadCount(db, actor, projects) {
  const count = db.prepare(
    "SELECT COUNT(*) n FROM msg_receipts WHERE company_id=? AND user_id=? AND project_id=? AND read_at IS NULL AND deleted_at IS NULL",
  );
  return projects.reduce(
    (n, p) => n + count.get(actor.companyId, actor.userId, p.code).n,
    0,
  );
}
