import { describe, expect, test } from "vitest";
import {
  classifyContract,
  compareApiReports,
  compareSchemas,
  compareTools,
  worst,
  type Direction,
  type Lockfiles,
  type PluginSnapshot,
  type RunnerCliSnapshot,
  type ToolSnapshot,
} from "../contract/classify.ts";

const obj = (properties: Record<string, unknown>, required: string[] = [], extra: Record<string, unknown> = {}) => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
  ...extra,
});
const str = { type: "string" };
const kind = (before: unknown, after: unknown, direction: Direction) =>
  worst(compareSchemas(before as never, after as never, direction, "x"));

describe("JSON Schema, direction-aware", () => {
  test("identical schemas have no changes", () => {
    expect(compareSchemas(obj({ a: str }), obj({ a: str }), "input", "x")).toEqual([]);
  });

  test("a description change is cosmetic", () => {
    expect(kind(obj({ a: { ...str, description: "old" } }), obj({ a: { ...str, description: "new" } }), "output")).toBe(
      "cosmetic",
    );
  });

  test.each([
    ["input", "additive"],
    ["output", "additive"],
  ] as const)("an optional property added to an %s is %s", (direction, expected) => {
    expect(kind(obj({ a: str }), obj({ a: str, b: str }), direction)).toBe(expected);
  });

  test("a required property added to an input is breaking; to an output, additive", () => {
    expect(kind(obj({ a: str }), obj({ a: str, b: str }, ["b"]), "input")).toBe("breaking");
    expect(kind(obj({ a: str }), obj({ a: str, b: str }, ["b"]), "output")).toBe("additive");
  });

  test("a removed property is breaking either way", () => {
    expect(kind(obj({ a: str, b: str }), obj({ a: str }), "input")).toBe("breaking");
    expect(kind(obj({ a: str, b: str }), obj({ a: str }), "output")).toBe("breaking");
  });

  test("optional -> required: breaking for input, additive for output; and the reverse", () => {
    expect(kind(obj({ a: str }), obj({ a: str }, ["a"]), "input")).toBe("breaking");
    expect(kind(obj({ a: str }), obj({ a: str }, ["a"]), "output")).toBe("additive");
    expect(kind(obj({ a: str }, ["a"]), obj({ a: str }), "input")).toBe("additive");
    expect(kind(obj({ a: str }, ["a"]), obj({ a: str }), "output")).toBe("breaking");
  });

  test("a closed enum: gaining a value widens (input additive, output breaking); losing one narrows", () => {
    const e = (...values: string[]) => obj({ s: { type: "string", enum: values } });
    expect(kind(e("pass", "fail"), e("pass", "fail", "maybe"), "input")).toBe("additive");
    expect(kind(e("pass", "fail"), e("pass", "fail", "maybe"), "output")).toBe("breaking");
    expect(kind(e("pass", "fail"), e("pass"), "input")).toBe("breaking");
    expect(kind(e("pass", "fail"), e("pass"), "output")).toBe("additive");
  });

  test("widening an open enum is additive, even in an output", () => {
    const o = (...known: string[]) => obj({ kind: { type: "string", "x-open-enum": known } });
    const changes = compareSchemas(o("applied"), o("applied", "unread"), "output", "x");
    expect(changes).toEqual([{ kind: "additive", where: "x.kind", message: "open enum gained \"unread\"" }]);
  });

  test("a closed enum becoming open is breaking for an output", () => {
    expect(
      kind(obj({ k: { type: "string", enum: ["a"] } }), obj({ k: { type: "string", "x-open-enum": ["a"] } }), "output"),
    ).toBe("breaking");
  });

  test("a new branch of an open discriminated union is additive in an output; of a closed one, breaking", () => {
    const branch = (k: string, open: boolean) =>
      obj({ kind: { type: "string", const: k, ...(open ? { "x-open-enum": ["op", "log"] } : {}) } }, ["kind"]);
    const union = (open: boolean, ...kinds: string[]) => obj({ s: { oneOf: kinds.map((k) => branch(k, open)) } });
    expect(kind(union(true, "op"), union(true, "op", "log"), "output")).toBe("additive");
    expect(kind(union(false, "op"), union(false, "op", "log"), "output")).toBe("breaking");
    expect(kind(union(false, "op"), union(false, "op", "log"), "input")).toBe("additive");
    expect(kind(union(false, "op", "log"), union(false, "op"), "input")).toBe("breaking");
  });

  test("a change inside a union branch is found by its discriminator, whatever the order", () => {
    const a = obj({ kind: { const: "a" }, x: str }, ["kind"]);
    const b = obj({ kind: { const: "b" } }, ["kind"]);
    const b2 = obj({ kind: { const: "b" }, y: str }, ["kind"]);
    const changes = compareSchemas({ anyOf: [a, b] }, { anyOf: [b2, a] }, "output", "x");
    expect(changes).toEqual([{ kind: "additive", where: 'x|kind="b"', message: "property y added" }]);
  });

  test("a schema widened into a union that keeps it: additive for an input, breaking for an output; the reverse narrows", () => {
    const one = { type: "object", properties: { top: str } };
    const many = { anyOf: [one, { type: "array", items: one }] };
    expect(compareSchemas(obj({ s: one }), obj({ s: many }), "input", "x")).toEqual([
      { kind: "additive", where: "x.s", message: "anyOf branch #1 added" },
    ]);
    expect(kind(obj({ s: one }), obj({ s: many }), "output")).toBe("breaking");
    expect(kind(obj({ s: many }), obj({ s: one }), "input")).toBe("breaking");
    expect(kind(obj({ s: many }), obj({ s: one }), "output")).toBe("additive");
  });

  test("a schema widened into a oneOf stays breaking for an input: an overlapping branch can reject what it accepted", () => {
    const one = { type: "object", properties: { top: str } };
    expect(kind(obj({ s: one }), obj({ s: { oneOf: [one, { type: "object" }] } }), "input")).toBe("breaking");
  });

  test("a change inside the kept branch of a widened union is still found", () => {
    const one = (extra: Record<string, unknown>) => ({ type: "object", properties: { top: str, ...extra } });
    const changes = compareSchemas(one({ gone: str }), { anyOf: [one({}), { type: "array" }] }, "input", "x");
    expect(worst(changes)).toBe("breaking");
    expect(changes).toContainEqual({ kind: "breaking", where: "x|#0", message: "property gone removed" });
  });

  test("type widening and narrowing follow direction; integer -> number widens", () => {
    expect(kind({ type: "integer" }, { type: "number" }, "input")).toBe("additive");
    expect(kind({ type: "integer" }, { type: "number" }, "output")).toBe("breaking");
    expect(kind({ type: ["string", "null"] }, { type: "string" }, "input")).toBe("breaking");
  });

  test("bounds: tighter is breaking for input, looser is breaking for output", () => {
    expect(kind({ type: "integer", minimum: 1 }, { type: "integer", minimum: 2 }, "input")).toBe("breaking");
    expect(kind({ type: "integer", minimum: 1 }, { type: "integer", minimum: 2 }, "output")).toBe("additive");
    expect(kind({ type: "string", maxLength: 5 }, { type: "string" }, "output")).toBe("breaking");
  });

  test("$refs are followed, and a recursive schema terminates", () => {
    const tree = (extra: Record<string, unknown>) => ({
      $ref: "#/$defs/node",
      $defs: { node: obj({ children: { type: "array", items: { $ref: "#/$defs/node" } }, ...extra }) },
    });
    expect(kind(tree({}), tree({ name: str }), "output")).toBe("additive");
    expect(kind(tree({ name: str }), tree({}), "output")).toBe("breaking");
  });

  test("record keys marked as an open enum may widen in an output", () => {
    const rec = (...known: string[]) => ({
      type: "object",
      propertyNames: { type: "string", "x-open-enum": known },
      additionalProperties: { type: "integer" },
    });
    expect(kind(rec("applied"), rec("applied", "unread"), "output")).toBe("additive");
  });

  test("an unknown keyword that changes is breaking (e.g. x4.env's x-precedence)", () => {
    expect(kind({ "x-precedence": ["argument", "environment"] }, { "x-precedence": ["environment", "argument"] }, "input")).toBe(
      "breaking",
    );
  });
});

describe("tools/list", () => {
  const tool = (name: string, extra: Partial<ToolSnapshot> = {}): ToolSnapshot => ({
    name,
    description: "d",
    inputSchema: obj({}),
    outputSchema: obj({ a: str }, ["a"]),
    ...extra,
  });

  test("a removed tool is breaking, an added one additive, a description change cosmetic", () => {
    expect(worst(compareTools([tool("a"), tool("b")], [tool("a")]))).toBe("breaking");
    expect(compareTools([tool("a")], [tool("a"), tool("b")])).toEqual([
      { kind: "additive", where: "tools.json b", message: "tool added" },
    ]);
    expect(compareTools([tool("a")], [tool("a", { description: "e" })])).toEqual([
      { kind: "cosmetic", where: "tools.json a", message: "description changed" },
    ]);
  });

  test("input and output schemas are compared in their own direction", () => {
    const required = tool("a", { inputSchema: obj({ x: str }, ["x"]) });
    expect(worst(compareTools([tool("a")], [required]))).toBe("breaking");
    const moreOut = tool("a", { outputSchema: obj({ a: str, b: str }, ["a", "b"]) });
    expect(worst(compareTools([tool("a")], [moreOut]))).toBe("additive");
  });
});

describe("api-extractor reports", () => {
  const report = (...decls: string[]) =>
    ['## API Report File for "x"', "", "```ts", "", ...decls.flatMap((d) => [d, ""]), "```", ""].join("\n");

  test("a removed export is breaking, an added one additive, a comment change cosmetic", () => {
    const a = "// @public\nexport function f(): void;";
    const b = "// @public\nexport const X = 1;";
    expect(worst(compareApiReports(report(a, b), report(a), "api/x.api.md"))).toBe("breaking");
    expect(compareApiReports(report(a), report(a, b), "api/x.api.md")).toEqual([
      { kind: "additive", where: "api/x.api.md X", message: "export added" },
    ]);
    expect(worst(compareApiReports(report(a), report(a.replace("@public", "@public (undocumented)")), "a"))).toBe("cosmetic");
  });

  test("a changed signature is breaking; only gaining optional members is additive", () => {
    const t = (...members: string[]) => ["// @public", "export type Opts = {", ...members, "};"].join("\n");
    expect(worst(compareApiReports(report(t("    a: string;")), report(t("    a: number;")), "a"))).toBe("breaking");
    expect(worst(compareApiReports(report(t("    a: string;")), report(t("    a: string;", "    b?: string;")), "a"))).toBe(
      "additive",
    );
    expect(worst(compareApiReports(report(t("    a: string;")), report(t("    a: string;", "    b: string;")), "a"))).toBe(
      "breaking",
    );
  });

  test("an open union (ending in string & {}) or a listed open type may gain members, on one line or several", () => {
    const oneLine = (...arms: string[]) =>
      ["// @public", `export type CheckName = ${arms.map((a) => `"${a}"`).join(" | ")} | (string & {});`].join("\n");
    expect(worst(compareApiReports(report(oneLine("patches")), report(oneLine("patches", "log")), "a"))).toBe("additive");
    expect(worst(compareApiReports(report(oneLine("patches", "log")), report(oneLine("patches")), "a"))).toBe("breaking");
    const lines = (...arms: string[]) =>
      ["// @public", "export type Why =", ...arms.map((a) => `    | "${a}"`), "    | (string & {});"].join("\n");
    expect(worst(compareApiReports(report(lines("a")), report(lines("a", "b")), "a"))).toBe("additive");
    const subject = (...kinds: string[]) =>
      ["// @public", `export type FindingSubject = ${kinds.map((k) => `{\n    kind: "${k}";\n    f: (x: string) => void;\n}`).join(" | ")};`].join("\n");
    expect(worst(compareApiReports(report(subject("op")), report(subject("op", "log")), "a"))).toBe("additive");
    const map = (...codes: string[]) =>
      ["// @public", "export interface ModkitErrorDetailsMap {", ...codes.map((c) => `    "${c}": { path: string };`), "}"].join("\n");
    expect(worst(compareApiReports(report(map("a")), report(map("a", "b")), "a"))).toBe("additive");
  });

  test("a closed union gaining an arm is breaking", () => {
    const closed = (...arms: string[]) => ["// @public", `export type Verdict = ${arms.map((a) => `"${a}"`).join(" | ")};`].join("\n");
    expect(worst(compareApiReports(report(closed("a")), report(closed("a", "b")), "a"))).toBe("breaking");
  });

  test("a listed input type (the allowlist's) may gain union arms; changing or losing one is breaking", () => {
    const matcher = (...arms: string[]) => ["// @public", `export type OpMatcher = ${arms.join(" | ")};`].join("\n");
    const miss = '{\n    sel: string;\n    outcome: "no-match";\n}';
    const orphan = '{\n    outcome: "orphan";\n}';
    expect(compareApiReports(report(matcher(miss)), report(matcher(miss, orphan)), "a")).toEqual([
      { kind: "additive", where: "a OpMatcher", message: "input type widened" },
    ]);
    expect(worst(compareApiReports(report(matcher(miss, orphan)), report(matcher(miss)), "a"))).toBe("breaking");
    expect(worst(compareApiReports(report(matcher(miss)), report(matcher(miss.replace("sel: string", "sel: number"))), "a"))).toBe(
      "breaking",
    );
    const outcome = (...arms: string[]) => ["// @public", `export type AllowableOpOutcome = ${arms.map((a) => `"${a}"`).join(" | ")};`].join("\n");
    expect(worst(compareApiReports(report(outcome("a")), report(outcome("a", "b")), "a"))).toBe("additive");
  });
});

describe("lockfile sets", () => {
  test("a removed lockfile is breaking, an added one additive, unchanged ones skipped", () => {
    const before = new Map([
      ["schemas/allowlist.schema.json", JSON.stringify(obj({ a: str }))],
      ["api/x.api.md", "same"],
    ]);
    expect(worst(classifyContract(before, new Map([["api/x.api.md", "same"]])))).toBe("breaking");
    const after = new Map([...before, ["schemas/new.schema.json", "{}"]]);
    expect(classifyContract(before, after)).toEqual([
      { kind: "additive", where: "schemas/new.schema.json", message: "lockfile added" },
    ]);
  });

  test("the allowlist schema is an input: requiring a new field breaks", () => {
    const before = new Map([["schemas/allowlist.schema.json", JSON.stringify(obj({ a: str }))]]);
    const after = new Map([["schemas/allowlist.schema.json", JSON.stringify(obj({ a: str, b: str }, ["b"]))]]);
    expect(worst(classifyContract(before, after))).toBe("breaking");
  });
});

describe("plugin.json", () => {
  const snapshot = (skills: { name: string; user: boolean; model: boolean }[], extra: Partial<PluginSnapshot> = {}): Lockfiles =>
    new Map([["plugin.json", JSON.stringify({ name: "x4-modkit", mcpServers: ["x4-modkit"], skills, agents: [], ...extra })]]);
  const aiscripts = { name: "x4-aiscripts", user: true, model: true };
  const change = (before: Lockfiles, after: Lockfiles) => classifyContract(before, after);

  test("renaming a skill is breaking", () => {
    expect(change(snapshot([aiscripts]), snapshot([{ ...aiscripts, name: "x4-ai-scripts" }]))).toEqual([
      { kind: "breaking", where: "plugin.json skill x4-aiscripts", message: "skill removed" },
      { kind: "additive", where: "plugin.json skill x4-ai-scripts", message: "skill added" },
    ]);
  });

  test("narrowing who can invoke a skill is breaking; widening it is additive", () => {
    expect(change(snapshot([aiscripts]), snapshot([{ ...aiscripts, user: false }]))).toEqual([
      { kind: "breaking", where: "plugin.json skill x4-aiscripts", message: "the user can no longer invoke it" },
    ]);
    expect(change(snapshot([aiscripts]), snapshot([{ ...aiscripts, model: false }]))).toEqual([
      { kind: "breaking", where: "plugin.json skill x4-aiscripts", message: "the model can no longer invoke it" },
    ]);
    expect(change(snapshot([{ ...aiscripts, model: false }]), snapshot([aiscripts]))).toEqual([
      { kind: "additive", where: "plugin.json skill x4-aiscripts", message: "the model can now invoke it" },
    ]);
  });

  test("adding a skill or an agent is additive; removing an agent is breaking", () => {
    const md = { name: "x4-md-cues", user: true, model: true };
    expect(worst(change(snapshot([aiscripts]), snapshot([aiscripts, md])))).toBe("additive");
    expect(change(snapshot([]), snapshot([], { agents: ["patch-reviewer"] }))).toEqual([
      { kind: "additive", where: "plugin.json agent patch-reviewer", message: "agent added" },
    ]);
    expect(worst(change(snapshot([], { agents: ["patch-reviewer"] }), snapshot([])))).toBe("breaking");
  });

  test("renaming the plugin or its MCP server key is breaking", () => {
    expect(worst(change(snapshot([]), snapshot([], { name: "x4-kit" })))).toBe("breaking");
    expect(change(snapshot([]), snapshot([], { mcpServers: ["x4"] }))).toEqual([
      { kind: "breaking", where: "plugin.json mcpServer x4-modkit", message: "MCP server key removed" },
      { kind: "additive", where: "plugin.json mcpServer x4", message: "MCP server key added" },
    ]);
  });
});

describe("runner/cli.json", () => {
  const cli = (extra: Partial<RunnerCliSnapshot> = {}): RunnerCliSnapshot => ({
    bin: "x4-mod-runner",
    commands: [
      { name: "preflight", positionals: [], options: [] },
      {
        name: "attach",
        positionals: ["run-id"],
        options: [
          { name: "result", type: "string", required: true, values: ["pass", "fail"] },
          { name: "note", type: "string" },
        ],
      },
    ],
    exitCodes: { "0": "passed", "1": "failed", "2": "couldNotRun" },
    ...extra,
  });
  const change = (before: RunnerCliSnapshot, after: RunnerCliSnapshot) =>
    classifyContract(new Map([["runner/cli.json", JSON.stringify(before)]]), new Map([["runner/cli.json", JSON.stringify(after)]]));
  const attach = (options: RunnerCliSnapshot["commands"][number]["options"], positionals = ["run-id"]) =>
    cli({ commands: [{ name: "attach", positionals, options }] });
  const [result, note] = cli().commands[1]!.options as [never, never];

  test("a removed command is breaking; an added one additive", () => {
    expect(change(cli(), cli({ commands: cli().commands.slice(1) }))).toEqual([
      { kind: "breaking", where: "runner/cli.json preflight", message: "command removed" },
    ]);
    expect(change(cli({ commands: cli().commands.slice(1) }), cli())).toEqual([
      { kind: "additive", where: "runner/cli.json preflight", message: "command added" },
    ]);
  });

  test("a removed flag is breaking; an optional one added is additive, a required one breaking", () => {
    const only = (options: never[]) => change(attach([result, note]), attach(options));
    expect(only([result])).toEqual([{ kind: "breaking", where: "runner/cli.json attach --note", message: "flag removed" }]);
    expect(worst(only([result, note, { name: "json", type: "boolean" } as never]))).toBe("additive");
    expect(worst(only([result, note, { name: "why", type: "string", required: true } as never]))).toBe("breaking");
  });

  test("a flag's type, values, multiplicity and need: narrowing breaks, widening is additive", () => {
    const with_ = (o: Record<string, unknown>) => attach([{ ...(result as object), ...o } as never, note]);
    expect(worst(change(attach([result, note]), with_({ type: "boolean" })))).toBe("breaking");
    expect(worst(change(attach([result, note]), with_({ values: ["pass"] })))).toBe("breaking");
    expect(worst(change(attach([result, note]), with_({ values: ["pass", "fail", "skip"] })))).toBe("additive");
    expect(worst(change(attach([result, note]), with_({ required: false })))).toBe("additive");
    expect(worst(change(with_({ required: false }), attach([result, note])))).toBe("breaking");
    expect(worst(change(attach([result, note]), with_({ multiple: true })))).toBe("additive");
    expect(worst(change(with_({ multiple: true }), attach([result, note])))).toBe("breaking");
  });

  test("a changed number of positionals is breaking; renaming one is cosmetic", () => {
    expect(worst(change(attach([result, note]), attach([result, note], [])))).toBe("breaking");
    expect(worst(change(attach([result, note]), attach([result, note], ["id"])))).toBe("cosmetic");
  });

  test("an exit code removed or changed in meaning is breaking; one added is additive; the bin renamed breaks", () => {
    expect(worst(change(cli(), cli({ exitCodes: { "0": "passed", "1": "failed" } })))).toBe("breaking");
    expect(worst(change(cli(), cli({ exitCodes: { "0": "passed", "1": "couldNotRun", "2": "failed" } })))).toBe("breaking");
    expect(worst(change(cli(), cli({ exitCodes: { ...cli().exitCodes, "3": "partial" } })))).toBe("additive");
    expect(worst(change(cli(), cli({ bin: "x4-runner" })))).toBe("breaking");
  });
});

describe("runner name lockfiles: harness, log grammar, game lock", () => {
  const change = (path: string, before: unknown, after: unknown) =>
    classifyContract(new Map([[path, JSON.stringify(before)]]), new Map([[path, JSON.stringify(after)]]));
  const harness = { extensionId: "x4modkit_harness", mdScript: "X4Modkit_Harness", cues: ["Info", "Ready", "Report", "Run", "Test_Ended"] };

  test("a renamed cue is breaking", () => {
    expect(change("runner/harness.json", harness, { ...harness, cues: ["Info", "Ready", "Report", "Run", "Test_Done"] })).toEqual([
      { kind: "breaking", where: "runner/harness.json cues", message: "Test_Ended removed" },
      { kind: "additive", where: "runner/harness.json cues", message: "Test_Done added" },
    ]);
  });

  test("a new cue is additive; a renamed extension id or MD script is breaking", () => {
    expect(worst(change("runner/harness.json", harness, { ...harness, cues: [...harness.cues, "Skip"] }))).toBe("additive");
    expect(change("runner/harness.json", harness, { ...harness, mdScript: "Harness" })).toEqual([
      { kind: "breaking", where: "runner/harness.json mdScript", message: "X4Modkit_Harness -> Harness" },
    ]);
  });

  test("a log line form removed is breaking; one added is additive", () => {
    const grammar = { lines: ["run start: <n> tests", "run end: <p> passed, <f> failed, <s> skipped"], results: ["PASS", "FAIL", "SKIP"] };
    expect(worst(change("runner/log-grammar.json", grammar, { ...grammar, lines: grammar.lines.slice(1) }))).toBe("breaking");
    expect(worst(change("runner/log-grammar.json", grammar, { ...grammar, results: ["PASS", "FAIL", "SKIP", "XFAIL"] }))).toBe("additive");
  });

  test("a game lock value changed or a key dropped is breaking; a key added is additive", () => {
    const lock = { file: "game.lock", keys: ["token", "what"], heartbeatSeconds: 10 };
    expect(worst(change("runner/game-lock.json", lock, { ...lock, heartbeatSeconds: 30 }))).toBe("breaking");
    expect(worst(change("runner/game-lock.json", lock, { ...lock, keys: ["token"] }))).toBe("breaking");
    expect(worst(change("runner/game-lock.json", lock, { ...lock, queue: "game.queue" }))).toBe("additive");
  });
});

describe("runner schemas: the run summary and tests.xsd", () => {
  const change = (path: string, before: string, after: string) => classifyContract(new Map([[path, before]]), new Map([[path, after]]));

  test("the run summary is an output: a closed enum gaining a value breaks, a new optional field is additive", () => {
    const summary = (endReason: unknown, extra = {}) => JSON.stringify(obj({ endReason, ...extra }, ["endReason"]));
    const path = "runner/run-summary.schema.json";
    expect(worst(change(path, summary({ enum: ["normal"] }), summary({ enum: ["normal", "odd"] })))).toBe("breaking");
    expect(worst(change(path, summary(str), summary(str, { hint: str })))).toBe("additive");
  });

  const xsd = (tier: string) => `<?xml version="1.0"?>
<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
  <!-- tests.xml -->
  <xs:complexType name="tier">
    <xs:annotation>
      <xs:documentation>A test tier.</xs:documentation>
    </xs:annotation>
${tier}
  </xs:complexType>
</xs:schema>
`;
  const name = `    <xs:attribute name="name" type="name" use="required"/>`;
  const path = "runner/tests.xsd";

  test("a comment or documentation change is cosmetic", () => {
    expect(change(path, xsd(name), xsd(name).replace("A test tier.", "A tier of tests.").replace("tests.xml", "tests.xml!"))).toEqual([
      { kind: "cosmetic", where: path, message: "documentation changed" },
    ]);
  });

  test("an optional attribute or element added is additive", () => {
    expect(worst(change(path, xsd(name), xsd(`${name}\n    <xs:attribute name="timing" type="name" default="default"/>`)))).toBe("additive");
    expect(worst(change(path, xsd(name), xsd(`${name}\n    <xs:element name="note" type="xs:string" minOccurs="0"/>`)))).toBe("additive");
  });

  test("an attribute removed, a required one added or a restriction changed is breaking", () => {
    const timing = `    <xs:attribute name="timing" type="name"/>`;
    expect(worst(change(path, xsd(`${name}\n${timing}`), xsd(name)))).toBe("breaking");
    expect(worst(change(path, xsd(name), xsd(`${name}\n    <xs:attribute name="gamestart" type="name" use="required"/>`)))).toBe("breaking");
    expect(worst(change(path, xsd(name), xsd(name.replace('type="name"', 'type="mdName"'))))).toBe("breaking");
    expect(worst(change(path, xsd(`${name}\n${timing}`), xsd(`${timing}\n${name}`)))).toBe("breaking");
  });
});
