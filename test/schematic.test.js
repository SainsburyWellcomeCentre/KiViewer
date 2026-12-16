import test from "node:test";
import assert from "node:assert/strict";
import { strToU8 } from "fflate";
import { openProject, projectEntries, readDesign } from "../src/kicad.js";
import { layoutText, textWidth } from "../src/stroke-font.js";
import { rotate } from "../src/model.js";

// Expected coordinates were measured from KiCad 10 SVG plots.
const near = (actual, expected) =>
  actual.forEach((v, i) =>
    assert.ok(
      Math.abs(v - expected[i]) < 0.002,
      actual.map((n) => n.toFixed(4)) + " is not " + expected,
    ),
  );
function inkBox(item) {
  const points = layoutText(item)
    .strokes.flat()
    .map((p) => rotate(p, item.angle || 0))
    .map(([x, y]) => [x + item.x, y + item.y]);
  const xs = points.map((p) => p[0]),
    ys = points.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}
const font = "(effects (font (size 1.27 1.27)))";
const symbol = (extra = "", lib = "") => `(kicad_sch (lib_symbols
(symbol "t:IC" (pin_names (offset 0.508))
(symbol "IC_0_1" (rectangle (start -8.89 13.97) (end 8.89 -13.97)
(stroke (width 0.254)) (fill (type background))) (text private "note" (at 0 0 0) ${font}))
(symbol "IC_1_1" (pin input inverted (at -12.7 7.62 0) (length 3.81)
(name "I~{N}1" ${font}) (number "2" ${font})) ${lib})))
(symbol (lib_id "t:IC") (at 30 40 0) (unit 1) ${extra}
(property "Reference" "U1" (at 33 20 0) (effects (font (size 1.27 1.27)) (justify right)))
(property "Value" "AMP" (at 33 60 0) ${font})
(property "Datasheet" "https://example.com/amp.pdf" (at 0 0 0) (hide yes) ${font})
(property "MPN" "\${PART}" (at 0 0 0) (hide yes) ${font})
(property "Footprint" "" (at 0 0 0) (hide yes) ${font})))`;
const texts = (doc) =>
  Object.fromEntries(
    doc.items.filter((i) => i.str !== undefined).map((i) => [i.str, i]),
  );

test("sets symbol text and pin decorations where KiCad does", () => {
  const doc = readDesign(symbol(), "a.kicad_sch"),
    t = texts(doc);
  near(inkBox(t["I~{N}1"]), [22.0205, 31.337, 24.6211, 32.9595]);
  near(inkBox(t["2"]), [18.7817, 30.5909, 19.5679, 31.8609]);
  assert.equal(t.note, undefined);
  const body = doc.items.find((i) => i.body);
  assert.ok(body.fill && body.solid);
  // The pin line stops at the inversion circle.
  const pin = doc.items.find((i) => i.num === "2");
  near(pin.points.flat(), [17.3, 32.38, 19.84, 32.38]);
});

test("draws labels in four directions and follows project settings", () => {
  const label = (a, shape = "input") =>
    `(global_label "Net_inp" (shape ${shape}) (at 20 190 ${a}) ${font})`;
  const read = (s, rules) => readDesign(`(kicad_sch ${s})`, "a", rules).items;
  const [text, box] = read(label(0));
  near(inkBox(text), [21.8313, 189.4003, 28.3023, 191.0937]);
  near(box.points[1], [29.461, 191.27]);
  const [up] = read(
    `(hierarchical_label "Net_out" (shape output) (at 74 225 90) ${font})`,
  );
  near(inkBox(up), [73.3095, 216.4241, 74.7005, 223.1369]);
  const [left] = read(`(label "loc~{al}180" (at 60 255 180) ${font})`);
  near(inkBox(left), [51.8566, 252.8647, 59.6579, 254.4872]);

  const entry = (name, source) => ({ name, bytes: strToU8(source) });
  const { docs } = openProject(
    projectEntries([
      entry("p.kicad_sch", `(kicad_sch (label "A" (at 0 0 0) ${font}))`),
      entry("p.kicad_pro", '{"schematic":{"drawing":{"text_offset_ratio":0}}}'),
    ]),
  );
  assert.ok(docs[0].items[0].drop > -0.16);
});

test("keeps symbol properties for the inspector", () => {
  const entry = (name, source) => ({ name, bytes: strToU8(source) });
  const { docs } = openProject(
    projectEntries([
      entry("p.kicad_sch", symbol("(dnp yes) (in_bom no)")),
      entry("p.kicad_pro", '{"text_variables":{"PART":"LM358"}}'),
    ]),
  );
  assert.deepEqual(docs[0].parts[0].properties, [
    ["Reference", "U1"],
    ["Value", "AMP"],
    ["Datasheet", "https://example.com/amp.pdf"],
    ["MPN", "LM358"],
    ["Library symbol", "t:IC"],
    ["Bill of materials", "Excluded"],
    ["Assembly", "Do not populate"],
  ]);
});

test("numbers units and leaves hidden pins undrawn but connected", () => {
  const doc = readDesign(
    symbol(
      "",
      `(pin power_in line (at 0 17.78 270) (length 3.81) (hide yes) (name "VCC" ${font}) (number "20" ${font}))`,
    ).replace('(symbol "IC_1_1"', '(symbol "IC_2_1") (symbol "IC_1_1"'),
    "a",
  );
  assert.ok(texts(doc).U1A);
  assert.equal(doc.parts[0].ref, "U1");
  assert.equal(doc.parts[0].pads.length, 2);
  assert.equal(texts(doc).VCC, undefined);
});

test("wraps text boxes and reports text outside the stroke font", () => {
  const { items } = readDesign(
    `(kicad_sch (text_box "Really slow VME control signals (some direction pins" (at 68.58 237.49 0)
    (size 40.64 20.32) (margins 0.9525 0.9525 0.9525 0.9525) (stroke (width 0))
    (effects (font (size 1.27 1.27)) (justify left top))))`,
    "a",
  );
  assert.equal(
    items.at(-1).str,
    "Really slow VME control signals (some\ndirection pins",
  );
  const style = { size: 1, pen: 0.1 };
  assert.equal(layoutText({ ...style, str: "漢" }), null);
  assert.ok(textWidth({ ...style, str: "漢" }) > 0);
  assert.equal(
    textWidth({ ...style, str: "a{slash}b" }),
    textWidth({ ...style, str: "a/b" }),
  );
});

test("turns upside-down footprint text upright unless it is unlocked", () => {
  const ref = (a, extra = "") =>
    readDesign(
      `(kicad_pcb (footprint "x" (layer "F.Cu") (at 10 10 180)
      (property "Reference" "R1" (at 0 -2 ${a}) ${extra} (layer "F.SilkS")
      (effects (font (size 1 1) (thickness 0.15))))))`,
      "a.kicad_pcb",
    ).items.find((i) => i.str === "R1").angle;
  assert.equal(Math.abs(ref(180)), 0);
  assert.equal(ref(90), -90);
  assert.equal(ref(270), -90);
  assert.equal(ref(180, "(unlocked yes)"), -180);
});

test("draws the page border and numbers the sheets", () => {
  const entry = (name, source) => ({ name, bytes: strToU8(source) });
  const child = (name, file, page) => `(sheet (at 50 50) (size 20 20)
    (uuid "u${page}") (property "Sheetname" "${name}" (at 50 49 0) ${font})
    (property "Sheetfile" "${file}" (at 50 71 0) ${font})
    (instances (project "p" (path "/r" (page "${page}")))))`;
  const { docs, warnings } = openProject(
    projectEntries([
      entry("p.kicad_pro", "{}"),
      entry(
        "p.kicad_sch",
        `(kicad_sch (paper "A4") (title_block (title "Amp") (rev "B"))
        ${child("Power", "power.kicad_sch", 2)} ${child("IO", "io.kicad_sch", 3)})`,
      ),
      entry("power.kicad_sch", '(kicad_sch (paper "A3" portrait))'),
      entry("io.kicad_sch", '(kicad_sch (paper "User" 100 80))'),
    ]),
  );
  assert.deepEqual(warnings, []);
  const strings = (name) =>
    docs
      .find((d) => d.name === name)
      .items.filter((i) => i.layer === "Drawing sheet" && i.str)
      .map((i) => i.str);
  const root = strings("p.kicad_sch");
  for (const s of ["Title: Amp", "Rev: B", "Sheet: /", "Id: 1/3", "Size: A4"])
    assert.ok(root.includes(s), s);
  assert.ok(strings("power.kicad_sch").includes("Sheet: /Power/"));
  assert.ok(strings("io.kicad_sch").includes("Id: 3/3"));
  // Measured from KiCad: whole mils, with the border 10 mm inside the page.
  near([docs[0].box.w, docs[0].box.h], [297.0022, 210.0072]);
  const power = docs.find((d) => d.name === "power.kicad_sch");
  near([power.box.w, power.box.h], [297.0022, 419.989]);
  const border = docs[0].items.find(
    (i) => i.layer === "Drawing sheet" && i.points?.[0][0] === 10,
  );
  near(border.points[2], [287.0022, 200.0072]);
});

test("uses the project's own drawing sheet", () => {
  const entry = (name, source) => ({ name, bytes: strToU8(source) });
  const open = (files) =>
    openProject(
      projectEntries([
        entry(
          "p.kicad_pro",
          '{"schematic":{"page_layout_descr_file":"own.kicad_wks"},"text_variables":{"LAB":"Fab"}}',
        ),
        entry("p.kicad_sch", '(kicad_sch (title_block (title "Amp")))'),
        ...files,
      ]),
    );
  const own = entry(
    "own.kicad_wks",
    '(page_layout (setup (left_margin 5)) (tbtext "%T by ${LAB}" (pos 3 4 ltcorner)) (line (start 0 0 ltcorner) (end 9 0 ltcorner) (option notonpage1)))',
  );
  const { docs, warnings } = open([own]);
  assert.deepEqual(warnings, []);
  assert.equal(docs[0].items.length, 1);
  assert.equal(docs[0].items[0].str, "Amp by Fab");
  near([docs[0].items[0].x, docs[0].items[0].y], [8, 14]);
  assert.match(open([]).warnings[0], /own\.kicad_wks/);
});

test("reads slots and the direction of footprint bodies", () => {
  const board = readDesign(
    `(kicad_pcb (footprint "x" (layer "F.Cu") (at 10 10 45)
    (pad "1" thru_hole oval (at 0 0 45) (size 1 2) (drill oval 0.6 1.6) (layers "*.Cu"))
    (fp_rect (start -3 -1) (end 3 1) (layer "F.Fab"))))`,
    "a.kicad_pcb",
  );
  const pad = board.items.find((i) => i.num === "1");
  assert.deepEqual([pad.hole, pad.slot], [0.6, 1.6]);
  const { w, h, fab } = board.parts[0].body;
  near([w, h], [6, 2]);
  assert.equal(board.parts[0].pose.angle, -45);
  assert.ok(fab);
});
