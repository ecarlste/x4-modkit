import type { McpServer } from "@modelcontextprotocol/server";
import { requireConfigKey, resolveConfig, schema, VANILLA_ID, type SchemaQuery, type SchemaResult } from "x4-modkit";
import { z } from "zod";
import type { ToolContext } from "../server.ts";
import { withModkitErrors } from "./errors.ts";
import { stackFromInput } from "./stack.ts";

const documentation = z.string().optional();

const schemaResult = z.object({
  file: z.string(),
  xsd: z.string(),
  gameVersion: z.string(),
  path: z.array(z.string()),
  sel: z.string().optional(),
  documentation,
  attributes: z.array(
    z.object({
      name: z.string(),
      type: z.string(),
      required: z.boolean(),
      default: z.string().optional(),
      fixed: z.string().optional(),
      values: z.array(z.object({ value: z.string(), documentation })).optional(),
      documentation,
    }),
  ),
  children: z.array(
    z.object({
      name: z.string(),
      minOccurs: z.number(),
      maxOccurs: z.union([z.number(), z.literal("unbounded")]),
      documentation,
    }),
  ),
  anyChildren: z.boolean(),
  text: z.boolean(),
}) satisfies z.ZodType<SchemaResult>;

export function registerSchemaTool(server: McpServer, context: ToolContext): void {
  server.registerTool(
    "schema",
    {
      title: "Schema",
      description:
        "Answers what attributes (type, required, default, enum values, documentation) and child elements " +
        "(with occurrence counts) are allowed at an element, read from the XSDs in the install at X4_PATH. " +
        'Give `file` (a kind such as "md", "aiscripts" or a library name, or a game path such as ' +
        '"md/my_script.xml" or "libraries/wares.xml") and exactly one of `path` (the element path from the ' +
        'root, e.g. "/mdscript/cues/cue/actions") or `sel` (a diff sel against that file, answered at the ' +
        "element it selects; what a diff add may contain there). With a game path the install has, any XPath " +
        "sel is evaluated on the merged file of the default stack (X4_MOD_PATH on top, else vanilla; XSDs always come " +
        "from vanilla); with a file kind, only absolute element steps are read.",
      inputSchema: z.object({
        file: z.string().describe('A file kind ("md", "aiscripts", "wares") or a game path of that kind.'),
        path: z.string().optional().describe('The element path from the root, e.g. "/mdscript/cues/cue".'),
        sel: z
          .string()
          .optional()
          .describe("A diff sel against `file`: any XPath for a game path the install has, else absolute element steps."),
      }),
      outputSchema: schemaResult,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    ({ file, path, sel }) =>
      withModkitErrors(async () => {
        const query = { file, ...(path === undefined ? {} : { path }), ...(sel === undefined ? {} : { sel }) } as SchemaQuery;
        // A sel is answered through the merged file of the default stack (top X4_MOD_PATH, else vanilla); a path
        // needs only the XSDs, which come from vanilla either way.
        const stack =
          sel === undefined
            ? await context.stacks.stack(requireConfigKey(resolveConfig(context.cwd, context), "X4_PATH"), VANILLA_ID)
            : await stackFromInput(context, undefined);
        const result = await context.stacks.memo(stack, "schema", query, () => schema(stack, query));
        return { content: [{ type: "text", text: summarize(result) }], structuredContent: result };
      }),
  );
}

function summarize(result: SchemaResult): string {
  const max = (m: number | "unbounded") => (m === "unbounded" ? "n" : String(m));
  const lines = [`/${result.path.join("/")} (${result.xsd}, X4 ${result.gameVersion})`];
  if (result.documentation !== undefined) lines.push(result.documentation);
  lines.push(
    `attributes: ${result.attributes.map((a) => `${a.name}${a.required ? "*" : ""}: ${a.type}`).join(", ") || "none"}`,
    `children: ${result.children.map((c) => `${c.name} [${c.minOccurs}..${max(c.maxOccurs)}]`).join(", ") || "none"}` +
      (result.anyChildren ? " (any element allowed)" : ""),
  );
  if (result.text) lines.push("text allowed");
  return lines.join("\n");
}
