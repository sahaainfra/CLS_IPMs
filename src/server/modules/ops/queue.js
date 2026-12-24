// Company and project backups share one queue, so two never run together.
// Site users are served while a worker does the work.
let queue = Promise.resolve();
// The ids of the backups that wait or run in this process.
export const active = new Set();
export function enqueue(job) {
  const result = queue.then(job);
  queue = result.catch((error) => console.error("Backup", error.message));
  return result;
}
// For tests and an orderly stop.
export async function idle() {
  while (active.size) {
    await new Promise(setImmediate);
    await queue;
  }
}
