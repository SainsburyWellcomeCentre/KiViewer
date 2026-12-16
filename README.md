# Traceview

A read-only, browser-local KiCad viewer built with React, Canvas 2D and Three.js.

## Run locally

Use Node 22 LTS and npm.

```sh
npm ci
npm run dev
npm test
npm run build
```

Serve the generated `dist/` directory from the root of a static HTTP host. The application needs no server-side file processing. The 3D view uses WebGL 2.

## Embed Traceview on your website

Traceview runs inside an iframe. Each visitor starts with the Orbit-F4 demo and can use **Open files** or drag a KiCad project into the frame. Files stay in that visitor's browser. The viewer does not currently load a specific design from a URL.

1. Run `npm ci` and `npm run build` in the Traceview directory.
2. Publish the **contents** of `dist/` at the root of a static HTTPS host your visitors can access, such as `https://viewer.example.com/`. The existing private deployment requires sign-in, so use your own host for a public embed.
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

**Hosting under a subdirectory.** To serve the viewer at `/traceview/` on the same website, build with `npm run build -- --base=/traceview/`, publish the contents of `dist/` under that path, and set `src="/traceview/"` in the iframe.

**Testing locally.** Run `npm run dev` and use the local URL printed by Vite as the iframe source on a local HTTP test page. Open the page and check that you can switch from PCB to Schematic and open a file.

**If the frame is blank**, open its URL directly to check access and asset paths. If the browser console reports a framing policy error, check that the parent page's [`frame-src`](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/frame-src) allows the viewer and that the viewer host's [`frame-ancestors`](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/frame-ancestors) and [`X-Frame-Options`](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/X-Frame-Options) allow the parent site.

## Inspect a project

Open modern KiCad 6+ board and schematic files together or drop a ZIP containing them. Use the project menu to switch files or restore Orbit-F4, the illustrative demo. Files are parsed in a dedicated worker. The total input limit is 100 MB and extracted designs are limited to 60 MB. Reloading the tab clears the current project.

- Click a part or trace, or press `/` to search. Switch views to follow matching references and nets. The project menu lists other sheets.
- Drag to pan, scroll or pinch to zoom in 2D, and press `F` to fit. Shift-click a layer to isolate it. Use `B` to flip the board and `G` to toggle the grid.
- Press `M` and pick two points for a free measurement. Use the footer to switch between millimetres and mils. Escape clears the current tool or selection.
- Drag to orbit in 3D. Use the hand tool to pan.
- Filter and group the BOM, export the displayed rows to CSV, or click a reference to locate the component.

## Scope and accuracy

The included sample is for UI exploration only. Its routing and pin diagram are illustrative. The renderer reads a subset of KiCad S-expressions. Custom pads, typography, zones, unusual outlines, complex schematic symbols, repeated hierarchical sheets and hidden pins can differ from KiCad. Measurements are free point-to-point distances without feature snapping. Layer visibility and dimensions reflect the geometry available to the viewer. The BOM is derived from the board footprints, or the active sheet if there is no board. It does not apply assembly variants or procurement rules.

Component matching uses reference designators. Named net matching uses explicit names, connected wire endpoints and numbered pin correspondences where available. Ambiguous hierarchical names may remain separate. 3D bodies are estimated from footprint geometry, with no STEP or VRML model loading. Check manufacturing, assembly and clearance decisions in KiCad.

There is no project storage, cloud link sharing, commenting or Gerber review service.
