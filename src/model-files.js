import { isModel, leaf, normalize } from "./project-files.js";

// Find the files behind the (model "path") entries of a board's footprints.
const VARIABLE = /^\$[{(]([^})]+)[})]\/?/;
const clean = (path) => normalize(path.replace(VARIABLE, "")).toLowerCase();
const base = (path) => path.replace(/\.(gz|step|stp|stpz|wrl|wrz)$/gi, "");
const stemOf = (path) => base(base(path));
const tail = (path) => path.split("/").slice(-2).join("/");
// Prefer exact geometry over VRML, whichever of the two a board names.
const rank = (name) => (/\.w/i.test(name) ? 1 : 0);

// KiCad also accepts the other format when only that one is installed.
export function modelLibrary() {
  const paths = new Map(),
    tails = new Map(),
    names = new Map();
  function keep(index, key, entry) {
    const held = index.get(key);
    if (!held || rank(entry.name) < rank(held.name)) index.set(key, entry);
  }
  return {
    add(files) {
      for (const entry of files) {
        const path = stemOf(clean(entry.name));
        keep(paths, path, entry);
        keep(tails, tail(path), entry);
        keep(names, leaf(path), entry);
      }
    },
    find(path, directory = "") {
      const key = stemOf(clean(path));
      return (
        paths.get(stemOf(clean(directory + key))) ||
        tails.get(tail(key)) ||
        names.get(leaf(key))
      );
    },
  };
}

export const embeddedName = (path) => path.match(/^kicad-embed:\/\/(.+)$/)?.[1];

// The path within KiCad's own model library, which has STEP files only.
export function standardModel(path) {
  const name = path.match(VARIABLE)?.[1];
  if (!/^(KICAD\d*_3DMODEL_DIR|KISYS3DMOD)$/.test(name || "")) return "";
  const file = normalize(path.replace(VARIABLE, ""));
  return isModel(file) ? stemOf(file) + ".step" : "";
}
export const standardUrl = (file) =>
  "https://gitlab.com/api/v4/projects/kicad%2Flibraries%2Fkicad-packages3D/repository/files/" +
  encodeURIComponent(file) +
  "/raw?ref=master";

// The path of a model stored with the project, for designs opened by link.
export function projectModel(path) {
  const variable = path.match(VARIABLE)?.[1];
  if (variable ? variable !== "KIPRJMOD" : /^([a-z]+:|[\\/])/i.test(path))
    return "";
  return path.replace(VARIABLE, "").replaceAll("\\", "/");
}
