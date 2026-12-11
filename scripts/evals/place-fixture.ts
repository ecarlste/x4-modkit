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

/** A moment's calendar fields, on the machine's clock or in UTC. */
function clock(ms: number, utc: boolean) {
  const t = new Date(ms);
  return utc
    ? { y: t.getUTCFullYear(), mo: t.getUTCMonth(), d: t.getUTCDate(), wd: t.getUTCDay(), h: t.getUTCHours(), mi: t.getUTCMinutes(), s: t.getUTCSeconds() }
    : { y: t.getFullYear(), mo: t.getMonth(), d: t.getDate(), wd: t.getDay(), h: t.getHours(), mi: t.getMinutes(), s: t.getSeconds() };
}

/**
 * A way the runner and the game write a moment. A fixture writes every one on the same clock, so each is read as UTC;
 * a re-dated one is written as the runner would: the run id and the game log's times on the machine's clock (the
 * game's), the summary's `Z` times in UTC.
 */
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
      const t = clock(ms, false);
      return `${t.y}${pad(t.mo + 1)}${pad(t.d)}-${pad(t.h)}${pad(t.mi)}${pad(t.s)}`;
    },
  },
  {
    // ISO 8601, with or without milliseconds and Z: the summary's times, and the log header's start without Z.
    pattern: /\b(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(\.\d{3})?(Z?)/g,
    read: ([, y, mo, d, h, mi, s, frac]) => Date.UTC(+y!, +mo! - 1, +d!, +h!, +mi!, +s!, frac ? +frac.slice(1) : 0),
    write: (ms, [, , , , , , , frac, z]) => {
      const t = clock(ms, z === "Z");
      const millis = frac ? `.${pad(new Date(ms).getUTCMilliseconds(), 3)}` : "";
      return `${t.y}-${pad(t.mo + 1)}-${pad(t.d)}T${pad(t.h)}:${pad(t.mi)}:${pad(t.s)}${millis}${z}`;
    },
  },
  {
    // The game log's first line: `Logfile started, time Fri Nov 20 15:10:02 2026`, the day padded with a space.
    pattern: /\b(?:Sun|Mon|Tue|Wed|Thu|Fri|Sat) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) ([ \d]\d) (\d{2}):(\d{2}):(\d{2}) (\d{4})\b/g,
    read: ([, mo, d, h, mi, s, y]) => Date.UTC(+y!, MONTHS.indexOf(mo!), +d!, +h!, +mi!, +s!),
    write: (ms) => {
      const t = clock(ms, false);
      return `${DAYS[t.wd]} ${MONTHS[t.mo]} ${String(t.d).padStart(2, " ")} ${pad(t.h)}:${pad(t.mi)}:${pad(t.s)} ${t.y}`;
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

/** Copies `fixture` to `dest` with the workspace's paths filled in and, given `redateTo`, re-dated to end a minute before it. */
function placeFixture(fixture: string, dest: string, options: { repo: string; archive: string; redateTo?: number }) {
  cpSync(fixture, dest, { recursive: true });
  const paths = walk(dest);
  const texts = new Map(paths.filter((p) => !statSync(p).isDirectory() && isText(p)).map((p) => [p, readFileSync(p, "utf8")]));
  const latest = Math.max(...[...texts.values()].flatMap(moments), ...paths.flatMap((p) => moments(basename(p))));
  const redate = options.redateTo !== undefined && Number.isFinite(latest);
  const shift = redate ? Math.floor(options.redateTo! / 1000) * 1000 - 60_000 - latest : 0;
  for (const [path, text] of texts) {
    const dated = redate ? shiftDates(text, shift) : text;
    writeFileSync(path, dated.replaceAll("@ARCHIVE@", options.archive).replaceAll("@REPO@", options.repo));
  }
  if (redate) {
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
  placeFixture(fixture, dest, { repo, archive, ...(flag && { redateTo: now }) });
}
