import * as fs from "node:fs/promises";

/**
 * The async file reads core uses, each trying again when Windows refuses it with
 * `EPERM`. A ReFS volume (a Windows Dev Drive) freezes for up to seconds while
 * other programs create and delete many files on it, and some opens caught in
 * that come back as "access denied", whatever file they name (#300). A read
 * that stays refused throws its last error. Lint keeps the rest of core's
 * `src/` from importing these from `node:fs/promises`, except `testing.ts`.
 */
export const access = retrying(fs.access);
export const open = retrying(fs.open);
export const readdir = retrying(fs.readdir);
export const readFile = retrying(fs.readFile);
export const stat = retrying(fs.stat);

/** `read` with the retry built in. The cast keeps its overloads. */
function retrying<Read extends (...args: never[]) => Promise<unknown>>(read: Read): Read {
  return (async (...args: Parameters<Read>) => await retryRefused(() => read(...args))) as Read;
}

/**
 * How long to wait before each retry, in ms. One retry was enough for every
 * refusal seen in #300; the rest are margin. A file that is really denied
 * costs their sum once.
 */
const RETRY_DELAYS_MS = [5, 20, 50, 100];

async function retryRefused<T>(read: () => Promise<T>): Promise<T> {
  for (const delay of RETRY_DELAYS_MS) {
    try {
      return await read();
    } catch (error) {
      if ((error as NodeJS.ErrnoException | undefined)?.code !== "EPERM") throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, delay));
  }
  return await read();
}
