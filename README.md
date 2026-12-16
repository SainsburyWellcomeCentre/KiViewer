# KiViewer

A read-only KiCad viewer that runs in your browser. Open a project to explore its schematic, PCB, 3D board and bill of materials. Files you open stay in your browser.

[![Open the live viewer](docs/live-viewer.svg)](https://sainsburywellcomecentre.github.io/KiViewer/)

[![Selecting a chip in the schematic, finding it on the PCB and in 3D, then turning the board](docs/tour.gif)](https://sainsburywellcomecentre.github.io/KiViewer/?url=https://github.com/KiCad/kicad-source-mirror/blob/master/demos/royalblue54L_feather/RoyalBlue54L-Feather.kicad_pro)

**[Open this board in KiViewer](https://sainsburywellcomecentre.github.io/KiViewer/?url=https://github.com/KiCad/kicad-source-mirror/blob/master/demos/royalblue54L_feather/RoyalBlue54L-Feather.kicad_pro)**, then go to **3D View** and choose **Download KiCad's models** to see every part.

| Schematic                                                               | PCB                                                   |
| ----------------------------------------------------------------------- | ----------------------------------------------------- |
| ![A schematic symbol selected, with its properties](docs/schematic.png) | ![Copper, pads and silkscreen of a PCB](docs/pcb.png) |
| **3D view**                                                             | **Bill of materials**                                 |
| ![A board with its real 3D parts](docs/3d.png)                          | ![Parts grouped by value and footprint](docs/bom.png) |

<sub>Board shown: [RoyalBlue54L Feather](https://www.crowdsupply.com/lords-boards/royalblue54l-feather) by Lord's Boards, from [KiCad's demo projects](https://github.com/KiCad/kicad-source-mirror/tree/master/demos/royalblue54L_feather), under CERN-OHL-P v2.</sub>

## Get started

1. Open the [live viewer](https://sainsburywellcomecentre.github.io/KiViewer/) in a modern browser. The 3D view needs WebGL 2.
2. Try the demo project, paste a link to a design, or choose **Open from this computer**.
3. For your own project, pick the folder containing the `.kicad_pro`, `.kicad_pcb` and `.kicad_sch` files. You can also drop the folder or a ZIP onto the viewer.

To use KiViewer offline, [download KiViewer.html](https://github.com/SainsburyWellcomeCentre/KiViewer/releases/latest/download/KiViewer.html) from the [latest release](https://github.com/SainsburyWellcomeCentre/KiViewer/releases/latest) and double-click the saved copy. That one file contains the complete viewer, so you can copy it to another computer.

## Explore a project

### All views

- Use the list at the top of the side panel to switch between the board, root schematic and nested sheets. Missing sheets appear as warnings.
- Click a part, wire or trace to inspect it, or press `/` to search. Switch views to follow the same part or net.
- Selecting a part lists its properties, such as value, footprint, datasheet and custom fields.
- Shift-click a layer to isolate it.

| Action                      | Control                    |
| --------------------------- | -------------------------- |
| Pan and zoom in 2D          | Drag, then scroll or pinch |
| Fit to screen               | `F`                        |
| Flip the board              | `B`                        |
| Toggle the grid             | `G`                        |
| Measure between two points  | `M`                        |
| Clear the selection or tool | `Esc`                      |
| Switch millimetres and mils | Units button in the footer |

### Schematic

- Click a sheet block to highlight it. Double-click it to open the sheet. **Parent sheet** takes you back.
- Click a wire or junction to highlight its net. Use **Connected sheets** to follow it through the design, or **PCB** to see the matching copper.
- Where wires cross without a junction, click to either side of the crossing to choose one.
- Blue X marks are intentionally unconnected pins. Hide them with **No-connect flags** in Layers.

### 3D view

Drag to orbit, or use the hand tool to pan. The viewer loads STEP and VRML models from your project folder or ZIP, and those embedded in the board. If some are missing, a panel offers two ways to find them:

- **Choose model folder** reads your own model library from this computer.
- **Download KiCad's models** fetches standard parts from KiCad's library on gitlab.com. It requests model files by name and does not send your design.

### Bill of materials

Filter and group the rows, export them to CSV, or click a reference to locate the component.

### Files and limits

- KiViewer supports KiCad 6 and later.
- A `.kicad_pro` file holds only settings, so open its folder or a ZIP of it. Keep relative paths intact when zipping. Use a ZIP if your browser has no folder picker.
- To open a single board or schematic, choose **Open project → Open files**.
- You can open up to 100 MB of design files or ZIPs, with up to 60 MB of design data after extraction. 3D models in a folder do not count.
- Reloading the page clears the project, or downloads it again if you opened it from a URL.

## Open a design from a URL

Paste a link into the prompt shown when the viewer starts, or add `?url=` and a link to your design to the viewer address:

```text
https://sainsburywellcomecentre.github.io/KiViewer/?url=https://github.com/you/your-board/blob/main/hardware/board.kicad_pro
```

| Link to      | What opens                                                                                 |
| ------------ | ------------------------------------------------------------------------------------------ |
| `.kicad_pro` | The board and root schematic with the same name in the same folder, plus all nested sheets |
| `.kicad_sch` | That schematic and its nested sheets                                                       |
| `.kicad_pcb` | That board only                                                                            |
| `.zip`       | The zipped project                                                                         |

- Repeat the parameter to open several files together: `?url=<board link>&url=<schematic link>`.
- GitHub file page links work for public repositories. Links to a repository, folder or release download do not.
- Encode the link with `encodeURIComponent` if it contains `&`, `#`, `+` or `%`.
- A relative link such as `?url=designs/board.zip` is resolved against the viewer's address.
- On any other site, the host must allow cross-origin downloads by sending an [`Access-Control-Allow-Origin`](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Access-Control-Allow-Origin) header. Files on the same site as the viewer need no extra setup.

The browser downloads the design directly from its host. The [size limits](#files-and-limits) apply.

## Embed KiViewer on your website

Paste this HTML into your page. Visitors start with a prompt to open a design or try the demo. Files they open stay in their browser.

```html
<iframe
  src="https://sainsburywellcomecentre.github.io/KiViewer/"
  title="Interactive KiCad viewer"
  style="display: block; width: 100%; height: 80vh; min-height: 480px; border: 0"
  loading="lazy"
  allow="fullscreen"
></iframe>
```

**Starting with your own design.** Add its link to the `src` address, as described in [Open a design from a URL](#open-a-design-from-a-url).

**Hosting your own copy.** Download `KiViewer.html` as described in [Get started](#get-started), or [build it](#develop). Publish it on a static HTTPS host and use its address as the iframe `src`. For example, save it as `/KiViewer/index.html` on your website and use `src="/KiViewer/index.html"`.

**If the frame is blank**, open its URL directly to check access and asset paths. If the browser console reports a framing policy error, check that the parent page's [`frame-src`](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/frame-src) allows the viewer and that the viewer host's [`frame-ancestors`](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/frame-ancestors) and [`X-Frame-Options`](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/X-Frame-Options) allow the parent site.

## Scope and accuracy

KiViewer is for viewing. Check manufacturing, assembly and clearance decisions in KiCad.

- **Schematics** follow KiCad's plotted geometry and the project's drawing settings, including a custom `.kicad_wks` page frame in the project folder. Colours stay in the viewer's dark theme.
- **Differences from KiCad** can appear in text using other installed fonts, embedded images, custom colours, and part references on sheets used more than once. On boards, custom pads, zones and unusual outlines can differ.
- **3D parts** without a model file are simple shapes estimated from the footprint. As in KiCad, footprints that name no model are left out, unless the whole board has none. Half holes on the board edge are painted, not cut.
- **Links between views** match parts by reference and nets by name and connection. Parts whose symbol IDs disagree are not linked, and ambiguous names in nested sheets may stay separate.
- **Measurements** are free point-to-point distances that do not snap to features.
- **The BOM** comes from the board, or from the loaded sheets if there is no board. It does not apply assembly variants or procurement rules.
- **The demo project** is illustrative only.

KiViewer does not store projects, host shared links, support comments or review Gerber files.

## Develop

KiViewer is built with React, Canvas 2D and Three.js. Use Node 22 LTS and npm.

| Command                | What it does                                                     |
| ---------------------- | ---------------------------------------------------------------- |
| `npm ci`               | Install the dependencies                                         |
| `npm run dev`          | Serve the viewer from `src/` while you edit                      |
| `npm test`             | Run the unit tests                                               |
| `npm run build`        | Create the standalone viewer at `dist/index.html`                |
| `npm run test:offline` | Rebuild, then test that file in Chrome with networking disabled  |
| `npm run test:project` | Test the built viewer in Chrome with a KiCad project of your own |

For the last one, pass the folder with `npm run test:project -- "path/to/project-folder"`. To set a default, use the `KICAD_TEST_PROJECT` variable or save the path in the ignored `.sites-runtime/test-project.txt`.

Every push to `main` tests, builds and publishes the live viewer through [GitHub Actions](.github/workflows/pages.yml). The `gh-pages` branch is overwritten each time, so do not edit it by hand. Pull requests and other branches run the unit tests.

To publish a release, update the version and push an annotated tag. The tag message becomes the release notes, and the standalone viewer is attached as `KiViewer.html`.

```sh
npm version 1.2.3 --no-git-tag-version
git commit -am "Release v1.2.3"
git tag -a v1.2.3
git push origin main v1.2.3
```

## Licence

KiViewer is released under the [BSD 3-Clause licence](LICENSE). It includes:

- [occt-import-js](https://github.com/kovacsv/occt-import-js), a build of Open CASCADE Technology that reads STEP files, under LGPL 2.1. Its WebAssembly file is embedded unmodified. To use another version, change the package and run `npm run build`.
- The [Newstroke](https://vovanium.ru/sledy/newstroke/en) font for schematic and board text, under CC0.

The licences of the bundled npm packages are at the end of the built page.

## Contact

- **Author:** Sainsbury Wellcome Centre FabLabs
- **Email:** [swc.fablabs@ucl.ac.uk](mailto:swc.fablabs@ucl.ac.uk)
- **Website:** [FabLabs Documentation](https://www.sainsburywellcomecentre.org/content/fablab)
