/**
 * The literal text-reference forms the game uses, read from attribute values,
 * element text and text entries. Variable and expression forms
 * (`{$page,3}`, `readtext.{$p}.{2}`) and malformed tokens (`{20201.55201}`)
 * are skipped silently.
 */

/** The canonical text id of `{page,t}`: `"{1001,2}"`. */
export function textId(page: number | string, t: number | string): string {
  return `{${Number(page)},${Number(t)}}`;
}

/** A text id as written (`"{1001, 2}"`) made canonical (`"{1001,2}"`); `undefined` if it isn't one. */
export function parseTextId(id: string): string | undefined {
  const m = /^\s*\{\s*(\d+)\s*,\s*(\d+)\s*\}\s*$/.exec(id);
  return m ? textId(m[1]!, m[2]!) : undefined;
}

const LITERAL =
  /readtext\.\{\s*(\d+)\s*\}\.\{\s*(\d+)\s*\}|\{\s*(\d+)\s*,\s*(\d+)\s*\}/g;

/**
 * The text ids an attribute value or element text names, in order: each
 * literal `{p,t}` and each fully literal `readtext.{p}.{t}`. `whole` is true
 * when the token is the entire (trimmed) value.
 */
export function literalTextIds(
  value: string,
): { id: string; form: "pair" | "readtext"; whole: boolean }[] {
  const found: { id: string; form: "pair" | "readtext"; whole: boolean }[] = [];
  for (const m of value.matchAll(LITERAL)) {
    const before = value[m.index - 1];
    const whole = m[0] === value.trim();
    if (m[1] !== undefined) {
      if (before !== undefined && /[\w.$@]/.test(before)) continue;
      found.push({ id: textId(m[1], m[2]!), form: "readtext", whole });
    } else {
      if (before === "\\") continue;
      found.push({ id: textId(m[3]!, m[4]!), form: "pair", whole });
    }
  }
  return found;
}

/**
 * The text ids a text entry of `page` refers to, in order: `{p,t}` and the
 * same-page `{,t}`, spaces allowed. A `\`-escaped character is literal, and
 * an unescaped `(…)` is an author comment the game strips, so refs inside it
 * don't count (inferred).
 */
export function nestedTextIds(text: string, page: number): string[] {
  const found: string[] = [];
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === "\\") i++;
    else if (ch === "(") depth++;
    else if (ch === ")") depth = Math.max(0, depth - 1);
    else if (ch === "{" && depth === 0) {
      const m = /^\{\s*(\d*)\s*,\s*(\d+)\s*\}/.exec(text.slice(i, i + 40));
      if (m) {
        found.push(textId(m[1] === "" ? page : m[1]!, m[2]!));
        i += m[0].length - 1;
      }
    }
  }
  return found;
}
