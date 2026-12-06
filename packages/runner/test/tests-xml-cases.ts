/**
 * `tests.xml` cases shared by the preflight tests (the runner refuses each
 * invalid one, naming its problem) and the XSD tests (the published schema
 * agrees). Modelled on pirates' checks of its test lists
 * (`tests/python/test_game_tests_list.py`): a name listed twice, a list naming
 * what isn't declared, a line break read from the raw text because an XML
 * parser turns it into a space.
 */

const TIER = `<tier name="fast" gamestart="mymod_test_start"/>`;
const LIMIT = `<limit timing="default" value="1min"/>`;

/** A `tests.xml` holding `body` under `<tests marker="[mymod-test]">`. */
export function testsDoc(body: string, root = `marker="[mymod-test]"`): string {
  return `<?xml version="1.0" encoding="utf-8"?>\n<tests ${root}>\n${body}\n</tests>\n`;
}

/** A `<test>` in tier fast with a default limit, plus `attrs` and `children`. */
function test(attrs: string, children = LIMIT): string {
  return `  <test ${attrs}>${children}</test>`;
}

const ok = (id: string, more = "") => test(`id="${id}" cue="md.T.Run" tiers="fast"${more}`);

export type ValidCase = { name: string; xml: string };

/** Valid files: the runner reports them and the XSD accepts them. */
export const VALID_CASES: ValidCase[] = [
  {
    name: "every element and attribute",
    xml: testsDoc(
      [
        `<ready limit="90s"/>`,
        TIER,
        `<tier name="full" gamestart="mymod_full" timing="real" hold="long"/>`,
        test(
          `id="capture a ship" cue="md.T.Capture" tiers="fast full" speed="realtime"`,
          `<limit timing="default" value="2min"/><limit timing="real" value="1.5h"/><param name="faction" value="faction.pirate"/><param name="count" value="3"/>`,
        ),
        test(`id="no limits" cue="md.T.Capture" tiers="full"`, ""),
      ].join("\n"),
    ),
  },
  { name: "a tier with no tests yet", xml: testsDoc(TIER) },
  {
    name: "a schema location for editors",
    xml: testsDoc(
      [TIER, ok("a")].join("\n"),
      `xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="../node_modules/x4-mod-runner/schemas/tests.xsd" marker="[m]"`,
    ),
  },
];

export type InvalidCase = {
  name: string;
  xml: string;
  /** What the runner's refusal says, after `Invalid <path>: `. */
  problem: string;
  /** Whether the XSD alone refuses it; the rest are rules the schema can't express. */
  xsd: boolean;
};

/** Invalid files: the runner refuses each at preflight, naming the problem. */
export const INVALID_CASES: InvalidCase[] = [
  { name: "malformed XML", xml: testsDoc(`${TIER}\n<test id="a"`), problem: "isn't well-formed XML", xsd: true },
  { name: "a root other than tests", xml: `<suite marker="[m]">${TIER}</suite>`, problem: `line 1: the root element must be <tests>, not <suite>`, xsd: true },
  { name: "no marker", xml: testsDoc(TIER, ""), problem: `line 2: <tests> needs a marker`, xsd: true },
  { name: "an empty marker", xml: testsDoc(TIER, `marker=""`), problem: `line 2: <tests> needs a non-empty marker`, xsd: true },
  { name: "no tier", xml: testsDoc(`<ready limit="1min"/>`), problem: "line 2: <tests> needs at least one <tier>", xsd: true },
  { name: "a ready limit that isn't a duration", xml: testsDoc(`<ready limit="2 minutes"/>\n${TIER}`), problem: `line 3: <ready> limit must be a duration such as 2min, not "2 minutes"`, xsd: true },
  { name: "two ready limits", xml: testsDoc(`<ready limit="1min"/>\n<ready limit="2min"/>\n${TIER}`), problem: "line 4: <tests> takes one <ready>", xsd: true },
  { name: "ready after a tier", xml: testsDoc(`${TIER}\n<ready limit="1min"/>`), problem: "line 4: <ready> must come before every <tier> and <test>", xsd: true },
  { name: "a tier after a test", xml: testsDoc(`${TIER}\n${ok("a")}\n<tier name="b" gamestart="g"/>`), problem: "line 5: <tier> must come before every <test>", xsd: true },
  { name: "an unknown element", xml: testsDoc(`${TIER}\n<suite/>`), problem: "line 4: <tests> doesn't take a <suite> element", xsd: true },
  { name: "an unknown attribute", xml: testsDoc(`${TIER}\n${ok("a", ` timeout="2min"`)}`), problem: "line 4: <test> has an attribute timeout it doesn't take", xsd: true },
  { name: "text in an element", xml: testsDoc(`${TIER}\n<test id="a" cue="c" tiers="fast">run it</test>`), problem: "line 4: <test> doesn't take text", xsd: true },
  { name: "a tier declared twice", xml: testsDoc(`${TIER}\n${TIER}`), problem: `line 4: tier fast is declared twice`, xsd: true },
  { name: "a tier with no gamestart", xml: testsDoc(`<tier name="fast"/>`), problem: "line 3: <tier> needs a gamestart", xsd: true },
  { name: "a tier name with a space", xml: testsDoc(`<tier name="pull request" gamestart="g"/>`), problem: `line 3: <tier> name must be letters, digits, ".", "_" or "-", not "pull request"`, xsd: true },
  { name: "a hold other than long", xml: testsDoc(`<tier name="fast" gamestart="g" hold="short"/>`), problem: `line 3: <tier> hold must be "long", not "short"`, xsd: true },
  { name: "a test id listed twice", xml: testsDoc(`${TIER}\n${ok("a")}\n${ok("a")}`), problem: `line 5: test id "a" is declared twice`, xsd: true },
  { name: "an id with a colon", xml: testsDoc(`${TIER}\n${ok("capture: a ship")}`), problem: `line 4: test id "capture: a ship" can't contain ":", ",", a line break, or a leading or trailing space`, xsd: true },
  { name: "an id with a comma", xml: testsDoc(`${TIER}\n${ok("a,b")}`), problem: `line 4: test id "a,b" can't contain`, xsd: true },
  { name: "an id with a leading space", xml: testsDoc(`${TIER}\n${ok(" a")}`), problem: `line 4: test id " a" can't contain`, xsd: true },
  { name: "an id with a trailing space", xml: testsDoc(`${TIER}\n${ok("a ")}`), problem: `line 4: test id "a " can't contain`, xsd: true },
  { name: "an empty id", xml: testsDoc(`${TIER}\n${ok("")}`), problem: `line 4: <test> needs a non-empty id`, xsd: true },
  { name: "an id with a line break as a character reference", xml: testsDoc(`${TIER}\n${ok("a&#10;b")}`), problem: `line 4: test id "a\\nb" can't contain`, xsd: true },
  // An XML parser turns a raw line break in an attribute into a space, so only the raw text shows it.
  { name: "an id with a raw line break", xml: testsDoc(`${TIER}\n${ok("a\nb")}`), problem: `line 4: test id "a b" can't contain`, xsd: false },
  { name: "a test with no cue", xml: testsDoc(`${TIER}\n${test(`id="a" tiers="fast"`)}`), problem: "line 4: <test> needs a cue", xsd: true },
  { name: "a test in no tier", xml: testsDoc(`${TIER}\n${test(`id="a" cue="c" tiers=" "`)}`), problem: `line 4: test "a" needs at least one tier in tiers`, xsd: true },
  { name: "a test in an undeclared tier", xml: testsDoc(`${TIER}\n${test(`id="a" cue="c" tiers="fast release"`)}`), problem: `line 4: test "a" is in tier release, which isn't declared`, xsd: false },
  { name: "a test naming a tier twice", xml: testsDoc(`${TIER}\n${test(`id="a" cue="c" tiers="fast fast"`)}`), problem: `line 4: test "a" names tier fast twice`, xsd: false },
  { name: "an unknown speed", xml: testsDoc(`${TIER}\n${ok("a", ` speed="fast"`)}`), problem: `line 4: <test> speed must be "seta" or "realtime", not "fast"`, xsd: true },
  { name: "a limit that isn't a duration", xml: testsDoc(`${TIER}\n${test(`id="a" cue="c" tiers="fast"`, `<limit timing="default" value="120"/>`)}`), problem: `line 4: <limit> value must be a duration such as 2min, not "120"`, xsd: true },
  { name: "two limits for one timing", xml: testsDoc(`${TIER}\n${test(`id="a" cue="c" tiers="fast"`, `${LIMIT}${LIMIT}`)}`), problem: `line 4: test "a" has two limits for timing default`, xsd: true },
  { name: "a param after a limit", xml: testsDoc(`${TIER}\n${test(`id="a" cue="c" tiers="fast"`, `<param name="p" value="1"/>${LIMIT}`)}`), problem: "line 4: <limit> must come before every <param>", xsd: true },
  { name: "a param declared twice", xml: testsDoc(`${TIER}\n${test(`id="a" cue="c" tiers="fast"`, `<param name="p" value="1"/><param name="p" value="2"/>`)}`), problem: `line 4: test "a" has two params named p`, xsd: true },
  { name: "a param name that isn't an MD name", xml: testsDoc(`${TIER}\n${test(`id="a" cue="c" tiers="fast"`, `<param name="$p" value="1"/>`)}`), problem: `line 4: <param> name must be an MD variable name without "$", not "$p"`, xsd: true },
  { name: "a param with no value", xml: testsDoc(`${TIER}\n${test(`id="a" cue="c" tiers="fast"`, `<param name="p"/>`)}`), problem: "line 4: <param> needs a value", xsd: true },
  // The harness signals the cue with table[$id = ...] plus the params, so a param named id would hide the test's id.
  { name: "a param named id", xml: testsDoc(`${TIER}\n${test(`id="a" cue="c" tiers="fast"`, `<param name="id" value="'b'"/>`)}`), problem: `line 4: test "a" has a param named id, which the harness sets to the test's id`, xsd: false },
];
