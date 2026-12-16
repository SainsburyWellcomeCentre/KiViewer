import test from "node:test";
import assert from "node:assert/strict";
import {
  loadFiles,
  readDesign,
  openProject,
  projectEntries,
} from "../src/kicad.js";
import { zipSync, strToU8 } from "fflate";
import { contours } from "../src/model.js";

const pcb = `(kicad_pcb (version 20241229) (general (thickness 1.2))
(layers (0 "F.Cu" signal)(31 "B.Cu" signal))
(net 1 "3V3")
(gr_rect (start 5 5)(end 45 35)(layer "Edge.Cuts"))
(footprint "Resistor_SMD:R_0603" (layer "F.Cu") (at 12 14 90)
(property "Reference" "R1" (at 0 -1 0)(layer "F.SilkS"))
(property "Value" "10k" (at 0 1 0)(layer "F.Fab"))
(pad "1" smd rect (at 1 0 90)(size 1 .6)(layers "F.Cu")(net 1 "3V3")))
(segment(start 12 13)(end 14 13)(width 0.25)(layer "F.Cu")(net 1))
(via (at 14 13)(size 0.75)(drill 0.3)(net 1))
(zone (net 1) (layer "B.Cu") (filled_polygon(layer "B.Cu")(pts(xy 11 10)(xy 15 16)(xy 11 16)))))`;
const sch = `(kicad_sch (lib_symbols (symbol "Device:R"
(symbol "R_1_1"(rectangle (start -1 -2)(end 1 2))
(pin passive line(at 0 -3 90)(length 1)(number "1")))))
(symbol (lib_id "Device:R")(at 20 20)(unit 1)
(property "Reference" "R1"(at 23 19 0))(property "Value" "10k"(at 23 21 0)))
(wire (pts(xy 20 23)(xy 20 25)))
(label "3V3"(at 20 25 0))
(sheet(at 50 50)(size 20 20)(property "Sheetname" "LED"(at 50 48 0))))`;
test("rotates footprints, preserves net IDs, copper fills and board size", () => {
  const d = readDesign(pcb, "test.kicad_pcb");
  assert.deepEqual(d.box, { x: 25, y: 20, w: 40, h: 30 });
  assert.equal(d.thickness, 1.2);
  assert.equal(d.parts[0].pads[0].y, 13);
  assert.equal(d.parts[0].value, "10k");
  assert.equal(d.items.find((i) => i.layer === "Vias").net, "3V3");
  assert.equal(d.items.find((i) => i.zone).fill, true);
  assert.equal(contours(d.items).length, 1);
});
test("loads a ZIP and links symbol pins to named wires", () => {
  const bytes = zipSync({
    "folder/test.kicad_pcb": strToU8(pcb),
    "folder/test.kicad_sch": strToU8(sch),
    "extra.txt": strToU8("skip"),
  });
  const [board, diagram] = loadFiles([{ name: "design.ZIP", bytes }]);
  assert.equal(board.parts[0].ref, diagram.parts[0].ref);
  assert.equal(diagram.parts[0].pads[0].net, "3V3");
  assert.ok(diagram.layers.includes("Sheets"));
});
test("rejects incomplete designs, unrecognized input and empty archives", () => {
  assert.throws(() => readDesign("(kicad_pcb", "bad"));
  assert.throws(() => readDesign("(invalid)", "bad"));
  assert.throws(() => loadFiles([{ name: "empty.zip", bytes: zipSync({}) }]));
});

import { droppedFiles, selectedFiles } from "../src/project-files.js";
const file = (name, source) => ({ name, bytes: strToU8(source) });

function child(path) {
  return sch.replace(
    "(sheet(at",
    '(sheet(property "Sheetfile" "' + path + '")(at',
  );
}

test("opens root before nested sheets, resolves project variables and ignores backups", () => {
  const result = openProject(
    projectEntries([
      file("work/a/amp.kicad_sch", child("../b/amp.kicad_sch")),
      file("work/b/amp.kicad_sch", sch),
      file("work/main.kicad_sch", child("a/amp.kicad_sch")),
      file("work/main.kicad_pcb", pcb.replace("10k", "${LOAD}")),
      file(
        "work/main.kicad_pro",
        JSON.stringify({ text_variables: { LOAD: "2k" } }),
      ),
      file("work/main-backups/old.kicad_pro", "{}"),
      file("work/~$main.kicad_pcb", "bad"),
    ]),
  );
  assert.deepEqual(result.warnings, []);
  assert.equal(result.docs[0].parts[0].value, "2k");
  assert.deepEqual(
    result.docs.map((d) => [d.displayPath, d.depth]),
    [
      ["main.kicad_pcb", 0],
      ["main.kicad_sch", 0],
      ["a/amp.kicad_sch", 1],
      ["b/amp.kicad_sch", 2],
    ],
  );
  assert.equal(result.docs[0].pair, "work/main.kicad_sch");
  assert.equal(result.docs[3].pair, "work/main.kicad_pcb");
});

test("selects only one project from a ZIP and reports missing sheets", () => {
  const archive = zipSync(
    Object.fromEntries(
      ["x", "y"].flatMap((id) => [
        [id + "/main.kicad_pro", strToU8("{}")],
        [id + "/main.kicad_pcb", strToU8(pcb)],
        [id + "/main.kicad_sch", strToU8(child("lost.kicad_sch"))],
      ]),
    ),
  );
  const source = projectEntries([{ name: "all.zip", bytes: archive }]);
  assert.equal(source.projects.length, 2);
  const result = openProject(source, "y/main.kicad_pro");
  assert.deepEqual(
    result.docs.map((d) => d.path),
    ["y/main.kicad_pcb", "y/main.kicad_sch"],
  );
  assert.match(result.warnings[0], /lost.kicad_sch/);
  assert.throws(
    () => projectEntries([file("x.kicad_pro", "{}")]),
    /containing folder/,
  );
});

test("folder selection keeps designs and 3D models and drops drain every directory batch", async () => {
  const sel = selectedFiles([
    { name: "3d.step", webkitRelativePath: "folder/3d.step" },
    { name: "photo.png", webkitRelativePath: "folder/photo.png" },
    { name: "backup.zip", webkitRelativePath: "folder/backup.zip" },
    { name: "test.kicad_sch", webkitRelativePath: "folder/test.kicad_sch" },
  ]);
  assert.deepEqual(
    sel.map((f) => f.name),
    ["folder/3d.step", "folder/test.kicad_sch"],
  );
  const child = (name) => ({
    name,
    isFile: true,
    file: (resolve) => resolve({ name }),
  });
  const batches = [[child("main.kicad_pro")], [child("main.kicad_sch")], []];
  const directory = {
    name: "main",
    isDirectory: true,
    createReader: () => ({
      readEntries: (resolve) => resolve(batches.shift()),
    }),
  };
  const dropped = await droppedFiles({
    items: [{ webkitGetAsEntry: () => directory }],
  });
  assert.deepEqual(
    dropped.map((f) => f.name),
    ["main/main.kicad_pro", "main/main.kicad_sch"],
  );
});
