import type { McpServer } from "@modelcontextprotocol/server";
import {
  findId,
  ID_KINDS,
  summarizeStack,
  type Definition,
  type Reference,
} from "x4-modkit";
import { z } from "zod";
import type { ToolContext } from "../server.ts";
import { withModkitErrors } from "./errors.ts";
import { unparsedFile } from "./list-files.ts";
import { idKind } from "./open-enum.ts";
import { cursorInput, decodeCursor, DEFAULT_LIMIT, encodeCursor, limitInput } from "./paging.ts";
import { stackFromInput, stackInput, stackSummary } from "./stack.ts";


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
    .enum(["missing-file", "not-in-file", "unparsed-file"])
    .optional()
    .describe(
      "The index entry's file is missing, doesn't define the id, or isn't well-formed; at and path are the entry's.",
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
  unparsed: z
    .array(unparsedFile)
    .optional()
    .describe("Files skipped as not well-formed: the answer may miss what they define or reference."),
  nextCursor: z
    .string()
    .optional()
    .describe(
      "Pass as cursor for the next page of references; absent at the end.",
    ),
});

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
        limit: limitInput("References"),
        cursor: cursorInput,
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
        const found = await context.stacks.memo(stack, "find_id", [id, kind ?? null, scope ?? null, languages ?? null], () =>
          findId(stack, id, {
            ...(kind === undefined ? {} : { kind }),
            ...(scope === undefined ? {} : { scope }),
            ...(languages === undefined ? {} : { languages }),
          }),
        );
        const total = found.kinds.reduce((n, k) => n + k.references.length, 0);
        // Cursor: r, where the next page starts in the references of every kind, in order; n, how many there were.
        const start = cursor === undefined ? 0 : decodeCursor(cursor, ["r", "n"], (p) => p.n === total && p.r <= total).r;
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
          ...(found.unparsed ? { unparsed: found.unparsed } : {}),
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
          ...(found.unparsed ?? []).map(
            (u) => `skipped, not well-formed: ${u.layer} ${u.source} ${u.gamePath} line ${u.line}`,
          ),
          ...(result.nextCursor
            ? [`more references: pass cursor ${result.nextCursor}`]
            : []),
        ].join("\n");
        return { content: [{ type: "text", text }], structuredContent: result };
      }),
  );
}
