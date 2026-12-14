import type { McpServer } from "@modelcontextprotocol/server";
import { CHECK_REPORT_SCHEMA, checkLayerFiles, type CheckReport } from "x4-modkit";
import { z } from "zod";
import type { ToolContext } from "../server.ts";
import { checkInput, checkOptions, judgedRunsInput, pageReport, pagedReportSchema } from "./check-tool.ts";
import { withModkitErrors } from "./errors.ts";

export function registerCheckLayerFilesTool(server: McpServer, context: ToolContext): void {
  server.registerTool(
    "check_layer_files",
    {
      title: "Check layer files",
      description:
        "Runs the layer-files check: reads every shipped file of each judged layer (default: the top layer), its " +
        "content.xml and every .xml in its loose folder and catalogs, as the layer ships it, before any merge. Other " +
        "layers' files are never read. Every .xml must be valid UTF-8 (not-utf8, with the byte offset of the first bad " +
        "byte) and well-formed (not-well-formed, with the parser's line and reason): neither can be allowlisted. " +
        "content.xml's id must equal its folder name (content-id). MD and AI scripts (md/*.xml, aiscripts/*.xml " +
        "that aren't diffs; diffs are check_patches') are linted: every element name must be declared in the base " +
        "game's md.xsd (or aiscripts.xsd) or common.xsd (unknown-element; element names only, not content models), " +
        "the root must be <mdscript name> (or <aiscript name>) with the file name as its name, ignoring case " +
        "(script-name), and no two cues in one MD script may share a name (duplicate-cue). Without those schemas, each script gets an info " +
        "elements-unchecked finding instead. Four load-error lints also read diffs: a <t>'s text in t/*.xml, written whole " +
        "or set by a replace of its text(), with a parenthesis not escaped as \\( or \\) (text-paren; X4 drops (...) in " +
        "text as a comment); an attribute value in md/ or aiscripts/ (also under extensions/<folder>/) with a property lookup straight on a unit value, like ($x)Cr.formatted, which must be " +
        "(($x)Cr).formatted (unit-lookup); in the same values, an expression term that combines @ with ?, like @$x?, " +
        "which X4 refuses at load; ? alone already tolerates a missing value (at-optional); and an MD cue whose conditions are all non-event ones, with no checkinterval, " +
        "checktime or onfail (nonevent-cue; only cues written whole in the file). Any of these problems is accepted by an x4-allowlist.json file entry " +
        "{layer, file, problem}; an entry that matched nothing where active is stale and fails. Returns a " +
        "check report (status pass, fail or not-checked with a reason) of file findings; findings are paged.",
      inputSchema: z.object({ ...checkInput, stack: judgedRunsInput.stack, judge: judgedRunsInput.judge }),
      outputSchema: pagedReportSchema<CheckReport>(CHECK_REPORT_SCHEMA),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    (args) =>
      withModkitErrors(async () => {
        const report = await checkLayerFiles({ ...checkOptions(context, args), judge: args.judge, labels: args.labels });
        const { page, text } = pageReport(report, args.limit, args.cursor);
        return { content: [{ type: "text", text }], structuredContent: page };
      }),
  );
}
