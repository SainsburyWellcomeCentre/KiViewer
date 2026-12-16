# Traceview

A read-only, browser-local KiCad viewer built with React, Canvas 2D and Three.js.

**[Live Viewer](https://sainsburywellcomecentre.github.io/KiViewer/)**

## Open the viewer

Double-click **index.html** in the top-level folder. It contains the complete viewer and works offline in a modern browser. You can copy just that file to another computer. Choose **Open project** to load a KiCad folder, ZIP, board or schematic. The 3D view needs WebGL 2.

If you are browsing this repository on GitHub, open [index.html](./index.html), download the raw file and open the saved copy in your browser.

## Develop and rebuild

Use Node 22 LTS and npm.

```sh
npm ci
npm run dev
npm test
npm run build
```

Edit the source in `src/`. The `src/index.html` template runs through Vite with `npm run dev`. Run `npm run build` to refresh the standalone copies at `index.html` and `dist/index.html`. With Chrome installed, `npm run test:offline` rebuilds and tests both files with networking disabled.

To exercise a local KiCad project in Chrome, run `npm run test:project -- "path/to/project-folder"` after building. The test checks wire selection on each sheet and follows matching nets to the PCB and back. Set `KICAD_TEST_PROJECT` or save the folder path in the ignored `.sites-runtime/test-project.txt` to use it by default.

## Embed Traceview on your website

Traceview runs inside an iframe. Each visitor starts with the Orbit-F4 demo and can use **Open project** or drag a KiCad project into the frame. Files stay in that visitor's browser. The viewer does not currently load a specific design from a URL.

1. Use the standalone `index.html` at the repository root or run `npm run build` after editing the source.
2. Publish that file on a static HTTPS host your visitors can access, such as `https://viewer.example.com/`. The existing private deployment requires sign-in, so use your own host for a public embed.
3. Paste this HTML into your page and replace `https://viewer.example.com/` with your viewer URL.

```html
<iframe
  src="https://viewer.example.com/"
  title="Interactive KiCad viewer"
  style="display: block; width: 100%; height: 80vh; min-height: 480px; border: 0"
  loading="lazy"
  allow="fullscreen"
></iframe>
```

**Hosting under a subdirectory.** Copy `index.html` to `/traceview/index.html` on your website and use `src="/traceview/index.html"` in the iframe.

**Testing locally.** Run `npm run dev` and use the local URL printed by Vite as the iframe source on a local HTTP test page. Open the page and check that you can switch from PCB to Schematic and open a file.

**If the frame is blank**, open its URL directly to check access and asset paths. If the browser console reports a framing policy error, check that the parent page's [`frame-src`](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/frame-src) allows the viewer and that the viewer host's [`frame-ancestors`](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/frame-ancestors) and [`X-Frame-Options`](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/X-Frame-Options) allow the parent site.

## Inspect a project

1. Click **Open project → Choose project folder** and select the folder containing the `.kicad_pro`, `.kicad_pcb` and `.kicad_sch` files. You can also drop the folder onto the viewer or choose **Open project ZIP**. If several projects are present, choose the one to inspect.
2. Open the project menu at the upper left to switch between the board, root schematic and nested sheets. Missing sheets appear as warnings. Keep relative paths intact when zipping a project.
3. To open a board or schematic separately, select **Open project → Open files**.

A `.kicad_pro` file stores settings. The browser needs the containing folder or ZIP to read the design files alongside it. Folders without a project file also work. If your browser lacks a folder picker, use a ZIP.

Traceview supports modern KiCad 6+ designs. Folder import skips unrelated files and KiCad backup folders. The input limit is 100 MB of selected design files or ZIPs, with up to 60 MB of project data after extraction. Parsing happens in a browser worker. Reloading the tab clears the project.

- In Select mode, click a sheet block to highlight it and its row in the Sheets tab. Click empty space or press `Esc` to clear the highlight. Double-click the block to enter the subsheet. **Parent sheet** restores the previous view. On sheets containing only sheet blocks, the **Sheets** tab also lists their names.
- Blue X marks identify intentionally unconnected pins. Toggle **No-connect flags** in Layers to hide them. A diagonal bus entry selects its individual wire.
- In Schematic, click a wire or junction to highlight its net. Use **Connected sheets** to follow it through the design, or **PCB** to see the matching copper. Wires without a board match remain selectable on the schematic. At a crossing without a junction, click either side of the intersection to choose a wire.
- Click a part or trace, or press `/` to search. Switch views to follow matching references and nets. The project menu lists other sheets.
- Drag to pan, scroll or pinch to zoom in 2D, and press `F` to fit. Shift-click a layer to isolate it. Use `B` to flip the board and `G` to toggle the grid.
- Press `M` and pick two points for a free measurement. Use the footer to switch between millimetres and mils. Escape clears the current tool or selection.
- Drag to orbit in 3D. Use the hand tool to pan.
- Filter and group the BOM, export the displayed rows to CSV, or click a reference to locate the component.

## Scope and accuracy

The included sample is for UI exploration only. Its routing and pin diagram are illustrative. The renderer reads a subset of KiCad S-expressions. Custom pads, typography, zones, unusual outlines, complex schematic symbols, repeated hierarchical sheets and hidden pins can differ from KiCad. Measurements are free point-to-point distances without feature snapping. Layer visibility and dimensions reflect the geometry available to the viewer. The BOM is derived from the board footprints, or the loaded schematic sheets if there is no board. It does not apply assembly variants or procurement rules.

Component matching uses reference designators. Net matching uses labels, power symbols, junctions, pins and wire endpoints. When both files include symbol IDs, mismatched IDs prevent linking by reference alone. Ambiguous hierarchical names may remain separate. 3D bodies are estimated from footprint geometry, with no STEP or VRML model loading. Check manufacturing, assembly and clearance decisions in KiCad.

There is no project storage, cloud link sharing, commenting or Gerber review service.

## Contact

- **Author:** Sainsbury Wellcome Centre FabLabs
- **Email:** [swc.fablabs@ucl.ac.uk](mailto:swc.fablabs@ucl.ac.uk)
- **Website:** [FabLabs Documentation](https://www.sainsburywellcomecentre.org/content/fablab)
