# KiViewer

A read-only, browser-local KiCad viewer built with React, Canvas 2D and Three.js.

**[Live Viewer](https://sainsburywellcomecentre.github.io/KiViewer/)**

## Open the viewer

Open the [live viewer](https://sainsburywellcomecentre.github.io/KiViewer/) in a modern browser. Choose **Open project** to load a KiCad folder, ZIP, board or schematic. The 3D view needs WebGL 2.

To use it offline, open [index.html on the `gh-pages` branch](https://github.com/SainsburyWellcomeCentre/KiViewer/blob/gh-pages/index.html), download the raw file and double-click the saved copy. That one file contains the complete viewer, so you can copy it to another computer.

## Develop and rebuild

Use Node 22 LTS and npm.

```sh
npm ci
npm run dev
npm test
npm run build
```

Edit the source in `src/`. The `src/index.html` template runs through Vite with `npm run dev`. Run `npm run build` to create the standalone viewer at `dist/index.html`. With Chrome installed, `npm run test:offline` rebuilds and tests that file with networking disabled.

Every push to `main` runs the unit tests, builds the viewer and publishes it to the [live viewer](https://sainsburywellcomecentre.github.io/KiViewer/) through [GitHub Actions](.github/workflows/pages.yml). The `gh-pages` branch is overwritten each time, so do not edit it by hand.

To exercise a local KiCad project in Chrome, run `npm run test:project -- "path/to/project-folder"` after building. The test checks wire selection on each sheet and follows matching nets to the PCB and back. Set `KICAD_TEST_PROJECT` or save the folder path in the ignored `.sites-runtime/test-project.txt` to use it by default.

## Open a design from a URL

Paste a link into the prompt shown when the viewer starts, or add `?url=` and a link to your design to the viewer address:

```text
https://sainsburywellcomecentre.github.io/KiViewer/?url=https://github.com/you/your-board/blob/main/hardware/board.kicad_pro
```

| Link to | What opens |
| --- | --- |
| `.kicad_pro` | The board and root schematic with the same name in the same folder, plus all nested sheets |
| `.kicad_sch` | That schematic and its nested sheets |
| `.kicad_pcb` | That board only |
| `.zip` | The zipped project |

- Repeat the parameter to open several files together: `?url=<board link>&url=<schematic link>`.
- GitHub file page links work for public repositories. Links to a repository, folder or release download do not.
- Encode the link with `encodeURIComponent` if it contains `&`, `#`, `+` or `%`.
- A relative link such as `?url=designs/board.zip` is resolved against the viewer's address.
- On any other site, the host must allow cross-origin downloads by sending an [`Access-Control-Allow-Origin`](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Access-Control-Allow-Origin) header. Files on the same site as the viewer need no extra setup.

The browser downloads the design directly from its host. The size limits in [Inspect a project](#inspect-a-project) apply.

## Embed KiViewer on your website

KiViewer runs inside an iframe. Each visitor starts with a prompt to open a design from a URL or try the Orbit-F4 demo. They can also use **Open project** or drag a KiCad project into the frame. Files stay in that visitor's browser. To skip the prompt and start with your own design, add its link to the iframe address as described in [Open a design from a URL](#open-a-design-from-a-url).

1. Download the standalone `index.html` as described in [Open the viewer](#open-the-viewer), or run `npm run build` and use `dist/index.html`.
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

**Hosting under a subdirectory.** Copy `index.html` to `/KiViewer/index.html` on your website and use `src="/KiViewer/index.html"` in the iframe.

**Testing locally.** Run `npm run dev` and use the local URL printed by Vite as the iframe source on a local HTTP test page. Open the page and check that you can switch from PCB to Schematic and open a file.

**If the frame is blank**, open its URL directly to check access and asset paths. If the browser console reports a framing policy error, check that the parent page's [`frame-src`](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/frame-src) allows the viewer and that the viewer host's [`frame-ancestors`](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/frame-ancestors) and [`X-Frame-Options`](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/X-Frame-Options) allow the parent site.

## Inspect a project

1. Click **Open project → Choose project folder** and select the folder containing the `.kicad_pro`, `.kicad_pcb` and `.kicad_sch` files. You can also drop the folder onto the viewer or choose **Open project ZIP**. If several projects are present, choose the one to inspect.
2. Open the project menu at the upper left to switch between the board, root schematic and nested sheets. Missing sheets appear as warnings. Keep relative paths intact when zipping a project.
3. To open a board or schematic separately, select **Open project → Open files**.

A `.kicad_pro` file stores settings. The browser needs the containing folder or ZIP to read the design files alongside it. Folders without a project file also work. If your browser lacks a folder picker, use a ZIP.

KiViewer supports modern KiCad 6+ designs. Folder import skips unrelated files and KiCad backup folders. The input limit is 100 MB of selected design files or ZIPs, with up to 60 MB of project data after extraction. Parsing happens in a browser worker. Reloading the tab clears the project, or downloads it again if it was opened from a URL.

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
