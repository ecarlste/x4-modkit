/**
 * How long to wait before each retry, in ms. One retry was enough for every
 * refusal seen in #300; the rest are margin. A file that is really denied
 * costs their sum once.
 */
const RETRY_DELAYS_MS = [5, 20, 50, 100];

/**
 * Runs a read of the install or the game's log, trying again when Windows refuses it with
 * `EPERM`. A ReFS volume (a Windows Dev Drive) freezes for up to seconds while
 * other programs create and delete many files on it, and some opens caught in
 * that come back as "access denied", whatever file they name (#300). A read
 * that stays refused throws its last error.
 */
export async function retryRefused<T>(read: () => Promise<T>): Promise<T> {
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
