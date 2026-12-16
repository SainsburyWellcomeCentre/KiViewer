import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { openProject, projectEntries } from "../src/kicad.js";
import { pick, defaultSet } from "../src/draw.js";

const local = ".sites-runtime/test-project.txt";
const project =
  process.argv[2] ||
  process.env.KICAD_TEST_PROJECT ||
  (existsSync(local) && readFileSync(local, "utf8").trim());
assert.ok(project, "Pass the path to your KiCad project folder");
const entries = readdirSync(project, { recursive: true })
  .filter((p) => /\.kicad_(pro|pcb|sch)$/i.test(p))
  .map((name) => ({ name, bytes: readFileSync(join(project, name)) }));
const { docs } = openProject(projectEntries(entries));
const board = docs.find((d) => !d.schematic);
const sheets = docs.filter((d) => d.schematic);
assert.ok(sheets.length);
let sheetVisits = 0,
  flags = 0,
  busEntries = 0,
  segments = 0,
  mapped = 0,
  clicks = 0,
  probes = 0;
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({
    offline: true,
    viewport: { width: 1480, height: 970 },
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.setDefaultTimeout(5500);
  await page.goto(pathToFileURL("dist/index.html").href);
  await page.locator("input[webkitdirectory]").setInputFiles(resolve(project));
  await page.locator(".project").waitFor({ timeout: 20000 });
  for (const sheet of sheets) {
    const wires = sheet.items.filter((i) => i.layer === "Wires" && !i.fill);
    const marks = sheet.items.filter((i) => i.noConnect);
    const source = entries.find(
      (e) => e.name.replaceAll("\\", "/") === sheet.path,
    );
    const raw = source.bytes.toString();
    assert.equal(marks.length, (raw.match(/\(no_connect\s/g) || []).length);
    assert.equal(
      wires.filter((i) => i.busEntry).length,
      (raw.match(/\(bus_entry\s/g) || []).length,
    );
    flags += marks.length;
    const hidden = defaultSet(sheet);
    const samples = [];
    for (const wire of wires) {
      assert.ok(wire.net, sheet.name + " has an unassigned wire");
      const [a, b] = wire.points;
      const q = [0.5, 0.25, 0.75]
        .map((t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
        .find((q) => {
          const hit = pick(sheet, q, hidden, 0.7);
          return hit?.type === "net" && hit.key === wire.net;
        });
      assert.ok(
        q,
        "Unselectable wire on " + sheet.name + " " + JSON.stringify(a),
      );
      segments++;
      const linked = board?.nets.includes(wire.net);
      if (linked) mapped++;
      samples.push({ q, wire, linked });
    }
    await page
      .locator(".sheets")
      .getByTitle(sheet.displayPath, { exact: true })
      .click();
    const canvas = page.locator('canvas[aria-label="Schematic canvas"]');
    await canvas.waitFor();
    const { x, y, width, height } = await canvas.boundingBox();
    const b = sheet.box;
    const scale = Math.min((width * 0.83) / b.w, (height - 176) / b.h);
    const screen = ([u, v]) => [
      x + width / 2 + (u - b.x) * scale,
      y + height / 2 - 2 + (v - b.y) * scale,
    ];
    for (const block of sheet.blocks) {
      const target = sheets.find((d) => d.path === block.target);
      if (!target) continue;
      const center = screen([block.x + block.w / 2, block.y + block.h / 2]);
      const highlighted = () =>
        canvas.evaluate(
          (c, [x, y]) => {
            const r = c.getBoundingClientRect();
            const data = c
              .getContext("2d")
              .getImageData(
                Math.round(x - r.left) - 2,
                Math.round(y - r.top) - 2,
                5,
                5,
              ).data;
            for (let i = 0; i < data.length; i += 4)
              if (
                Math.abs(data[i] - 102) < 4 &&
                Math.abs(data[i + 1] - 228) < 4 &&
                Math.abs(data[i + 2] - 188) < 4
              )
                return true;
            return false;
          },
          screen([block.x + block.w / 2, block.y]),
        );
      await page.mouse.click(...center);
      assert.ok(
        await highlighted(),
        "Missing sheet highlight for " + block.file,
      );
      assert.equal(await page.locator(".inspector").count(), 0);
      await page.keyboard.press("Escape");
      assert.ok(
        !(await highlighted()),
        "Escape should clear the sheet highlight",
      );
      await page.mouse.dblclick(...center);
      const parent = page.getByRole("button", {
        name: "Parent sheet",
        exact: true,
      });
      await parent.waitFor();
      assert.equal(
        await page.locator(".project").innerText(),
        target.name.replace(/\.kicad_sch$/i, ""),
      );
      await parent.click();
      assert.equal(
        await page.locator(".project").innerText(),
        sheet.name.replace(/\.kicad_sch$/i, ""),
      );
      assert.ok(
        await highlighted(),
        "Missing highlight on return to " + sheet.name,
      );
      await page.mouse.click(x + 24, y + height / 2);
      assert.ok(
        !(await highlighted()),
        "Blank space should clear the sheet highlight",
      );
      sheetVisits++;
    }
    if (marks.length) {
      const painted = await canvas.evaluate(
        (c, positions) => {
          const ctx = c.getContext("2d");
          const rect = c.getBoundingClientRect();
          return positions.every(([x, y]) => {
            const data = ctx.getImageData(
              Math.round(x - rect.left) - 1,
              Math.round(y - rect.top) - 1,
              3,
              3,
            ).data;
            for (let j = 0; j < data.length; j += 4)
              if (data[j + 2] > 210 && data[j + 1] > 135 && data[j] < 165)
                return true;
            return false;
          });
        },
        marks.map((m) => screen([m.x, m.y])),
      );
      assert.ok(painted, "No-connect marker missing on " + sheet.name);
    }
    // Test one example per net with actual pointer events, including unnamed wires.
    const checked = new Set();
    for (const { q, wire, linked } of samples) {
      if (checked.has(wire.net) && !wire.busEntry) continue;
      if (wire.busEntry) busEntries++;
      const px = x + width / 2 + (q[0] - b.x) * scale,
        py = y + height / 2 - 2 + (q[1] - b.y) * scale;
      await page.mouse.move(px, py);
      assert.equal(await canvas.evaluate((c) => c.style.cursor), "pointer");
      await page.mouse.click(px, py);
      const selected = page.locator(".inspectTop b");
      assert.equal(
        await selected.innerText(),
        wire.net,
        sheet.name + " at " + q,
      );
      checked.add(wire.net);
      clicks++;
      if (board && !linked)
        await page.getByText("No matching PCB net").waitFor();
      if (linked && checked.size <= 2) {
        await page
          .locator(".cross")
          .getByRole("button", { name: "PCB", exact: true })
          .click();
        await page.locator('canvas[aria-label="PCB canvas"]').waitFor();
        assert.equal(await selected.innerText(), wire.net);
        await page
          .locator("nav")
          .getByText("Schematic", { exact: true })
          .click();
        await canvas.waitFor();
        assert.equal(await selected.innerText(), wire.net);
        probes++;
      }
      await page.keyboard.press("Escape");
    }
    console.log(
      sheet.name,
      wires.length,
      "segments,",
      checked.size,
      "net clicks",
    );
  }
  // Clicking a symbol shows the fields stored in the design.
  const owner = sheets.find((d) => d.parts.length);
  if (owner) {
    const part = owner.parts[0];
    await page
      .locator(".sheets")
      .getByTitle(owner.displayPath, { exact: true })
      .click();
    await page.locator(".finder input").fill(part.ref);
    await page.keyboard.press("Enter");
    const shown = page.locator(".properties");
    await shown.waitFor();
    assert.ok((await shown.locator("dt").count()) > 0);
  }
  assert.ok(clicks > 0);
  assert.deepEqual(errors, []);
  console.log({
    segments,
    mapped,
    clicks,
    probes,
    sheetVisits,
    flags,
    busEntries,
  });
} finally {
  await browser.close();
}
