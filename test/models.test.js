import test from "node:test";
import assert from "node:assert/strict";
import { strToU8, zipSync } from "fflate";
import {
  modelLibrary,
  projectModel,
  standardModel,
  standardUrl,
} from "../src/model-files.js";
import {
  archivedModels,
  openProject,
  projectEntries,
  readDesign,
} from "../src/kicad.js";

const board = (content) =>
  `(kicad_pcb ${content} (gr_rect (start 0 0) (end 20 20) (layer "Edge.Cuts")))`;
const part = (model, extra = "") =>
  `(footprint "a:b" (layer "F.Cu") (at 5 5 90) ${extra} (model "${model}" ))`;

test("finds model files in the folders people choose", () => {
  const library = modelLibrary();
  library.add(
    [
      "lib/My.3dshapes/R_0402.wrl",
      "lib/My.3dshapes/R_0402.step",
      "lib/Other.3dshapes/R_0402.step",
      "lib/My.3dshapes/Conn_1.5mm.stpz",
      "board/parts/usb.STEP",
    ].map((name) => ({ name })),
  );
  const find = (path, folder) => library.find(path, folder)?.name;
  assert.equal(
    find("${LIB}/My.3dshapes/R_0402.wrl"),
    "lib/My.3dshapes/R_0402.step",
  );
  assert.equal(
    find("C:\\kicad\\Other.3dshapes\\R_0402.wrl"),
    "lib/Other.3dshapes/R_0402.step",
  );
  assert.equal(
    find("${LIB}/My.3dshapes/Conn_1.5mm.step"),
    "lib/My.3dshapes/Conn_1.5mm.stpz",
  );
  assert.equal(
    find("${KIPRJMOD}/parts/usb.step", "board/"),
    "board/parts/usb.STEP",
  );
  assert.equal(find("${LIB}/My.3dshapes/C_0402.step"), undefined);
});

test("only requests library and project paths online", () => {
  assert.equal(
    standardModel("${KICAD6_3DMODEL_DIR}/LED_SMD.3dshapes/LED_0603.wrl"),
    "LED_SMD.3dshapes/LED_0603.step",
  );
  assert.equal(
    standardModel("${KISYS3DMOD}/LED_SMD.3dshapes/LED_0603.step"),
    "LED_SMD.3dshapes/LED_0603.step",
  );
  for (const path of [
    "${MY_LIB}/LED_SMD.3dshapes/LED_0603.step",
    "C:/Users/someone/LED_0603.step",
    "${KICAD9_3DMODEL_DIR}/notes.txt",
  ])
    assert.equal(standardModel(path), "");
  assert.match(
    standardUrl("A.3dshapes/B+C.step"),
    /^https:\/\/gitlab\.com\/.*\/A\.3dshapes%2FB%2BC\.step\/raw/,
  );
  assert.equal(projectModel("${KIPRJMOD}/3d/a.step"), "3d/a.step");
  assert.equal(projectModel("3d\\a.step"), "3d/a.step");
  for (const path of ["${LIB}/a.step", "/home/me/a.step", "C:\\a.step"])
    assert.equal(projectModel(path), "");
});

test("reads model placement, embedded files and solder mask openings", () => {
  const doc = readDesign(
    board(`(setup (tenting (front no) (back yes)))
      (via (at 1 1) (size 0.6) (drill 0.3))
      (via (at 2 2) (size 0.6) (drill 0.3) (tenting (front yes) (back no)))
      (footprint "a:b" (layer "B.Cu") (at 5 5 90)
        (pad "1" smd rect (at 0 0) (size 1 1) (layers "B.Cu" "B.Mask"))
        (pad "2" smd rect (at 2 0) (size 1 1) (layers "F.Cu"))
        (model "a.step" (offset (xyz 1 2 3)) (scale (xyz 1 1 2)) (rotate (xyz 0 0 90)))
        (model "old.wrl" (at (xyz 0.1 0 0)) (scale (xyz 1 1 1)) (rotate (xyz 0 0 0)))
        (model "no.step" (hide yes))
        (embedded_files (file (name "x.step") (type model) (data |KLUv
          /aBn|))))`),
    "a.kicad_pcb",
  );
  const [p] = doc.parts;
  assert.deepEqual(p.models, [
    { path: "a.step", offset: [1, 2, 3], scale: [1, 1, 2], rotate: [0, 0, 90] },
    {
      path: "old.wrl",
      offset: [2.54, 0, 0],
      scale: [1, 1, 1],
      rotate: [0, 0, 0],
    },
  ]);
  assert.deepEqual(p.pose, { at: [5, 5], angle: -90 });
  assert.equal(doc.embedded.get("x.step"), "KLUv/aBn");
  assert.deepEqual(
    doc.items.filter((i) => i.open).map((i) => i.open.join("")),
    ["F", "B", "B", ""],
  );
});

test("unpacks only the models a ZIP's boards use", () => {
  const bytes = zipSync({
    "p/p.kicad_pcb": strToU8(board(part("${KIPRJMOD}/3d/a.step"))),
    "p/3d/a.step": strToU8("wanted"),
    "p/3d/b.step": strToU8("unused"),
  });
  const source = projectEntries([{ name: "p.zip", bytes }]);
  const { docs } = openProject(source);
  assert.deepEqual(
    archivedModels(source, docs).map((m) => m.name),
    ["p/3d/a.step"],
  );
});
