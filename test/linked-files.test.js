import test from "node:test";
import assert from "node:assert/strict";
import { zipSync, strToU8 } from "fflate";
import { linkedFiles, linkedUrls, resolveLink } from "../src/linked-files.js";
import { openProject, projectEntries } from "../src/kicad.js";

const base = "https://viewer.test/app/";
const pcb = `(kicad_pcb (gr_rect (start 0 0)(end 10 5)(layer "Edge.Cuts")))`;
const sheet = (...files) =>
  `(kicad_sch (label "N" (at 1 1 0)) ${files
    .map(
      (f) =>
        `(sheet (at 5 5) (size 9 9) (property "Sheetname" "S" (at 5 5 0)) (property "Sheetfile" "${f}" (at 5 9 0)))`,
    )
    .join(" ")})`;

function host(files) {
  const requests = [];
  const get = async (url) => {
    requests.push(url);
    const body = files[url];
    if (body instanceof Error) throw body;
    if (typeof body === "number") return new Response("", { status: body });
    return body === undefined
      ? new Response("", { status: 404 })
      : new Response(body);
  };
  return { get, requests };
}
async function open(links, get) {
  const files = await linkedFiles(links, base, get);
  return openProject(
    projectEntries(
      await Promise.all(
        files.map(async ({ name, file }) => ({
          name,
          bytes: new Uint8Array(await file.arrayBuffer()),
        })),
      ),
    ),
  );
}

test("reads links from the page address and rewrites GitHub file pages", () => {
  assert.deepEqual(linkedUrls("?url=a.zip&x=1&url=b.zip&url="), [
    "a.zip",
    "b.zip",
  ]);
  assert.deepEqual(linkedUrls(""), []);
  assert.equal(
    resolveLink("https://github.com/a/b/blob/main/hw/x.kicad_pro#L3", base)
      .href,
    "https://raw.githubusercontent.com/a/b/main/hw/x.kicad_pro",
  );
  assert.equal(
    resolveLink("designs/x.zip", base).href,
    "https://viewer.test/app/designs/x.zip",
  );
  assert.throws(() => resolveLink("javascript:alert(1)", base), /https/);
  assert.throws(() => resolveLink("http://", base), /valid URL/);
});

test("a project link loads its board and every nested sheet once", async () => {
  const root = "https://cdn.test/My%20Repo/hw/";
  const { get, requests } = host({
    [root + "main.kicad_pro?t=1"]: "{}",
    [root + "main.kicad_pcb?t=1"]: pcb,
    [root + "main.kicad_sch?t=1"]: sheet(
      "sub/a%201.kicad_sch",
      "gone.kicad_sch",
    ),
    [root + "sub/a%25201.kicad_sch?t=1"]: sheet(
      "b.kicad_sch",
      "../../shared/c.kicad_sch",
      "${KIPRJMOD}/d.kicad_sch",
    ),
    [root + "sub/b.kicad_sch?t=1"]: sheet("../main.kicad_sch"),
    ["https://cdn.test/My%20Repo/shared/c.kicad_sch?t=1"]: sheet(),
    [root + "d.kicad_sch?t=1"]: sheet(),
  });
  const result = await open([root + "main.kicad_pro?t=1"], get);
  assert.equal(result.project, "main");
  assert.deepEqual(result.docs.map((d) => d.path).sort(), [
    "hw/d.kicad_sch",
    "hw/main.kicad_pcb",
    "hw/main.kicad_sch",
    "hw/sub/a%201.kicad_sch",
    "hw/sub/b.kicad_sch",
    "shared/c.kicad_sch",
  ]);
  assert.deepEqual(result.warnings, [
    "Missing sheet gone.kicad_sch in main.kicad_sch",
  ]);
  assert.equal(new Set(requests).size, requests.length);
});

test("sheet paths cannot redirect downloads to another host", async () => {
  const { get, requests } = host({
    "https://cdn.test/x.kicad_sch": sheet(
      "//evil.test/a.kicad_sch",
      "https://evil.test/b.kicad_sch",
    ),
  });
  await linkedFiles(["https://cdn.test/x.kicad_sch"], base, get);
  assert.ok(requests.length > 1);
  for (const url of requests) assert.equal(new URL(url).host, "cdn.test");
});

test("opens ZIPs and recognizes downloads without a file extension", async () => {
  const zip = zipSync({ "p/x.kicad_pcb": strToU8(pcb) });
  const { get } = host({
    "https://viewer.test/app/x.zip": zip,
    "https://cdn.test/get?id=4": zip,
    "https://cdn.test/board": pcb,
    "https://cdn.test/page": "<!doctype html>",
  });
  for (const link of [
    "x.zip",
    "https://cdn.test/get?id=4",
    "https://cdn.test/board",
  ])
    assert.equal((await open([link], get)).docs[0].box.w, 10);
  await assert.rejects(
    open(["https://cdn.test/page"], get),
    /not a KiCad design/,
  );
});

test("reports failed links and does not hide server errors", async () => {
  const { get } = host({
    "https://cdn.test/blocked.zip": new TypeError("Failed to fetch"),
    "https://cdn.test/main.kicad_pro": "{}",
    "https://cdn.test/main.kicad_pcb": 429,
  });
  await assert.rejects(open(["https://cdn.test/blocked.zip"], get), /CORS/);
  await assert.rejects(open(["https://cdn.test/no.zip"], get), /HTTP 404/);
  await assert.rejects(
    open(["https://cdn.test/main.kicad_pro"], get),
    /main.kicad_pcb \(HTTP 429\)/,
  );
});
