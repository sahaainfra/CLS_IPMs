// What goes along with a test: hook(g, table, id) after its result and after each
// decision about it. The
// samples at a laboratory and the tests before covering (ERP-109) follow it.
export const testFollowers = new Set();
export const followed = (g, table, id) => {
  for (const follow of testFollowers) follow(g, table, id);
};
