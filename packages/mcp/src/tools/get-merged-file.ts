import type { McpServer } from "@modelcontextprotocol/server";
import { mergedFile, mergedXml, ModkitError, summarizeStack, type MergeRule, type OpOutcome } from "x4-modkit";
import { z } from "zod";
import type { ToolContext } from "../server.ts";
import { withModkitErrors } from "./errors.ts";
import { idKind, opOutcomeKind } from "./open-enum.ts";
import { stackFromInput, stackInput, stackSummary } from "./stack.ts";

/** The XML piece size: pieces end after the last `>` within it. */
export const PIECE_SIZE = 40_000;
/** A piece is never cut shorter than this to end after a `>`. */
const MIN_PIECE = PIECE_SIZE / 2;
const DEFAULT_LIMIT = 50;

const mergeRule = z.object({
  id: z.string(),
  summary: z.string(),
  status: z.enum(["verified", "documented", "inferred"]),
  evidence: z.string(),
}) satisfies z.ZodType<MergeRule>;

const location = z.object({
  layer: z.string(),
  source: z.string(),
  gamePath: z.string(),
  line: z.number().int().optional(),
});

const opOutcome = z.object({
  kind: opOutcomeKind().describe("An open enum: applied, if-false, no-match, multi-match, orphan, text-replace, bad-pos, …"),
  op: z
    .enum(["add", "replace", "remove", "append", "file"])
    .describe('The diff op; "append" for a rule-3 shadowed definition, "file" for an unread file.'),
  sel: z.string(),
  silent: z.boolean(),
  matched: z.number().int().optional(),
  at: location.describe("The op: its layer, source, the diff file's game path and line."),
  target: z.string(),
  opIndex: z.number().int(),
  definition: z
    .object({ kind: idKind(), id: z.string(), winner: location, identical: z.boolean() })
    .optional()
    .describe("For shadowed: the id kind and id that lost, where the winning definition is, and whether the loser equals it canonically."),
}) satisfies z.ZodType<OpOutcome>;

const output = z.object({
  stack: stackSummary,
  gamePath: z.string(),
  /** Empty when no layer has the file. */
  xml: z.string().describe("This piece of the merged XML (or of the sel slice), starting at offset."),
  offset: z.number().int().describe("Where this piece starts in the whole XML, in characters."),
  totalLength: z.number().int().describe("The length of the whole XML (or sel slice), in characters."),
  matched: z.number().int().optional().describe("With sel: how many subtrees it matched."),
  outcomeCounts: z
    .record(z.string(), z.record(opOutcomeKind(), z.number().int()))
    .describe("Op outcomes by layer id, then by kind (an open enum), for every diff op at this path."),
  outcomes: z.array(opOutcome).optional().describe("With outcomes: true, this page of the op outcomes in the order they ran."),
  rules: z.array(mergeRule).describe("The merge rules this file relied on that are not verified in game."),
  nextCursor: z.string().optional().describe("Pass as cursor for the next XML piece and outcome page; absent at the end."),
});

/** Where the next call resumes: XML offset, outcome index, and the XML length it was made for. */
type Position = { x: number; o: number; n: number };

export function registerGetMergedFileTool(server: McpServer, context: ToolContext): void {
  server.registerTool(
    "get_merged_file",
    {
      title: "Get merged file",
      description:
        "Merges one game path through the layer stack the way the game does and returns the merged XML in " +
        `pieces of about ${PIECE_SIZE / 1000}k characters (follow nextCursor), or only the subtrees a sel matches; ` +
        "the count of diff-op outcomes by layer (applied, if-false, no-match, multi-match, orphan, text-replace, " +
        "bad-pos, …); optionally the paged outcome list and inline provenance; and the rules relied on that are " +
        "not verified in game.",
      inputSchema: z.object({
        gamePath: z.string().describe("The game path, e.g. libraries/wares.xml (case and slashes don't matter)."),
        sel: z.string().optional().describe("An XPath: return only the subtrees it matches, in document order."),
        provenance: z
          .boolean()
          .optional()
          .describe("Add mk:layer and mk:src (source/gamePath:line) on the root and wherever the layer changes."),
        outcomes: z.boolean().optional().describe("Add the list of op outcomes, paged with limit and cursor."),
        limit: z.number().int().min(1).optional().describe(`Outcomes per page (default ${DEFAULT_LIMIT}).`),
        cursor: z.string().optional().describe("A nextCursor from an earlier call with the same arguments."),
        stack: stackInput,
      }),
      outputSchema: output,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    ({ gamePath, sel, provenance, outcomes: withOutcomes, limit = DEFAULT_LIMIT, cursor, stack: options }) =>
      withModkitErrors(async () => {
        const stack = await stackFromInput(context, options);
        const { file, whole } = await context.stacks.memo(
          stack,
          "get_merged_file",
          [gamePath, sel ?? null, provenance ?? false],
          async () => {
            const file = await mergedFile(stack, gamePath, sel === undefined ? {} : { sel });
            return { file, whole: mergedXml(file, { provenance: provenance ?? false }) };
          },
        );
        const at = cursor === undefined ? { x: 0, o: 0, n: whole.length } : decodeCursor(cursor);
        if (at.n !== whole.length || at.x > whole.length || at.o > file.outcomes.length) throw invalidCursor(cursor!);

        const end = pieceEnd(whole, at.x);
        const outcomeEnd = withOutcomes ? Math.min(at.o + limit, file.outcomes.length) : at.o;
        const more = end < whole.length || (withOutcomes === true && outcomeEnd < file.outcomes.length);

        const outcomeCounts: Record<string, Record<string, number>> = {};
        for (const o of file.outcomes) {
          const counts = (outcomeCounts[o.at.layer] ??= {});
          counts[o.kind] = (counts[o.kind] ?? 0) + 1;
        }
        const result: z.infer<typeof output> = {
          stack: summarizeStack(stack),
          gamePath: file.gamePath,
          xml: whole.slice(at.x, end),
          offset: at.x,
          totalLength: whole.length,
          ...(file.matched === undefined ? {} : { matched: file.matched }),
          outcomeCounts,
          ...(withOutcomes ? { outcomes: file.outcomes.slice(at.o, outcomeEnd) } : {}),
          rules: file.rules,
          ...(more ? { nextCursor: encodeCursor({ x: end, o: outcomeEnd, n: whole.length }) } : {}),
        };
        const text = [
          `${file.gamePath}: ${whole.length} characters${whole ? "" : file.matched === 0 ? " (sel matched nothing)" : " (no layer has this file)"}` +
            (file.matched ? `, ${file.matched} subtrees matched` : "") +
            (end - at.x < whole.length ? `; this piece is ${at.x}–${end}` : ""),
          ...Object.entries(outcomeCounts).map(
            ([layer, counts]) =>
              `${layer}: ${Object.entries(counts)
                .map(([kind, n]) => `${n} ${kind}`)
                .join(", ")}`,
          ),
          ...file.rules.map((r) => `relies on ${r.status} rule ${r.id}: ${r.summary}`),
          ...(result.nextCursor ? [`more: pass cursor ${result.nextCursor}`] : []),
        ].join("\n");
        return { content: [{ type: "text", text }], structuredContent: result };
      }),
  );
}

/** Where the piece starting at `start` ends: after its last `>`, unless that would leave it under half size. */
function pieceEnd(xml: string, start: number): number {
  let end = start + PIECE_SIZE;
  if (end >= xml.length) return xml.length;
  const tag = xml.lastIndexOf(">", end - 1);
  if (tag >= start + MIN_PIECE) return tag + 1;
  // No tag end near: cut anywhere but inside a surrogate pair.
  const code = xml.charCodeAt(end - 1);
  if (code >= 0xd800 && code <= 0xdbff) end--;
  return end;
}

function encodeCursor(position: Position): string {
  return Buffer.from(JSON.stringify(position)).toString("base64url");
}

function decodeCursor(cursor: string): Position {
  try {
    const p = JSON.parse(Buffer.from(cursor, "base64url").toString()) as Partial<Position>;
    if ([p.x, p.o, p.n].every((v) => Number.isInteger(v) && (v as number) >= 0)) return p as Position;
  } catch {
    // Not base64url JSON.
  }
  throw invalidCursor(cursor);
}

function invalidCursor(cursor: string): ModkitError<"invalid-cursor"> {
  return new ModkitError("invalid-cursor", { cursor }, `cursor ${JSON.stringify(cursor)} is not one this query returned`);
}
