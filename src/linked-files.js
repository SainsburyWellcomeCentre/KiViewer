import {
  isArchive,
  isDesign,
  isDrawingSheet,
  isProject,
  leaf,
  normalize,
} from "./project-files.js";

const LIMIT = 100 * 1024 * 1024;
const ACCEPTED = ".zip, .kicad_pro, .kicad_pcb or .kicad_sch file";

// Read designs from the page address: ?url=<link>, repeated for several files.
export const linkedUrls = (search) =>
  new URLSearchParams(search).getAll("url").filter(Boolean);

// GitHub file pages cannot be read by other sites, but their raw copies can.
export function resolveLink(link, base) {
  let url;
  try {
    url = new URL(link.trim(), base);
  } catch {
    throw Error("The design link is not a valid URL: " + link);
  }
  if (!/^https?:$/.test(url.protocol))
    throw Error("Design links must start with https:// or http://.");
  const file = /^(?:www\.)?github\.com$/.test(url.hostname)
    ? url.pathname.match(/^(\/[^/]+\/[^/]+)\/(?:blob|raw)(\/.+)$/)
    : null;
  if (file)
    url = new URL("https://raw.githubusercontent.com" + file[1] + file[2]);
  url.hash = "";
  return url;
}

// Address a file relative to another, keeping any access token in the query.
function beside(url, path) {
  const next = new URL(
    path.split("/").map(encodeURIComponent).join("/"),
    new URL(".", url),
  );
  next.search = url.search;
  return next;
}

function pathOf(url) {
  let path = url.pathname;
  try {
    path = decodeURIComponent(path);
  } catch {
    // Keep the encoded form if it is not valid UTF-8.
  }
  return normalize(path) || "design";
}

// Download links often have no useful extension, so fall back to the content.
function named(path, bytes) {
  if (isDesign(path) || isArchive(path) || isDrawingSheet(path)) return path;
  const head = new TextDecoder().decode(bytes.subarray(0, 200)).trimStart();
  if (head.startsWith("PK")) return path + ".zip";
  const type = head.match(/^\(kicad_(?:pcb|sch)\b/);
  if (type) return path + "." + type[0].slice(1);
  throw Error(
    leaf(path) + " is not a KiCad design. Link to a " + ACCEPTED + ".",
  );
}

// A custom page border stored with the project.
function borderFile(source) {
  try {
    const path = JSON.parse(source).schematic.page_layout_descr_file;
    const file = path.replace(/^\$\{KIPRJMOD\}\//, "").replaceAll("\\", "/");
    return isDrawingSheet(file) && !/[:$]|^\//.test(file) ? file : "";
  } catch {
    return "";
  }
}

function sheetFiles(source) {
  const property = /\(property\s+"sheet\s*file"\s+"((?:[^"\\]|\\.)*)"/gi;
  return Array.from(source.matchAll(property), (m) =>
    m[1].replace(/\\(.)/g, "$1").replaceAll("\\", "/"),
  );
}

// A project link also loads its board, root schematic and nested sheets.
// Returns the same { name, file } list as the local file pickers.
export async function linkedFiles(links, base, get = fetch) {
  const downloads = new Map();
  let total = 0;

  async function read(url, optional) {
    const label = leaf(pathOf(url));
    let response;
    try {
      response = await get(url.href);
    } catch {
      if (optional) return null;
      throw Error(
        "Could not download " +
          label +
          ". Check that the link points to a " +
          ACCEPTED +
          " and that " +
          url.host +
          " allows other websites to read it (CORS).",
      );
    }
    if (!response.ok) {
      // Rate limits and server errors must not look like a missing sheet.
      if (optional && response.status < 429) return null;
      throw Error(
        "Could not download " + label + " (HTTP " + response.status + ").",
      );
    }
    const chunks = [];
    const reader = response.body.getReader();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > LIMIT) {
        reader.cancel();
        throw Error("Link to up to 100 MB of KiCad files or ZIP archives.");
      }
      chunks.push(value);
    }
    const file = new Blob(chunks);
    const bytes = new Uint8Array(await file.arrayBuffer());
    return { name: named(pathOf(url), bytes), file, bytes };
  }

  function download(url, root, optional) {
    if (!downloads.has(url.href))
      downloads.set(
        url.href,
        read(url, optional).then((entry) => entry && { ...entry, url, root }),
      );
    return downloads.get(url.href);
  }

  const visited = new Set();
  async function follow(entry) {
    if (!entry || visited.has(entry.url.href)) return;
    visited.add(entry.url.href);
    const { name, url, root, bytes } = entry;
    if (isProject(name)) {
      const project = leaf(pathOf(url)).replace(/\.kicad_pro$/i, "");
      const files = [".kicad_pcb", ".kicad_sch"].map((ext) => project + ext);
      const border = borderFile(new TextDecoder().decode(bytes));
      if (border) files.push(border);
      await Promise.all(
        files.map(async (file) =>
          follow(await download(beside(url, file), root, true)),
        ),
      );
    } else if (/\.kicad_sch$/i.test(name)) {
      const sheets = new Set(sheetFiles(new TextDecoder().decode(bytes)));
      await Promise.all(
        Array.from(sheets, async (sheet) => {
          // Match openProject: beside the parent sheet, then the project root.
          const path = sheet
            .replace(/^\$\{KIPRJMOD\}\//, "")
            .replace(/^\/+/, "");
          if (!/\.kicad_sch$/i.test(path) || path.includes("${")) return;
          const places = path === sheet ? [url, root] : [root];
          for (const place of places) {
            const child = await download(beside(place, path), root, true);
            if (child) return follow(child);
          }
        }),
      );
    }
  }

  const urls = links.map((link) => resolveLink(link, base));
  const entries = await Promise.all(urls.map((url) => download(url, url)));
  await Promise.all(entries.map(follow));

  const files = (await Promise.all(downloads.values())).filter(Boolean);
  // Drop the shared server path and keep the layout within the project.
  const folders = files.map((f) => f.name.split("/").slice(0, -1));
  let shared = 0;
  while (
    folders.every((f) => shared < f.length && f[shared] === folders[0][shared])
  )
    shared++;
  return files.map(({ name, file, url }) => ({
    name: name.split("/").slice(shared).join("/"),
    file,
    url: url.href,
  }));
}
