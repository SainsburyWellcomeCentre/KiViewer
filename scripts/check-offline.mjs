import { chromium } from "playwright-core";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { strToU8, zipSync } from "fflate";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({ offline: true });
  page.setDefaultTimeout(8000);
  const failures = [];
  page.on("pageerror", (e) => failures.push(e.message));
  page.on("requestfailed", (r) => failures.push(r.url().slice(0, 100)));
  page.on("console", (m) => {
    if (m.type() === "error") console.error(m.text().slice(0, 220));
  });
  await page.goto(pathToFileURL("dist/index.html").href);
  const demo = page.getByRole("button", { name: /Try demo project/ });
  await demo.waitFor();
  assert.equal(await page.locator("canvas").count(), 0);
  await demo.click();
  await page.locator('canvas[aria-label="PCB canvas"]').waitFor();
  assert.ok(await page.locator("img").evaluate((el) => el.naturalWidth > 0));
  console.log("dist/index.html opened offline");
  await page.getByRole("button", { name: "3D View" }).click();
  await page.locator('canvas[aria-label="3D board"]').waitFor();
  await page.waitForTimeout(450);
  await page
    .getByRole("button", { name: "Schematic", exact: true })
    .first()
    .click();
  await page.locator('canvas[aria-label="Schematic canvas"]').waitFor();
  await page.getByRole("button", { name: "BOM", exact: true }).first().click();
  await page.locator("tbody tr").first().waitFor();
  await page.getByRole("button", { name: "Open project", exact: true }).click();
  const zip = zipSync({
    "Offline.kicad_pro": strToU8("{}"),
    "Other.kicad_pro": strToU8("{}"),
    "Other.kicad_pcb": strToU8("(kicad_pcb)"),
    "Offline.kicad_pcb": strToU8(
      '(kicad_pcb (gr_rect (start 0 0)(end 10 5)(layer "Edge.Cuts")))',
    ),
  });
  await page.locator('input[aria-label="Project ZIP"]').setInputFiles({
    name: "Offline.zip",
    mimeType: "application/zip",
    buffer: Buffer.from(zip),
  });
  await page.getByText("Offline.kicad_pro", { exact: true }).click();
  await page
    .locator(".project")
    .getByText("Offline", { exact: true })
    .waitFor();
  assert.match(await page.locator("footer").innerText(), /10 .* 5 mm/);
  console.log("Offline ZIP import passed");
  await page.locator('input[aria-label="KiCad files"]').setInputFiles({
    name: "Single.kicad_pro",
    mimeType: "application/json",
    buffer: Buffer.from("{}"),
  });
  await page
    .getByRole("alert")
    .filter({ hasText: /Choose the containing folder/ })
    .waitFor();
  await page.getByText("Choose project folder").waitFor();
  assert.deepEqual(failures, []);
} finally {
  await browser.close();
}
