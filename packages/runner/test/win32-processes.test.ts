// An internal seam (docs/agents/codebase.md): the native process list on Windows. It fails here,
// rather than the runner quietly falling back to a tasklist that can take 25 s (#256), when
// node:ffi stops working on CI's Node.
import { basename } from "node:path";
import { expect, test } from "vitest";
import { listProcesses } from "../src/win32-processes.ts";

test.runIf(process.platform === "win32")("lists this very process, by its executable's name, without tasklist", () => {
  const listed = listProcesses();

  expect(listed).toContainEqual({ name: basename(process.execPath), pid: process.pid });
});
