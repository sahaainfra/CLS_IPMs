import { mkdtempDisposableSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// The production bundle contains no fixture data. Build it once per Playwright
// invocation, including reruns. Only static files are shared across workers.
export async function buildClient() {
  const directory = mkdtempDisposableSync(join(tmpdir(), "cls-e2e-client-"));
  const previous = process.env.NODE_ENV;
  try {
    const { build } = await import("vite");
    await build({ logLevel: "error", build: { outDir: directory.path } });
    return directory;
  } catch (error) {
    directory.remove();
    throw error;
  } finally {
    if (previous === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous;
  }
}

export default async function setup() {
  // A client built beforehand from the same files serves several test runs.
  if (process.env.CLS_E2E_CLIENT) return;
  const directory = await buildClient();
  process.env.CLS_E2E_CLIENT = directory.path;
  return () => {
    delete process.env.CLS_E2E_CLIENT;
    directory.remove();
  };
}
