// An internal seam (docs/agents/codebase.md): the native process list on Windows. It fails here,
// rather than the runner quietly falling back to a tasklist that can take 25 s (#256), when
// node:ffi stops working on CI's Node.
import { realpathSync } from "node:fs";
import { basename } from "node:path";
import { expect, test } from "vitest";
import { listProcesses } from "../src/win32-processes.ts";

test.runIf(process.platform === "win32")("lists this very process, by its executable's name and path, without tasklist", () => {
  const listed = listProcesses();

  const self = listed?.find((p) => p.pid === process.pid);
  expect(self?.name).toBe(basename(process.execPath));
  // Resolved: a version manager's Node can run through a link, which Windows may report either way.
  expect(realpathSync.native(self!.path).toLowerCase()).toBe(realpathSync.native(process.execPath).toLowerCase());
});
