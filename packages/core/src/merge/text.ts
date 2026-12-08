import { ModkitError } from "../errors.ts";
import type { Stack } from "../stack.ts";
import { XElement } from "../xml/dom.ts";
import { mergeDocument, type MergeOptions } from "./merged-file.ts";
import { unverifiedRules, type MergeRule } from "./rules.ts";
import type { Location, OpOutcome } from "./types.ts";

/**
 * One text entry `{page,t}` of one language. `text` is the entry's raw
 * content, as written: escapes and `(…)` author comments are not processed.
 * `at` is the `<t>` element's provenance.
 */
export type TextEntry = { page: number; t: number; text: string; at: Location };

/** What a layer stack makes of the text for one language. Plain JSON. */
export type MergedText = {
  /** Three digits, as in the language file's name (`"044"`). */
  language: string;
  /** The text map: the last write of each `{page,t}`, sorted by page then `t`. */
  entries: TextEntry[];
  /** Every earlier write that a later one replaced, in the order they were written. */
  overwritten: TextEntry[];
  /** One for every diff op in the language's text files, in the order they ran. */
  outcomes: OpOutcome[];
  /** The rules this merge relied on that are not `verified`. */
  rules: MergeRule[];
};

/**
 * The text for one language (`"044"`, or `"44"`) the way the game resolves
 * it (merge rule 4): each layer contributes its `t/0001-lL.xml` if it ships
 * one, else its neutral `t/0001.xml`, diff or plain. Text is then a flat map
 * `{page,t}` → string written in load order, the last write winning across
 * layers and within one file. Entries whose `page` or `t` id isn't an integer
 * are left out. Throws `text-invalid-language` and the merge's install errors.
 */
export async function mergedText(stack: Stack, language: string): Promise<MergedText> {
  return await mergedTextWithOptions(stack, language);
}

/** {@link mergedText} taking the merge's options (judged layers, broken-file handling), which the public one leaves at their defaults. Internal. */
export async function mergedTextWithOptions(stack: Stack, language: string, options: MergeOptions = {}): Promise<MergedText> {
  if (!/^\d{1,3}$/.test(language)) {
    throw new ModkitError("text-invalid-language", { language }, `${language}: a language is a number of up to 3 digits, like "044"`);
  }
  const lang = language.padStart(3, "0");
  const merged = await mergeDocument(stack, `t/0001-l${lang}.xml`, options);
  const written = new Map<string, TextEntry>();
  const overwritten: TextEntry[] = [];
  for (const page of childElements(merged.doc?.documentElement, "page")) {
    const pageId = integerId(page);
    if (pageId === undefined) continue;
    for (const t of childElements(page, "t")) {
      const tId = integerId(t);
      if (tId === undefined) continue;
      const key = `${pageId},${tId}`;
      const earlier = written.get(key);
      if (earlier) {
        overwritten.push(earlier);
        written.delete(key);
      }
      written.set(key, { page: pageId, t: tId, text: t.textContent, at: { ...t.at } });
    }
  }
  return {
    language: lang,
    entries: [...written.values()].sort((a, b) => a.page - b.page || a.t - b.t),
    overwritten,
    outcomes: merged.outcomes,
    rules: unverifiedRules(merged.relied),
  };
}

function* childElements(parent: XElement | null | undefined, name: string): Generator<XElement> {
  for (let c = parent?.firstChild; c; c = c.nextSibling) if (c instanceof XElement && c.tagName === name) yield c;
}

function integerId(element: XElement): number | undefined {
  const id = element.getAttribute("id")?.trim();
  return id !== undefined && /^\d+$/.test(id) ? Number(id) : undefined;
}
