import test from "node:test";
import assert from "node:assert/strict";
import { readDesign, loadFiles } from "../src/kicad.js";
import { pick } from "../src/draw.js";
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
