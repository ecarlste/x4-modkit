/**
 * What every bench shares: the default stack top, and the machine's load
 * before and after the run. A busy machine inflates timings several times
 * over and nothing else in a bench's output shows it, so each bench prints
 * the load and warns when the 1-minute average is above half the cores.
 */
import { readdir } from "node:fs/promises";
import { availableParallelism, loadavg } from "node:os";
import { join } from "node:path";

/** The top a bench stacks on vanilla when none is given: every installed `ego_dlc_*`, the last on top, the rest as extra layers. */
export async function defaultTop(install: string): Promise<{ top: string; extra: string[] }> {
  const folders = (await readdir(join(install, "extensions"), { withFileTypes: true }).catch(() => []))
    .filter((d) => d.isDirectory() && d.name.startsWith("ego_dlc_"))
    .map((d) => join(install, "extensions", d.name))
    .sort();
  return { top: folders.pop() ?? "vanilla", extra: folders };
}

/**
 * Prints the load average and core count, labelled `when` ("before",
 * "after"), and a warning line when the 1-minute load is above half the cores.
 * On Windows `os.loadavg()` is always zeros, so it says the load is unknown.
 */
export function reportLoad(when: string): void {
  const cores = availableParallelism();
  const [one, five, fifteen] = loadavg() as [number, number, number];
  if (process.platform === "win32") {
    console.log(`load ${when}: unknown on Windows (${cores} cores)`);
    return;
  }
  console.log(`load ${when}: ${one.toFixed(2)} ${five.toFixed(2)} ${fifteen.toFixed(2)} (1, 5, 15 min) on ${cores} cores`);
  if (one > cores / 2) {
    console.log(
      `WARNING: the 1-minute load (${one.toFixed(1)}) is above half the cores (${cores / 2}): ` +
        `timings ${when === "before" ? "will" : "may"} be inflated. Check for busy processes and rerun.`,
    );
  }
}
