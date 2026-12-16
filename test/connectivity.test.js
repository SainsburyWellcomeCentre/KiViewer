import test from "node:test";
import assert from "node:assert/strict";
import { readDesign, loadFiles } from "../src/kicad.js";
import { pick, sheetAt } from "../src/draw.js";
import { strToU8 } from "fflate";

const crossing = `
 (wire(pts(xy 0 10)(xy 20 10)))
 (wire(pts(xy 10 0)(xy 10 20)))
 (wire(pts(xy 5 10)(xy 5 15)))
 (label "signal"(at 0 10 0))
 (bus(pts(xy 0 10)(xy 0 20)))
 (polyline(pts(xy 5 15)(xy 10 20)))`;
function diagram(elements) {
  return readDesign("(kicad_sch " + elements + ")", "test.kicad_sch");
}
const hit = (d, x, y, hidden = []) => pick(d, [x, y], new Set(hidden), 0.2);
test("T branches connect but bare crossings, buses and drawings stay separate", () => {
  const d = diagram(crossing);
  assert.deepEqual(hit(d, 5, 13), { type: "net", key: "signal" });
  assert.equal(hit(d, 15, 10).key, "signal");
  assert.ok(hit(d, 10, 5)?.key);
  assert.notEqual(hit(d, 10, 5).key, "signal");
  assert.notEqual(hit(d, 0, 15).key, "signal");
  assert.equal(hit(d, 7.5, 17.5), null);
  assert.equal(hit(d, 15, 10, ["Wires"]), null);
});
test("a junction joins intersecting wires and highlights its dot", () => {
  const d = diagram(crossing + " (junction(at 10 10))");
  assert.equal(hit(d, 10, 5).key, "signal");
  assert.equal(d.items.find((i) => i.fill).net, "signal");
});
test("custom power symbols and mid-segment labels name the full connection", () => {
  const d = diagram(`(lib_symbols(symbol "Custom:V"(power global)
 (symbol "V_1_1"(pin power_in line(at 0 0 0)(length 0)(number "1")))))
 (symbol(lib_id "Custom:V")(at 10 5)(property "Reference" "#PWR01")(property "Value" "+V"))
 (wire(pts(xy 5 5)(xy 15 5)))
 (wire(pts(xy 0 20)(xy 10 20)))
 (label "CLOCK"(at 5 20 0))`);
  assert.equal(hit(d, 12, 5).key, "+V");
  assert.equal(hit(d, 9, 20).key, "CLOCK");
});
test("a PCB pin resolves the entire anonymous chain only for the matching symbol", () => {
  const sch = strToU8(`(kicad_sch(lib_symbols(symbol "R"(symbol "R_1_1"
 (pin passive line(at 1 0 0)(length 1)(number "1")))))
 (symbol(lib_id "R")(at 20 10 90)(mirror x)(uuid "new")(property "Reference" "R1"))
 (wire(pts(xy 20 11)(xy 30 11)))(wire(pts(xy 30 11)(xy 30 14))))`);
  function load(uuid) {
    const pcb = strToU8(
      '(kicad_pcb (footprint "R"(at 2 2)(path "/' +
        uuid +
        '")(property "Reference" "R1")(pad "1" smd rect (size 1 1)(net 1 "D+"))))',
    );
    return loadFiles([
      { name: "x.kicad_pcb", bytes: pcb },
      { name: "x.kicad_sch", bytes: sch },
    ])[1];
  }
  assert.equal(hit(load("new"), 30, 13).key, "D+");
  const stale = load("old");
  assert.notEqual(hit(stale, 30, 13).key, "D+");
  assert.deepEqual(hit(stale, 30, 13), hit(stale, 23, 11));
});

test("bus entries in either direction select individual nets without shorting them", () => {
  const d = diagram(`(bus(pts(xy 10 0)(xy 10 20)))
 (label "{DATA}"(at 10 0 0))
 (wire(pts(xy 0 2)(xy 8 2)))(label "A"(at 0 2 0))
 (wire(pts(xy 0 10)(xy 8 10)))(label "B"(at 0 10 0))
 (bus_entry(at 8 2)(size 2 2))
 (bus_entry(at 10 12)(size -2 -2))`);
  assert.equal(hit(d, 9, 3).key, "A");
  assert.equal(hit(d, 9, 11).key, "B");
  assert.equal(hit(d, 10, 7).key, "{DATA}");
  assert.equal(hit(d, 9, 11, ["Wires"]), null);
});
test("no-connect flags have a position and no electrical connection", () => {
  const d = diagram("(wire(pts(xy 0 0)(xy 6 0)))(no_connect(at 7 11))");
  const nc = d.items.find((i) => i.noConnect);
  assert.deepEqual([nc.x, nc.y], [7, 11]);
  assert.equal(nc.net, undefined);
  assert.equal(hit(d, 7, 11), null);
});
test("sheet blocks resolve nested relative paths and respect visibility", () => {
  const folder = loadFiles([
    {
      name: "board.kicad_sch",
      bytes: strToU8(
        '(kicad_sch(sheet(at 1 2)(size 5 8)(property "Sheetfile" "io/page.kicad_sch")))',
      ),
    },
    {
      name: "io/page.kicad_sch",
      bytes: strToU8(
        '(kicad_sch(sheet(at 3 4)(size 5 8)(property "Sheet file" "../other/page.kicad_sch")))',
      ),
    },
    {
      name: "other/page.kicad_sch",
      bytes: strToU8("(kicad_sch(wire(pts(xy 0 1)(xy 5 6))))"),
    },
  ]);
  const [top, child] = folder;
  assert.deepEqual(hit(top, 3, 4), { type: "sheet", block: top.blocks[0] });
  assert.equal(hit(top, 3, 4, ["Sheets"]), null);
  assert.equal(hit(top, 0, 0), null);
  assert.equal(sheetAt(top, [3, 4], new Set()).target, "io/page.kicad_sch");
  assert.equal(
    sheetAt(child, [5, 8], new Set()).target,
    "other/page.kicad_sch",
  );
  assert.equal(sheetAt(top, [0, 0], new Set()), undefined);
  assert.equal(sheetAt(top, [3, 4], new Set(["Sheets"])), undefined);
});
