/**
 * The XPath fixture corpus: hand-written documents and every `sel`/`if`
 * shape the fixture tests use, plus the shapes the prototypes counted as
 * common in real diffs (#15). Nothing here is copied from game files.
 * New fixture expressions belong here too, so the fast path is diff-tested
 * against the fallback on them.
 */

export const CORPUS_DOCUMENTS: Record<string, string> = {
  "md script": `<mdscript name="T">
  <cues>
    <cue name="Run" instantiate="true">
      <conditions><event_game_started/></conditions>
      <actions>
        <debug_text comment="m4"/>
        <debug_text comment="m4"/>
        <debug_text comment="i7">text one</debug_text>
        <set_value name="$shipfaction" exact="faction.argon"/>
        <set_value name="$shipfaction" exact="faction.teladi"/>
        <!-- a comment -->
        <set_value name="$x" exact="1" chance="50"/>
      </actions>
      <cues>
        <cue name="Inner">
          <actions><debug_text comment="p1"/><![CDATA[cdata text]]></actions>
          <cues><cue name="Deep"><actions><debug_text comment="end"/></actions></cue></cues>
        </cue>
      </cues>
    </cue>
    <cue name="Other" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
      <actions><debug_text comment="a"/><debug_text comment="b"/></actions>
    </cue>
  </cues>
</mdscript>`,
  "library": `<wares>
  <ware id="energy" name="{20201,301}" transport="container" tags="economy">
    <price min="10" average="16" max="22"/>
    <production time="60" amount="175" method="default"><primary><ware ware="x" amount="1"/></primary></production>
  </ware>
  <ware id="food" name="{20201,401}" transport="container"><price min="1" average="2" max="3"/></ware>
  <ware id="sw &quot;quoted&quot;" name="it's"><price/></ware>
  <r name="a"><a v="1" id="one">t1</a><a v="2">t2<b n="x"/></a><c><d/><d/></c><c><d/></c></r>
</wares>`,
  "flat": `<r a="1" b="2"><a v="1" id="x">one</a><a v="2">two</a><b n="1"/><b n="2"/><x/></r>`,
};

/** Shapes the fast path must answer itself. */
export const FAST_PATH_SHAPES: string[] = [
  "/mdscript",
  "/mdscript/cues",
  "/mdscript/cues/cue[@name='Run']/actions",
  "/mdscript/cues/cue[@name=\"Run\"]/actions/debug_text[3]",
  "/mdscript/cues/cue[1]/actions/set_value[@name='$shipfaction'][2]/@exact",
  "/mdscript/cues/cue[@name='Run' and @instantiate='true']/actions/debug_text[@comment='i7']/text()",
  "/mdscript/cues/cue/actions/*[@chance]",
  "/mdscript/*/cue[2]",
  "//debug_text[@comment='m4']",
  "//debug_text[@comment='i7']/text()",
  "//cue[@name='Inner']/actions/debug_text",
  "//cue/actions",
  "//set_value[@name='$shipfaction']/@exact",
  "//set_value[@name='$x' and @exact='1'][@chance]",
  "//ware[@id='energy']/price/@max",
  "//ware",
  "//a",
  "/r/a/@v",
  "/r/a/text()",
  "/r/@a",
  "//cue [ @name = 'Run' ]",
  " /mdscript/cues ",
];

/** Shapes the fast path must leave to the fallback (they are still diff-tested). */
export const FALLBACK_SHAPES: string[] = [
  "/mdscript/cues//cue[@name='Deep']",
  "//cue[2]",
  "//debug_text[1]",
  "/r/a[1 and @v]",
  "//*",
  "//*[@name]",
  "//cue[not(@instantiate)]",
  "//debug_text[@comment='a' or @comment='b']",
  "//a/@id[.='one']",
  "//comment()",
  "(//c/d)[2]",
  "//a[contains(@v,'1')]",
  "count(//a)",
  "mdscript",
  "r/a",
  "mdscript/cues/cue[@name='Run']/actions/debug_text[@comment='rs1']",
  "cues/cue[@name='Run']/actions/debug_text[@comment='rs2']",
  ".//debug_text[@comment='rs3']",
  "descendant::debug_text[@comment='rs4']",
  "self::debug_text",
  ".",
  "//cue/@xmlns:xsi",
  "//cue[@xmlns]",
  "//cue/@xmlns",
  "/mdscript/cues/cue[last()]",
  "//x:a",
  "//r[",
  "nosuchfunction(//r)",
  "/",
  "//@id",
  "/r/a/node()",
];

/** Every expression the fixture tests use, plus the two lists above. */
export const CORPUS_EXPRESSIONS: string[] = [
  ...FAST_PATH_SHAPES,
  ...FALLBACK_SHAPES,
  // from the merged-file and MCP fixture tests
  "//faction[@id='xenon']",
  "/jobs/job[@id='j1']",
  "//debug_text[@comment='m4']",
  "//debug_text[@comment='missing']",
  "count(//debug_text[@comment='m4']) = 2",
  "debug_text[@comment='i7']",
  "self::debug_text[@comment='i7']",
  "cues",
  "//ware[@id=\"food\"]",
  "//ware[@id='sw \"quoted\"']",
  "//ware[@name=\"it's\"]",
  "/god",
  "/wares",
  "/new",
  "/r",
  "/r/@b",
  "/r/a",
  "/r/b",
  "/r/x",
  "//c[1]/d",
  "/r/c[2]/d",
  "//r/c/d[2]",
  "//comment()[. = ' a comment ']",
  "//comment()[.=' a comment ']",
  "//b[@n=\"x\"]",
  "//a[@v='2']",
  "//r[@name='a']",
  "count(/r)",
  "string(//nothing)",
  "//debug_text[@comment='a'] or.='b'",
  "//a[0]",
  "//r/a[3]",
  "/r/a[02]",
  "/mdscript/cues/cue/cues/cue/cues/cue/actions/debug_text/@comment",
  "//actions/text()",
  "//cue[@name='Inner']/actions/text()",
  "//cue/cues/cue",
  // from the regression harvest (harvest.test.ts, #58)
  '//a[@id="x"]',
  "//a[contains(@v,'2')]",
  "//a[@id='x' and @v='1']",
  "//comment()[. = ' note ']",
  "(//c/d)[3]",
  "/r/a[last()]",
  "/r/*[@n]",
  "/r/t/text()",
  "/r/b | /r/nothing",
  "//a[@v!='1']",
  "//a[@v=2]",
  "//b/preceding-sibling::a[1]",
  "/r/b/@*",
  "count(/r/a) = 2",
  "/wares/ware[@id='a']/@id",
  "/wares/ware[@id='b']",
  "//dock[@tags='s']/offset[2]",
  "/r/sound[@id='a'][2]",
  "/r/a/@tags",
  "/r/a/@missing",
  "//ships",
  "/wares/ware[@id='weapon_gen_m_disabler_01_mk1']",
  "//x[@v='t']/@v",
  "/a/p1/x/@v",
  "//cue[@name='Gone']",
  "//god/bail/@value",
  "//do_if[@value='not ship_xs and $firestorpedo?']",
  "/equipmentmods/ship",
  "not(//radarrange[@ware='hh'])",
  "//cue[@name='Other']/actions/do_if",
  "//cue[@name='Other']/actions/do_if[not(@comment)]",
  "//cue[@name='Other']/actions/do_if[@comment='patch']",
  "not(/a/h)",
  "//page[@id='8008574']/t[@id='112']/text()",
  "/gamestarts/gamestart[@id='b']",
  "/mdscript/cues/cue/actions/x[@v='a'][2]",
  "//cue[@name='Second']/@name",
  "/mdscript/cues/cue[@name='Second'",
  "count(//x)",
  "//set_value[@name='$damageminpercent']",
  "//cue[@name='PlayerOwnedShipAttacks']//do_if[@value='1']",
  "//do_elseif[@value=\"$section == 'x'\"]",
  "//cue[@name='Start' or @name='Second']",
  // strict if (check-patches.test.ts, #180)
  "not(/r/s)",
  "/r/never",
  // strict if: ambiguous if and guarded add (merged-file.test.ts, check-patches.test.ts, #181)
  "/r/a",
  "/r/a[1]",
  "/r/t",
  "not(/r/t)",
  "/r/nowhere",
  "not(//debug_text[@comment='m'])",
  " not( //nothing ) ",
  "//nothing",
  "count(//debug_text[@comment='m']) = 2",
  "not(//debug_text[@comment='m']) and not(//nothing)",
  "//debug_text[@comment='g']",
  "not(//debug_text[@comment='g'])",
  "//debug_text[@comment='h']",
  "not(//debug_text[@comment='h'])",
  "not(//debug_text[@comment='i'])",
  "//debug_text[@comment='i']",
  "not(//cue)",
  "//cue",
];
