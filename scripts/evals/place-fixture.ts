// Copies a game-test-runner case's fixture folder into its workspace (evals/game-test-runner/workspace.sh), filling
// in @REPO@ and @ARCHIVE@ in its JSON and text files. With --redate (run cases) it also moves every date in the copy,
// folder names too, by one shift that puts the latest a minute before now: a run the agent starts today then
// replays a record of today, not one weeks old that it would rightly remark on (#221). Explain cases keep their
// dates: their prompt names the run id.
//
//   node scripts/evals/place-fixture.ts <fixture> <dest> <repo> <archive> [--redate]
//
// X4MK_EVAL_NOW stands in for the clock in tests.
import { cpSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, join } from "node:path";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const pad = (n: number, width = 2) => String(n).padStart(width, "0");

/** A way the runner and the game write a moment. Every one is read and written as UTC: only the shift matters. */
interface DateForm {
  pattern: RegExp;
  /** `match` is the whole match, then its groups, as `exec` and `replace` give them. */
  read(match: (string | undefined)[]): number;
  write(ms: number, match: (string | undefined)[]): string;
}

const FORMS: DateForm[] = [
  {
    // A run id, YYYYMMDD-HHMMSS.
    pattern: /\b(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})\b/g,
    read: ([, y, mo, d, h, mi, s]) => Date.UTC(+y!, +mo! - 1, +d!, +h!, +mi!, +s!),
    write: (ms) => {
      const t = new Date(ms);
      return `${t.getUTCFullYear()}${pad(t.getUTCMonth() + 1)}${pad(t.getUTCDate())}-${pad(t.getUTCHours())}${pad(t.getUTCMinutes())}${pad(t.getUTCSeconds())}`;
    },
  },
  {
    // ISO 8601, with or without milliseconds and Z: the summary's times and the log header's start.
    pattern: /\b(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(\.\d{3})?(Z?)/g,
    read: ([, y, mo, d, h, mi, s, frac]) => Date.UTC(+y!, +mo! - 1, +d!, +h!, +mi!, +s!, frac ? +frac.slice(1) : 0),
    write: (ms, [, , , , , , , frac, z]) => {
      const iso = new Date(ms).toISOString();
      return `${iso.slice(0, 19)}${frac ? iso.slice(19, 23) : ""}${z}`;
    },
  },
  {
    // The game log's first line: `Logfile started, time Fri Nov 20 15:10:02 2026`, the day padded with a space.
    pattern: /\b(?:Sun|Mon|Tue|Wed|Thu|Fri|Sat) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) ([ \d]\d) (\d{2}):(\d{2}):(\d{2}) (\d{4})\b/g,
    read: ([, mo, d, h, mi, s, y]) => Date.UTC(+y!, MONTHS.indexOf(mo!), +d!, +h!, +mi!, +s!),
    write: (ms) => {
      const t = new Date(ms);
      const day = String(t.getUTCDate()).padStart(2, " ");
      return `${DAYS[t.getUTCDay()]} ${MONTHS[t.getUTCMonth()]} ${day} ${pad(t.getUTCHours())}:${pad(t.getUTCMinutes())}:${pad(t.getUTCSeconds())} ${t.getUTCFullYear()}`;
    },
  },
];

const moments = (text: string) => FORMS.flatMap((form) => [...text.matchAll(form.pattern)].map((m) => form.read([...m])));
const shiftDates = (text: string, shift: number) =>
  FORMS.reduce(
    (out, form) =>
      out.replace(form.pattern, (...args: (string | number | undefined)[]) => {
        // replace passes the match and its groups, then the offset and the whole string.
        const match = args.slice(0, -2) as (string | undefined)[];
        return form.write(form.read(match) + shift, match);
      }),
    text,
  );

/** Every path under `dir`, deepest first, so a folder is renamed only after what's inside it. */
function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? [...walk(path), path] : [path];
  });
}

const isText = (path: string) => [".json", ".txt"].includes(extname(path));

export function placeFixture(fixture: string, dest: string, options: { repo: string; archive: string; now?: number }) {
  cpSync(fixture, dest, { recursive: true });
  const paths = walk(dest);
  const texts = new Map(paths.filter((p) => !statSync(p).isDirectory() && isText(p)).map((p) => [p, readFileSync(p, "utf8")]));
  let shift = 0;
  if (options.now !== undefined) {
    const latest = Math.max(...[...texts.values()].flatMap(moments), ...paths.flatMap((p) => moments(basename(p))));
    if (Number.isFinite(latest)) shift = Math.floor(options.now / 1000) * 1000 - 60_000 - latest;
  }
  for (const [path, text] of texts) {
    writeFileSync(path, shiftDates(text, shift).replaceAll("@ARCHIVE@", options.archive).replaceAll("@REPO@", options.repo));
  }
  if (shift) {
    for (const path of paths) {
      const renamed = shiftDates(basename(path), shift);
      if (renamed !== basename(path)) renameSync(path, join(dirname(path), renamed));
    }
  }
}

if (import.meta.main) {
  const [fixture, dest, repo, archive, flag] = process.argv.slice(2);
  if (!fixture || !dest || !repo || !archive || (flag && flag !== "--redate")) {
    process.stderr.write("usage: place-fixture.ts <fixture> <dest> <repo> <archive> [--redate]\n");
    process.exit(2);
  }
  const now = process.env.X4MK_EVAL_NOW ? Date.parse(process.env.X4MK_EVAL_NOW) : Date.now();
  placeFixture(fixture, dest, { repo, archive, ...(flag && { now }) });
}
