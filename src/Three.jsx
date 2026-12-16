import React, { useRef, useEffect, useState } from "react";
import * as T from "three";
import { paint } from "./draw";
import { bounds, contours, rotate } from "./model";
import { usePartModels } from "./part-models";
import { ModelStatus } from "./ModelStatus";

// Outline of a drilled hole or slot.
function drilled(i) {
  const high = i.slot || i.hole,
    r = Math.min(i.hole, high) / 2,
    dx = i.hole / 2 - r,
    dy = high / 2 - r;
  return Array.from({ length: 32 }, (_, n) => {
    const a = ((n + 0.5) / 32) * 2 * Math.PI,
      c = Math.cos(a),
      s = Math.sin(a);
    const [x, y] = rotate(
      [c * r + Math.sign(c) * dx, s * r + Math.sign(s) * dy],
      i.angle || 0,
    );
    return [i.x + x, i.y + y];
  });
}

function within([x, y], ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = ring[i],
      [c, d] = ring[j];
    if (b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a)
      inside = !inside;
  }
  return inside;
}
const apart = (a, b) =>
  Math.abs(a.x - b.x) > (a.w + b.w) / 2 ||
  Math.abs(a.y - b.y) > (a.h + b.h) / 2;
// A hole across the board edge or another cutout cannot be cut on its own.
// It is painted on the surface instead.
function cuttable(hole, outer, cuts) {
  const box = bounds([{ points: hole }]);
  return (
    hole.every((p) => !outer || within(p, outer)) &&
    !cuts.some(
      (cut) =>
        !apart(box, bounds([{ points: cut }])) &&
        (hole.some((p) => within(p, cut)) || within(cut[0], hole)),
    )
  );
}

// Typical package heights in mm, for parts drawn without a 3D model.
function height(p, w, l) {
  const name = p.footprint;
  const marked = name.match(/[_-]H(\d+(?:\.\d+)?)/i);
  if (marked && +marked[1] > 0.2 && +marked[1] < 40) return +marked[1];
  if (p.type === "button" || /^(SW|BTN)/.test(p.ref)) return 2;
  if (p.type === "usb" || /USB/i.test(name)) return 3.3;
  if (/^(J|P|CN|CONN)\d/.test(p.ref)) return 4;
  if (/QFN|DFN|SON|LGA|BGA/i.test(name)) return 0.85;
  if (/SOT|SOD|TSSOP|MSOP|VSSOP/i.test(name)) return 1.05;
  if (/^R\d/.test(p.ref)) return Math.min(0.6, 0.45 * Math.min(w, l) + 0.1);
  if (/^C\d/.test(p.ref)) return Math.min(3, 0.9 * Math.min(w, l));
  if (/^[LDF]\d/.test(p.ref)) return Math.min(2.5, 0.8 * Math.min(w, l));
  return Math.min(1.6, Math.max(0.5, Math.min(w, l) * 0.6));
}

// A group with materials and a cube shared by its simple shapes.
function builder() {
  const group = new T.Group();
  const mats = new Map(),
    cube = new T.BoxGeometry();
  function material(color) {
    if (!mats.has(color))
      mats.set(
        color,
        new T.MeshStandardMaterial({ color, metalness: 0.19, roughness: 0.54 }),
      );
    return mats.get(color);
  }
  function mesh(geometry, mat, x = 0, y = 0, z = 0, ref) {
    const m = new T.Mesh(geometry, mat);
    m.position.set(x, y, z);
    m.userData.ref = ref;
    group.add(m);
    return m;
  }
  return { group, mesh, material, cube };
}

function board(doc, hidden, selection) {
  const { group, mesh, material } = builder(),
    b = doc.box,
    t = doc.thickness;
  const vec = ([x, y]) => new T.Vector2(x - b.x, b.y - y);
  const [outer, ...holes] = contours(doc.items);
  const w = b.w / 2,
    h = b.h / 2;
  let shape = new T.Shape(
    outer
      ? outer.map(vec)
      : [
          [-w, h],
          [w, h],
          [w, -h],
          [-w, -h],
        ].map(([x, y]) => new T.Vector2(x, y)),
  );
  const cuts = [...holes];
  for (let i of doc.items)
    if (
      i.hole &&
      (i.slot || i.hole > (i.layer === "Vias" ? 0.95 : 0.4)) &&
      cuts.length < 600 &&
      cuttable(drilled(i), outer, cuts)
    )
      cuts.push(drilled(i));
  for (const cut of cuts) shape.holes.push(new T.Path(cut.map(vec)));
  const edge = material(0x7d6a45);
  const wall = new T.ExtrudeGeometry(shape, {
    depth: t,
    bevelEnabled: false,
    curveSegments: 10,
  });
  mesh(wall, edge, 0, 0, -t / 2);
  for (let side of [1, -1]) {
    let c = document.createElement("canvas");
    let ratio = Math.min(3072 / b.w, 3072 / b.h);
    c.width = Math.ceil(b.w * ratio);
    c.height = Math.ceil(b.h * ratio);
    let ctx = c.getContext("2d");
    ctx.scale(c.width / b.w, c.height / b.h);
    ctx.translate(w - b.x, h - b.y);
    let hide = new Set(hidden).add("Edge.Cuts");
    // Copper inside the board and on the far side is out of sight.
    for (let l of doc.layers)
      if (/^In\d+\.Cu$/.test(l) || l.startsWith(side === 1 ? "B." : "F."))
        hide.add(l);
    paint(ctx, doc, hide, selection, side === -1, true);
    let tex = new T.CanvasTexture(c);
    tex.colorSpace = T.SRGBColorSpace;
    tex.anisotropy = 4;
    let geo = new T.ShapeGeometry(shape, 10),
      uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++)
      uv.setXY(i, uv.getX(i) / b.w + 0.5, uv.getY(i) / b.h + 0.5);
    mesh(
      geo,
      new T.MeshStandardMaterial({
        map: tex,
        side: T.DoubleSide,
        roughness: 0.78,
      }),
      0,
      0,
      side * (t / 2 + 0.015),
    );
  }
  return group;
}

// The side a part stands on, seen in its footprint's own directions.
function standing(p, doc, side) {
  const holder = new T.Group();
  const { at, angle } = p.pose;
  holder.position.set(
    at[0] - doc.box.x,
    doc.box.y - at[1],
    side * (doc.thickness / 2 + 0.015),
  );
  holder.rotation.set(
    side < 0 ? Math.PI : 0,
    0,
    (-angle * Math.PI) / 180,
    "ZYX",
  );
  return holder;
}

const painted = { side: T.DoubleSide, metalness: 0.1, roughness: 0.55 };

function components(doc, hidden, selection, models) {
  const { group, mesh, material, cube } = builder(),
    b = doc.box,
    t = doc.thickness;
  const natural = new T.MeshStandardMaterial({
      ...painted,
      vertexColors: true,
    }),
    marked = new T.MeshStandardMaterial({ ...painted, color: 0xffbf3c });
  // Like KiCad, leave out footprints that have no part of their own.
  const modelled = doc.parts.some((p) => p.models?.length);
  for (let p of doc.parts) {
    let side = p.side?.startsWith("B.") ? -1 : 1;
    if (
      hidden.has("Packages") ||
      hidden.has(p.side) ||
      /MountingHole|TestPoint|Fiducial/i.test(p.footprint)
    )
      continue;
    let passive = /^[CRLD]/.test(p.ref),
      connector = p.type === "header" || /PinHeader/.test(p.footprint),
      usb = p.type === "usb" || /USB/i.test(p.footprint);
    let selected =
      selection?.type === "ref"
        ? selection.key === p.ref
        : selection && p.pads.some((i) => i.net === selection.key);
    function box(x, y, z, X, Y, Z, ink, angle = 0) {
      let m = mesh(
        cube,
        material(selected ? 0xffbf3c : ink),
        x - b.x,
        b.y - y,
        side * (z + t / 2 + 0.04),
        p.ref,
      );
      m.scale.set(X, Y, Z);
      m.rotation.z = (-angle * Math.PI) / 180;
    }
    if (modelled) {
      if (!p.models?.length) continue;
      const ready = p.models.filter((m) => models.get(m.path));
      if (ready.length) {
        const holder = standing(p, doc, side);
        for (const m of ready) {
          const part = new T.Mesh(
            models.get(m.path),
            selected ? marked : natural,
          );
          const [x, y, z] = m.rotate.map((v) => (-v * Math.PI) / 180);
          part.position.set(...m.offset);
          part.rotation.set(x, y, z, "ZYX");
          part.scale.set(...m.scale);
          part.userData.ref = p.ref;
          holder.add(part);
        }
        group.add(holder);
        continue;
      }
    }
    if (connector) {
      for (let land of p.pads) {
        box(land.x, land.y, 1, 2.39, 2.39, 2, 0x191b22);
        box(land.x, land.y, 2, 0.62, 0.62, 9, 0xe9b853);
      }
      continue;
    }
    // Imported parts keep their own direction. The demo's are square on.
    const turn = p.pose?.angle || 0;
    const place = (u, v) => {
      const [x, y] = rotate([u, v], turn);
      return p.pose ? [p.pose.at[0] + x, p.pose.at[1] + y] : [u, v];
    };
    const body = p.body || p;
    // Without a drawn body, the outline is that of the pads around it.
    const fit = p.body?.fab ? 1 : passive ? 0.77 : 0.94;
    const W = body.w * fit,
      L = body.h * fit,
      button = p.type === "button" || /^(SW|BTN)/.test(p.ref);
    const H = height(p, W, L);
    let ink =
      usb || button || /^[YX]\d/.test(p.ref)
        ? 0xb7c2c8
        : p.ref.startsWith("C")
          ? 0x8a6a4d
          : 0x232730;
    box(...place(body.x, body.y), H / 2, W, L, H, ink, turn);
    if (button) {
      const cap = Math.min(W, L) * 0.5;
      box(...place(body.x, body.y), H + 0.2, cap, cap, 0.4, 0x2b2b31, turn);
    }
    if (!usb)
      for (let land of p.pads) {
        if (land.hole || land.npth) continue;
        box(
          land.x,
          land.y,
          0.1,
          land.w * 0.9,
          land.h * 0.9,
          0.16,
          0xc9c6b6,
          land.angle,
        );
      }
    // Mark pin 1 on chips.
    const first = p.pads.find((i) => /^(1|A1)$/.test(i.num));
    if (p.ref.startsWith("U") && first) {
      const [u, v] = p.pose
        ? rotate([first.x - p.pose.at[0], first.y - p.pose.at[1]], -turn)
        : [first.x, first.y];
      const r = Math.min(0.5, Math.min(W, L) * 0.12),
        inset = (c, middle, size) =>
          middle + Math.sign(c - middle || -1) * (size / 2 - 1.5 * r);
      box(
        ...place(inset(u, body.x, W), inset(v, body.y, L)),
        H + 0.01,
        r,
        r,
        0.03,
        0xadb0ad,
        turn,
      );
    }
  }
  return group;
}

// Part models are kept for the next change unless the view closes.
function dispose(root, closing) {
  const set = new Set();
  root.traverse((m) => {
    if (m.isMesh) {
      if (closing || !m.geometry.userData.shared) set.add(m.geometry);
      set.add(m.material);
      if (m.material.map) set.add(m.material.map);
    }
  });
  for (let resource of set) resource.dispose();
}
export default function Three({
  doc,
  hidden,
  selection,
  pose,
  setPose,
  flip,
  tool,
  select,
  go,
}) {
  const canvas = useRef(),
    state = useRef(),
    last = useRef({}),
    drag = useRef();
  const [fail, error] = useState(false);
  useEffect(() => {
    let c = canvas.current,
      renderer;
    try {
      renderer = new T.WebGLRenderer({
        canvas: c,
        antialias: true,
        alpha: true,
      });
    } catch {
      error(true);
      return;
    }
    const scene = new T.Scene(),
      camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 8000);
    camera.position.z = 3000;
    let sun = new T.DirectionalLight(0xfff9ee, 2.25);
    sun.position.set(-100, 80, 200);
    scene.add(sun, new T.HemisphereLight(0xffffff, 0xd0dbff, 1.65));
    const s = (state.current = { scene, camera, renderer });
    s.model = new T.Group();
    scene.add(s.model);
    s.render = () => {
      if (!s.pose) return;
      let w = c.clientWidth,
        h = c.clientHeight;
      if (!w || !h) return;
      const b = doc.box;
      let k =
        Math.min(w / (b.w + b.h * 0.35), (h - 100) / (b.h + b.w * 0.22)) *
        0.92 *
        s.pose.zoom;
      camera.left = -w / 2 / k;
      camera.right = -camera.left;
      camera.top = h / 2 / k;
      camera.bottom = -camera.top;
      camera.updateProjectionMatrix();
      s.model.rotation.set(
        s.pose.rx ?? -0.52,
        (s.pose.ry ?? 0.08) + (s.flip ? Math.PI : 0),
        -0.19,
        "XYZ",
      );
      s.model.position.set(s.pose.dx / k, -s.pose.dy / k, 0);
      renderer.render(scene, camera);
    };
    const observer = new ResizeObserver(() => {
      renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
      renderer.setSize(c.clientWidth, c.clientHeight, false);
      s.render();
    });
    observer.observe(c);
    const wheel = (e) => {
      e.preventDefault();
      setPose((p) => ({
        ...p,
        zoom: Math.min(
          30,
          Math.max(0.1, p.zoom * Math.exp(-e.deltaY * 0.0015)),
        ),
      }));
    };
    c.addEventListener("wheel", wheel, { passive: false });
    return () => {
      observer.disconnect();
      c.removeEventListener("wheel", wheel);
      dispose(s.model, true);
      renderer.dispose();
      state.current = null;
    };
  }, [doc]);
  const { models, waiting, missing, standard } = usePartModels(doc);
  function replace(key, build) {
    const s = state.current;
    if (!s) return;
    try {
      if (s[key]) {
        s.model.remove(s[key]);
        dispose(s[key]);
      }
      s[key] = build();
      s.model.add(s[key]);
    } catch {
      error(true);
    }
  }
  useEffect(
    () => replace("board", () => board(doc, hidden, selection)),
    [doc, selection, hidden],
  );
  useEffect(
    () => replace("parts", () => components(doc, hidden, selection, models)),
    [doc, selection, hidden, models],
  );
  useEffect(() => {
    let s = state.current;
    if (s) {
      s.pose = pose;
      s.flip = flip;
      s.render();
    }
  });
  function move(e) {
    if (!drag.current) return;
    let dx = e.clientX - last.current.x,
      dy = e.clientY - last.current.y;
    last.current = { x: e.clientX, y: e.clientY };
    setPose((p) =>
      tool === "pan" || e.buttons === 2
        ? { ...p, dx: p.dx + dx, dy: p.dy + dy }
        : {
            ...p,
            rx: (p.rx ?? -0.52) + dy * 0.01,
            ry: (p.ry ?? 0.08) + dx * 0.01,
          },
    );
  }
  function up(e) {
    let start = drag.current;
    drag.current = null;
    if (
      !start ||
      Math.hypot(e.clientX - start.x, e.clientY - start.y) > 4 ||
      tool === "pan"
    )
      return;
    let ray = new T.Raycaster(),
      s = state.current,
      c = canvas.current;
    ray.setFromCamera(
      new T.Vector2(
        (e.nativeEvent.offsetX / c.clientWidth) * 2 - 1,
        1 - (e.nativeEvent.offsetY / c.clientHeight) * 2,
      ),
      s.camera,
    );
    let key = ray.intersectObject(s.model)[0]?.object.userData.ref;
    select(key ? { key, type: "ref" } : null);
  }
  if (fail)
    return (
      <button className="hint" onClick={() => go("PCB")}>
        3D unavailable · Return to PCB
      </button>
    );
  return (
    <>
      <canvas
        ref={canvas}
        aria-label="3D board"
        style={{ cursor: "grab" }}
        onContextMenu={(e) => e.preventDefault()}
        onPointerDown={(e) => {
          canvas.current.setPointerCapture(e.pointerId);
          drag.current = last.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={() => (drag.current = null)}
      />
      <ModelStatus {...{ doc, models, waiting, missing, standard }} />
    </>
  );
}
