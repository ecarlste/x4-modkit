import type { McpServer } from "@modelcontextprotocol/server";
import {
  findId,
  ID_KINDS,
  ModkitError,
  summarizeStack,
  type Definition,
  type Reference,
} from "x4-modkit";
import { z } from "zod";
import type { ToolContext } from "../server.ts";
import { withModkitErrors } from "./errors.ts";
import { idKind } from "./open-enum.ts";
import { stackFromInput, stackInput, stackSummary } from "./stack.ts";

const DEFAULT_LIMIT = 50;

const location = z.object({
  layer: z.string(),
  source: z.string(),
  gamePath: z.string(),
  line: z.number().int().optional(),
});

const definition = z.object({
  kind: idKind(),
  id: z.string(),
  at: location.describe("The defining element's provenance."),
  path: z.string().describe("The defining element's XPath in the merged file."),
  entry: z
    .object({
      at: location,
      path: z.string(),
      name: z.string(),
      value: z.string(),
    })
    .optional()
    .describe(
      "Macro and component: the index entry naming the file (name is the id, a glob or *).",
    ),
  broken: z
    .enum(["missing-file", "not-in-file"])
    .optional()
    .describe(
      "The index entry's file is missing or doesn't define the id; at and path are the entry's.",
    ),
  language: z
    .string()
    .optional()
    .describe("Text: the language of this definition."),
}) satisfies z.ZodType<Definition>;

const reference = z.object({
  kind: idKind(),
  id: z.string(),
  at: location.describe("The referencing element's provenance."),
  path: z
    .string()
    .describe("The referencing element's XPath in the merged file."),
  attribute: z
    .string()
    .optional()
    .describe("The attribute; absent for a reference in element or text-entry text."),
  value: z
    .string()
    .describe("The attribute's raw value, or the element's or text entry's raw text."),
  via: z
    .enum(["attribute", "expression", "text"])
    .describe(
      "attribute: the value (or a list item) is the id; expression: a literal token in a value; text: in element text or nested in a text entry.",
    ),
  language: z
    .string()
    .optional()
    .describe("A ref nested in a text entry: the entry's language."),
}) satisfies z.ZodType<Reference>;

const output = z.object({
  stack: stackSummary,
  id: z.string(),
  kinds: z.array(
    z.object({
      kind: idKind().describe(
          "The id kind (an open enum): macro, component, ware, faction, loadout, job, md-script, md-cue, aiscript, text, …",
        ),
      language: z
        .string()
        .optional()
        .describe(
          "Text: the language of this group (one group per language); references outside text entries appear in each.",
        ),
      definition: definition
        .optional()
        .describe("The winning definition; absent when the id is not defined."),
      shadowed: z
        .array(definition)
        .describe(
          "Definitions that lost to the winner (first wins; for text the last write wins).",
        ),
      references: z
        .array(reference)
        .describe("This kind's part of the current reference page."),
      referenceCount: z
        .number()
        .int()
        .describe("Every reference of this kind, across all pages."),
      nearMatches: z
        .array(z.string())
        .optional()
        .describe("With no definition: up to 5 defined ids close to this one."),
    }),
  ),
  nextCursor: z
    .string()
    .optional()
    .describe(
      "Pass as cursor for the next page of references; absent at the end.",
    ),
});

/** Where the next page starts in the references of every kind, in order, and how many there were. */
type Position = { r: number; n: number };

export function registerFindIdTool(
  server: McpServer,
  context: ToolContext,
): void {
  server.registerTool(
    "find_id",
    {
      title: "Find id",
      description:
        "Finds where an id is defined and who references it across the layer stack, grouped by id kind " +
        `(${ID_KINDS.map((k) => k.kind).join(", ")}): the winning definition with its layer and location, ` +
        "shadowed duplicates, and paged references (attribute values and literal expression tokens such as " +
        "faction.argon or md.Script.Cue, and literal text refs: {page,t}, readtext.{p}.{t}, page=+line=, and refs " +
        "nested in text entries). Macros resolve through the merged index/macros.xml. Text ids resolve per " +
        "language (rule 4) and come grouped by language. A miss returns up to 5 near matches per kind.",
      inputSchema: z.object({
        id: z
          .string()
          .describe(
            "The id, e.g. energycells, argon, ship_arg_s_fighter_01_a_macro, Script.Cue for a cue, or {1001,2} for text.",
          ),
        kind: z.string().optional().describe("Only this id kind."),
        scope: z
          .array(z.string())
          .optional()
          .describe(
            "Top-level folders to read references from (default md, aiscripts, libraries, index, t; add maps). t reads the text entries' nested refs.",
          ),
        languages: z
          .array(z.string())
          .optional()
          .describe(
            'Text languages, e.g. ["044"] (default: every language the stack ships).',
          ),
        limit: z
          .number()
          .int()
          .min(1)
          .optional()
          .describe(`References per page (default ${DEFAULT_LIMIT}).`),
        cursor: z
          .string()
          .optional()
          .describe(
            "A nextCursor from an earlier call with the same arguments.",
          ),
        stack: stackInput,
      }),
      outputSchema: output,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    ({
      id,
      kind,
      scope,
      languages,
      limit = DEFAULT_LIMIT,
      cursor,
      stack: options,
    }) =>
      withModkitErrors(async () => {
        const stack = await stackFromInput(context, options);
        const found = await findId(stack, id, {
          ...(kind === undefined ? {} : { kind }),
          ...(scope === undefined ? {} : { scope }),
          ...(languages === undefined ? {} : { languages }),
        });
        const total = found.kinds.reduce((n, k) => n + k.references.length, 0);
        const start = cursor === undefined ? 0 : decodeCursor(cursor, total);
        const end = Math.min(start + limit, total);

        let offset = 0;
        const kinds = found.kinds.map((k) => {
          const from = Math.max(start - offset, 0);
          const to = Math.max(
            Math.min(end - offset, k.references.length),
            from,
          );
          offset += k.references.length;
          return {
            ...k,
            references: k.references.slice(from, to),
            referenceCount: k.references.length,
          };
        });
        const result: z.infer<typeof output> = {
          stack: summarizeStack(stack),
          id,
          kinds,
          ...(end < total
            ? { nextCursor: encodeCursor({ r: end, n: total }) }
            : {}),
        };
        const text = [
          kinds.length === 0 ? `${id}: not found` : `${id}:`,
          ...kinds.flatMap((k) => [
            `${k.kind}${k.language === undefined ? "" : ` (${k.language})`}: ${
              k.definition
                ? `${k.definition.broken ? `broken definition (${k.definition.broken})` : "defined"} in ${k.definition.at.layer} ${k.definition.at.gamePath} ${k.definition.path}`
                : "not defined"
            }; ${k.shadowed.length} shadowed; ${k.referenceCount} reference(s)` +
              (k.nearMatches?.length
                ? `; near: ${k.nearMatches.join(", ")}`
                : ""),
            ...k.references.map(
              (r) =>
                `  ${r.at.layer} ${r.at.gamePath} ${r.path} ${r.attribute === undefined ? "text" : `@${r.attribute}`}="${r.value}" (${r.via})`,
            ),
          ]),
          ...(result.nextCursor
            ? [`more references: pass cursor ${result.nextCursor}`]
            : []),
        ].join("\n");
        return { content: [{ type: "text", text }], structuredContent: result };
      }),
  );
}

function encodeCursor(position: Position): string {
  return Buffer.from(JSON.stringify(position)).toString("base64url");
}

/** The reference offset a cursor names; `invalid-cursor` if it isn't one this query returned for `total` references. */
function decodeCursor(cursor: string, total: number): number {
  try {
    const p = JSON.parse(
      Buffer.from(cursor, "base64url").toString(),
    ) as Partial<Position>;
    if (Number.isInteger(p.r) && p.n === total && p.r! >= 0 && p.r! <= total)
      return p.r!;
  } catch {
    // Not base64url JSON.
  }
  throw new ModkitError(
    "invalid-cursor",
    { cursor },
    `cursor ${JSON.stringify(cursor)} is not one this query returned`,
  );
}
