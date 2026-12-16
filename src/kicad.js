import { connectSchematic } from "./connectivity.js";
import {
  ignored,
  isProject,
  isArchive,
  isDesign,
  normalize,
  stem,
  leaf,
} from "./project-files.js";
import {
  sheet,
  finish,
  pad,
  path,
  text,
  rect,
  arc,
  dist,
  bounds,
  rotate,
} from "./model.js";
import { unzipSync, strFromU8 } from "fflate";

function parse(source) {
  const stack = [],
    roots = [];
  let parent = roots;
  for (const [s] of source.matchAll(/"(?:[^"\\]|\\.)*"|[()]|[^\s()"]+/g)) {
    if (s === "(") {
      const node = [];
      parent.push(node);
      stack.push(parent);
      parent = node;
    } else if (s === ")") {
      parent = stack.pop();
      if (!parent) throw Error("Unmatched closing parenthesis");
    } else
      parent.push(
        s[0] === '"'
          ? s
              .slice(1, -1)
              .replace(/\\([\\nt"])/g, (_, c) =>
                c === "n" ? "\n" : c === "t" ? "\t" : c,
              )
          : s,
      );
  }
  if (stack.length || roots.length !== 1)
    throw Error("Incomplete or invalid KiCad file");
  return roots[0];
}
const all = (n, k) => n?.filter((a) => Array.isArray(a) && a[0] === k) || [];
const get = (n, k) => n?.find((a) => Array.isArray(a) && a[0] === k);
const val = (n, k) => get(n, k)?.[1];
const xy = (n, k = "at") => {
  let v = get(n, k);
  return [+v?.[1] || 0, +v?.[2] || 0];
};
const props = (n) =>
  Object.fromEntries(all(n, "property").map((p) => [p[1], p[2]]));
const pts = (n) => all(get(n, "pts"), "xy").map((p) => [+p[1], +p[2]]);
const layer = (n) => val(n, "layer") || "";
const angle = (n) => -(+get(n, "at")?.[3] || 0);
function threePoint(a, b, c) {
  const [x, y] = a,
    u = b[0] - x,
    v = b[1] - y,
    s = c[0] - x,
    t = c[1] - y,
    d = 2 * (u * t - v * s);
  if (Math.abs(d) < 1e-9) return [a, b, c];
  const o = [
    x + ((u * u + v * v) * t - (s * s + t * t) * v) / d,
    y + ((s * s + t * t) * u - (u * u + v * v) * s) / d,
  ];
  const theta = ([X, Y]) => Math.atan2(Y - o[1], X - o[0]);
  let delta = theta(c) - theta(a);
  if (d * delta < 0) delta += Math.sign(d) * 2 * Math.PI;
  return arc(o, dist(a, o), theta(a), delta);
}
function graphic(n, move, attrs) {
  let a = xy(n, "start"),
    b = xy(n, "end"),
    o = xy(n, "center"),
    p;
  switch (n[0].replace(/^(fp|gr)_/, "")) {
    case "line":
      p = [a, b];
      break;
    case "arc":
      p = threePoint(a, xy(n, "mid"), b);
      break;
    case "circle":
      p = arc(o, +val(n, "radius") || dist(o, b));
      break;
    case "rect":
    case "rectangle":
      p = [a, [b[0], a[1]], b, [a[0], b[1]], a];
      break;
    case "poly":
    case "polyline":
      p = pts(n);
      break;
    default:
      return;
  }
  const fill = get(n, "fill");
  if (p.length)
    return path(
      p.map(move),
      layer(n) || "Symbols",
      +val(get(n, "stroke"), "width") || +val(n, "width") || 0.15,
      {
        fill:
          ["yes", "solid"].includes(fill?.[1]) ||
          val(fill, "type") === "outline",
        ...attrs,
      },
    );
}
function label(n, move, str, attrs) {
  const effects = get(n, "effects");
  if (
    !str ||
    n.includes("hide") ||
    val(n, "hide") === "yes" ||
    val(effects, "hide") === "yes" ||
    effects?.includes("hide")
  )
    return;
  let justify = get(effects, "justify");
  return text(...move(xy(n)), str, xy(get(effects, "font"), "size")[1] || 1, {
    layer: layer(n) || "Labels",
    angle: angle(n),
    align: justify?.includes("left")
      ? "left"
      : justify?.includes("right")
        ? "right"
        : "center",
    mirror: justify?.includes("mirror"),
    ...attrs,
  });
}
function pcb(root, name) {
  let doc = sheet(name),
    items = doc.items;
  doc.copper = (get(root, "layers") || [])
    .filter((l) => l[1]?.endsWith(".Cu"))
    .map((l) => l[1]);
  doc.thickness = +val(get(root, "general"), "thickness") || 1.6;
  const nets = new Map(all(root, "net").map((n) => [n[1], n[2] ?? n[1]]));
  const net = (n) => {
    let v = val(n, "net");
    return (
      val(n, "net_name") ||
      get(n, "net")?.[2] ||
      nets.get(v) ||
      (v !== "0" ? v : "")
    );
  };
  for (let n of root.slice(1)) {
    let l = layer(n),
      k = n[0],
      w = +val(n, "width"),
      a = xy(n, "start"),
      b = xy(n, "end");
    if (k === "segment" || k === "arc")
      items.push(
        path(k === "arc" ? threePoint(a, xy(n, "mid"), b) : [a, b], l, w, {
          net: net(n),
          track: true,
        }),
      );
    if (k === "via") {
      let d = +val(n, "size");
      items.push(
        pad(...xy(n), d, d, "", net(n), {
          layer: "Vias",
          round: true,
          hole: +val(n, "drill") || d * 0.48,
        }),
      );
    }
    if (k === "zone") {
      let fill = all(n, "filled_polygon");
      for (let poly of fill.length ? fill : all(n, "polygon")) {
        let points = pts(poly);
        if (points.length)
          items.push(
            path(points, layer(poly) || l || val(n, "layers") || "F.Cu", 0.06, {
              zone: true,
              net: net(n),
              fill: !!fill.length,
            }),
          );
      }
    }
    if (k === "gr_text") {
      let t = label(n, (p) => p, n[1]);
      if (t) items.push(t);
    } else if (k.startsWith("gr_")) {
      let shape = graphic(n, (p) => p, {});
      if (shape) items.push(shape);
    }
    if (k !== "footprint" && k !== "module") continue;
    const [x, y] = xy(n),
      ang = angle(n),
      p = props(n),
      move = (q) => {
        let [u, v] = rotate(q, ang);
        return [x + u, y + v];
      };
    const old = (key) => all(n, "fp_text").find((t) => t[1] === key)?.[2];
    const ref = p.Reference || old("reference") || "?",
      value = p.Value || old("value") || "",
      pads = [];
    let shapes = [];
    for (let sub of n.slice(2)) {
      const key = sub[0];
      if (key === "pad") {
        const [w, h] = xy(sub, "size"),
          side = val(sub, "layers");
        let hole = get(sub, "drill");
        const land = pad(...move(xy(sub)), w, h, sub[1], net(sub), {
          angle: angle(sub),
          round: ["circle", "oval"].includes(sub[3]),
          radius: w * (+val(sub, "roundrect_rratio") || 0),
          hole: +(hole?.[1] === "oval" ? hole[2] : hole?.[1]) || 0,
          side,
          ref,
          npth: sub[2] === "np_thru_hole",
        });
        pads.push(land);
        items.push(land);
      } else if (key === "fp_text" || key === "property") {
        if (!layer(sub)) continue;
        let t = label(
          sub,
          move,
          sub[2]
            .replaceAll("$" + "{REFERENCE}", ref)
            .replaceAll("$" + "{VALUE}", value),
          {
            ref,
            angle: angle(sub) + ang,
            reference: /reference/i.test(sub[1]),
          },
        );
        if (t) items.push(t);
      } else if (key.startsWith("fp_")) {
        let s = graphic(sub, move, { ref });
        if (s) {
          items.push(s);
          shapes.push(s);
        }
      }
    }
    const fab = shapes.filter((s) => s.layer.endsWith(".Fab"));
    let box = bounds(fab.length ? fab : pads.length ? pads : shapes);
    if (!Number.isFinite(box.x)) box = { x, y, w: 2, h: 2 };
    doc.parts.push({
      ...box,
      w: Math.max(1, box.w),
      h: Math.max(1, box.h),
      ref,
      value,
      symbolId: val(n, "path")?.split("/").at(-1),
      footprint: n[1],
      pads,
      side: l,
    });
  }
  return finish(doc);
}
function schematic(root, name) {
  const doc = sheet(name, true),
    items = doc.items;
  doc.blocks = [];
  const lib = new Map(
    all(get(root, "lib_symbols"), "symbol").map((s) => [s[1], s]),
  );
  const anchors = [],
    wires = [];
  for (const n of root.slice(1)) {
    const k = n[0],
      at = xy(n);
    if (["wire", "bus", "polyline"].includes(k)) {
      let p = pts(n);
      if (p.length) {
        let line = path(
          p,
          k === "bus" ? "Buses" : k === "wire" ? "Wires" : "Symbols",
          k === "bus" ? 0.5 : 0.2,
        );
        items.push(line);
        if (k !== "polyline") wires.push(line);
      }
    } else if (
      ["label", "global_label", "hierarchical_label", "text"].includes(k)
    ) {
      let net = k === "text" ? "" : n[1];
      let t = label(n, (p) => p, n[1], {
        net,
        align: angle(n) === -180 ? "right" : "left",
        angle: angle(n) % 180,
        y: at[1] - (k === "label" ? 0.95 : 0),
      });
      if (t) items.push(t);
      if (net)
        anchors.push({
          at,
          item: t,
          name: net,
          rank: k === "global_label" ? 4 : k === "hierarchical_label" ? 3 : 2,
        });
    } else if (k === "no_connect") {
      items.push({
        layer: "No-connect flags",
        noConnect: true,
        x: at[0],
        y: at[1],
      });
    } else if (k === "bus_entry") {
      const [dx, dy] = xy(n, "size");
      const end = [at[0] + dx, at[1] + dy];
      const width = Number(val(get(n, "stroke"), "width")) || 0.22;
      items.push(path([at, end], "Wires", width, { busEntry: true }));
    } else if (k === "junction") {
      const dot = path(arc(at, 0.43), "Wires", 0.1, { fill: true });
      items.push(dot);
      anchors.push({ at, item: dot, junction: true });
    } else if (k === "sheet") {
      const [x, y] = at,
        [w, h] = xy(n, "size");
      const file = all(n, "property").find((p) =>
        /^sheet\s*file$/i.test(p[1]),
      )?.[2];
      if (file) {
        const title = all(n, "property").find((p) =>
          /^sheet\s*name$/i.test(p[1]),
        )?.[2];
        doc.blocks.push({ x, y, w, h, file, title: title || stem(leaf(file)) });
      }
      items.push(rect(x + w / 2, y + h / 2, w, h, "Sheets", 0.35));
      for (const p of all(n, "property")) {
        const t = label(p, (q) => q, p[2], { layer: "Sheets" });
        if (t) items.push(t);
      }
      for (const pin of all(n, "pin")) {
        let [u, v] = xy(pin);
        const align = u < x + w / 2 ? "left" : "right";
        items.push(
          text(u + (align === "left" ? 0.7 : -0.7), v, pin[1], 1.25, {
            layer: "Pins",
            net: pin[1],
            align,
          }),
        );
        anchors.push({ at: [u, v], item: items.at(-1), name: pin[1], rank: 1 });
      }
    } else if (k === "symbol") {
      let id = val(n, "lib_id"),
        part = lib.get(id),
        p = props(n),
        ref = p.Reference || "?",
        unit = val(n, "unit") || "1",
        pads = [],
        shapes = [];
      const power =
        (get(part, "power") ||
          id?.startsWith("power:") ||
          ref.startsWith("#PWR")) &&
        p.Value !== "PWR_FLAG";
      function move([u, v]) {
        const m = val(n, "mirror");
        let [x, y] = rotate([u, -v], angle(n));
        if (m === "y") x = -x;
        if (m === "x") y = -y;
        return [x + at[0], y + at[1]];
      }
      for (const sub of all(part, "symbol")) {
        let [, u, style] = sub[1].match(/_(\d+)_(\d+)$/) || [];
        if ((u && u !== "0" && u !== unit) || style === "2") continue;
        for (const g of sub.slice(2)) {
          let s = graphic(g, move, { ref });
          if (s) shapes.push(s);
          if (g[0] === "pin") {
            const a = xy(g),
              [dx, dy] = rotate([+val(g, "length") || 0, 0], -angle(g)),
              from = move(a),
              to = move([a[0] + dx, a[1] + dy]),
              num = val(g, "number");

            const line = path([from, to], "Pins", 0.16, {
              ref,
              num,
              x: from[0],
              y: from[1],
            });
            anchors.push({
              at: from,
              item: line,
              pin: true,
              name: power ? p.Value : null,
              rank: 5,
            });
            pads.push(line);
            shapes.push(line);
            let pin = val(g, "name");
            if (
              pin &&
              pin !== "~" &&
              !get(part, "pin_names")?.includes("hide") &&
              val(get(part, "pin_names"), "hide") !== "yes" &&
              dist(from, to) > 0
            ) {
              let horizontal = Math.abs(to[0] - from[0]) > 0.01,
                dir = horizontal
                  ? Math.sign(to[0] - from[0])
                  : Math.sign(to[1] - from[1]);
              items.push(
                text(
                  to[0] + (horizontal ? dir * 0.7 : 0),
                  to[1] + (horizontal ? 0 : dir * 0.7),
                  pin,
                  1,
                  {
                    ref,
                    layer: "Labels",
                    align: dir > 0 ? "left" : "right",
                    angle: horizontal ? 0 : 90,
                  },
                ),
              );
            }
          }
        }
      }
      for (let property of all(n, "property")) {
        let t = label(property, (v) => v, property[2], {
          ref,
          reference: property[1] === "Reference",
          angle: 0,
        });
        if (t) {
          items.push(t);
          if (power && pads.length)
            anchors.push({ at: pads[0].points[0], item: t });
        }
      }
      if (power && pads.length)
        for (const shape of shapes)
          if (!pads.includes(shape))
            anchors.push({ at: pads[0].points[0], item: shape });
      items.push(...shapes);
      if (!ref.startsWith("#"))
        doc.parts.push({
          ...(shapes.length
            ? bounds(shapes)
            : { x: at[0], y: at[1], w: 4, h: 4 }),
          ref,
          value: p.Value,
          symbolId: val(n, "uuid"),
          footprint: p.Footprint || id,
          pads,
          side: "Schematic",
        });
    } else if (Array.isArray(n)) {
      let g = graphic(n, (v) => v, {});
      if (g) items.push(g);
    }
  }
  connectSchematic(doc, wires, anchors);
  return finish(doc);
}
export function readDesign(source, name) {
  const root = parse(source.trim());
  if (root[0] === "kicad_pcb") return pcb(root, name);
  if (root[0] === "kicad_sch") return schematic(root, name);
  throw Error("Expected a modern KiCad board or schematic.");
}
// Reconcile local labels and the qualified names assigned by PCB Editor.
// Use numbered component pins as evidence and keep ambiguous names separate.
function linkNets(schematic, board) {
  const byRef = new Map(board.parts.map((p) => [p.ref, p]));
  const links = new Map();
  for (const p of schematic.parts) {
    const footprint = byRef.get(p.ref);
    if (!footprint) continue;
    // A reused designator may refer to a different part on an older board.
    if (p.symbolId && footprint.symbolId && p.symbolId !== footprint.symbolId)
      continue;
    const pins = new Map(footprint.pads.map((i) => [i.num, i.net]));
    for (const pad of p.pads) {
      const net = pins.get(pad.num);
      if (!net) continue;
      if (!pad.net) {
        pad.net = net;
        continue;
      }
      if (!links.has(pad.net)) links.set(pad.net, new Set());
      links.get(pad.net).add(net);
    }
  }
  for (const net of schematic.nets)
    if (!links.has(net) && !board.nets.includes(net)) {
      const matches = board.nets.filter((n) => n.endsWith("/" + net));
      if (matches.length === 1) links.set(net, new Set(matches));
    }
  for (const i of schematic.items) {
    const candidates = links.get(i.net);
    if (candidates?.size === 1) i.net = candidates.values().next().value;
  }
  finish(schematic);
}
export function projectEntries(files) {
  const entries = new Map();
  let total = 0;
  function accept(name, size) {
    if (!isDesign(name) || ignored(name) || !normalize(name)) return false;
    total += size;
    if (total > 60 * 1024 * 1024)
      throw Error(
        "KiCad design files exceed 60 MB. Choose a smaller project folder.",
      );
    return true;
  }
  function add(name, bytes) {
    const path = normalize(name);
    if (entries.has(path))
      throw Error(
        "Duplicate project path " +
          path +
          ". Open one folder or ZIP at a time.",
      );
    entries.set(path, bytes);
  }
  for (const { name, bytes } of files) {
    if (isArchive(name)) {
      const selected = unzipSync(bytes, {
        filter: (f) => accept(f.name, f.originalSize),
      });
      for (const [path, content] of Object.entries(selected))
        add(path, content);
    } else if (accept(name, bytes.length)) add(name, bytes);
  }
  const projects = [...entries.keys()].filter(isProject).sort();
  if (entries.size === projects.length)
    throw Error(
      projects.length
        ? "A .kicad_pro file contains project settings. Choose the containing folder or a ZIP with the board and schematic files."
        : "No KiCad designs found. Choose a folder or ZIP containing .kicad_pcb or .kicad_sch files.",
    );
  return { entries, projects };
}

export function openProject({ entries, projects }, project = projects[0]) {
  const docs = [],
    warnings = [],
    seen = new Set();
  const paths = [...entries.keys()].filter((n) => !isProject(n));
  const lower = new Map(paths.map((p) => [p.toLowerCase(), p]));
  const lookup = (p) => (entries.has(p) ? p : lower.get(p.toLowerCase()));
  const directory = (p) => p.slice(0, p.lastIndexOf("/") + 1);
  const root = project ? stem(project) : "";
  const projectDir = directory(root);
  const label = leaf(root);
  const variables = new Map();
  if (project) {
    if (!projects.includes(project))
      throw Error("Select a project from this folder.");
    try {
      const config = JSON.parse(
        strFromU8(entries.get(project)).replace(/^\uFEFF/, ""),
      );
      for (const [key, value] of Object.entries(config.text_variables || {}))
        if (typeof value === "string") variables.set(key, value);
    } catch {
      warnings.push("Could not read settings from " + leaf(project) + ".");
    }
    variables.set("PROJECTNAME", label);
  }
  function expand(s) {
    return s.replace(
      /\$\{([^}]+)\}/g,
      (match, key) => variables.get(key) ?? match,
    );
  }
  function visit(path, depth = 0) {
    if (!path || seen.has(path)) return;
    seen.add(path);
    let doc;
    try {
      doc = readDesign(strFromU8(entries.get(path)), leaf(path));
    } catch (e) {
      warnings.push(path + " — " + e.message);
      return;
    }
    doc.path = path;
    doc.depth = depth;
    doc.displayPath = path.startsWith(projectDir)
      ? path.slice(projectDir.length)
      : path;
    if (variables.size) {
      for (let i of doc.items) if (i.str) i.str = expand(i.str);
      for (let part of doc.parts)
        if (part.value) part.value = expand(part.value);
    }
    docs.push(doc);
    for (const block of doc.blocks || []) {
      const file = block.file;
      let child = expand(file).replaceAll("\\", "/");
      const prefix = "${KIPRJMOD}/";
      const fromRoot = child.startsWith(prefix);
      if (fromRoot) child = child.slice(prefix.length);
      const target =
        (!fromRoot && lookup(normalize(directory(path) + child))) ||
        lookup(normalize(projectDir + child));
      if (target && /\.kicad_sch$/i.test(target)) {
        block.target = target;
        visit(target, depth + 1);
      } else warnings.push("Missing sheet " + file + " in " + doc.name);
    }
  }
  // Prefer the project board and root sheet, independent of ZIP/directory order.
  const boardPath = lookup(root + ".kicad_pcb");
  const sheetPath = lookup(root + ".kicad_sch");
  if (project) {
    visit(boardPath);
    visit(sheetPath);
  }
  if (projects.length < 2) {
    paths.sort(
      (a, b) => a.split("/").length - b.split("/").length || a.localeCompare(b),
    );
    for (const path of paths) visit(path);
  } else if (!docs.length && !warnings.length) {
    throw Error(
      "No board or schematic matches " +
        leaf(project) +
        ". Choose the project folder directly.",
    );
  }
  if (!docs.length)
    throw Error(warnings[0] || "No readable board or schematic found.");
  const boards = docs.filter((d) => !d.schematic);
  const sheets = docs.filter((d) => d.schematic);
  const childPaths = new Set(
    sheets.flatMap((d) => d.blocks.map((b) => b.target)),
  );
  const mainBoard = boards.find((b) => b.path === boardPath) || boards[0];
  const mainSheet =
    sheets.find((s) => s.path === sheetPath) ||
    sheets.find((s) => mainBoard && stem(s.path) === stem(mainBoard.path)) ||
    sheets.find((s) => !childPaths.has(s.path)) ||
    sheets[0];
  for (const b of boards) {
    b.pair =
      sheets.find((s) => stem(s.path) === stem(b.path))?.path ||
      mainSheet?.path;
  }
  for (const s of sheets) {
    const b = boards.find((b) => stem(s.path) === stem(b.path)) || mainBoard;
    if (b) {
      s.pair = b.path;
      linkNets(s, b);
    }
  }
  const main = mainBoard || mainSheet;
  return {
    docs: [main, ...docs.filter((d) => d !== main)],
    warnings,
    project: label,
  };
}
export function loadFiles(files) {
  return openProject(projectEntries(files)).docs;
}
