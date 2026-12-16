import React, { useRef, useEffect, useState } from "react";
import * as T from "three";
import { paint } from "./draw";
import { contours } from "./model";

function assembly(doc, hidden, selection) {
  const group = new T.Group(),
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
  for (let hole of holes) shape.holes.push(new T.Path(hole.map(vec)));
  for (let i of doc.items)
    if (i.hole && i.hole > 0.95 && shape.holes.length < 350) {
      let hole = new T.Path();
      hole.absarc(i.x - b.x, b.y - i.y, i.hole / 2, 0, 2 * Math.PI);
      shape.holes.push(hole);
    }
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
  const edge = material(0x296357);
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
    let hide = new Set(hidden);
    for (let l of doc.layers)
      if (l.startsWith(side === 1 ? "B." : "F.")) hide.add(l);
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
    function box(x, y, z, X, Y, Z, ink) {
      let m = mesh(
        cube,
        material(selected ? 0xffbf3c : ink),
        x - b.x,
        b.y - y,
        side * (z + t / 2 + 0.04),
        p.ref,
      );
      m.scale.set(X, Y, Z);
    }
    if (connector) {
      for (let land of p.pads) {
        box(land.x, land.y, 1, 2.39, 2.39, 2, 0x191b22);
        box(land.x, land.y, 2, 0.62, 0.62, 9, 0xe9b853);
      }
      continue;
    }
    let H = usb ? 3.3 : passive ? 0.72 : p.type === "button" ? 2.2 : 1.4;
    let W = p.w * (passive ? 0.77 : 0.94),
      L = p.h * (passive ? 0.77 : 0.94);
    let ink =
      usb || p.type === "button" || p.ref.startsWith("Y")
        ? 0xb7c2c8
        : p.ref.startsWith("C")
          ? 0xa58257
          : p.ref.startsWith("D")
            ? 0xe27438
            : 0x232730;
    box(p.x, p.y, H / 2, W, L, H, ink);
    if (p.type === "button")
      box(p.x, p.y, H + 0.52, W * 0.56, L * 0.56, 1.05, 0x2b2b31);
    if (usb) box(p.x - W / 2, p.y, H / 2, 0.12, L * 0.87, H * 0.73, 0x13151c);
    if (!usb && !p.type?.includes("button"))
      for (let land of p.pads) {
        if (land.hole || land.angle % 90) continue;
        let rotated = Math.abs(land.angle) % 180 === 90;
        let dx = rotated ? land.h : land.w,
          dy = rotated ? land.w : land.h;
        box(land.x, land.y, 0.19, dx * 0.85, dy * 0.85, 0.32, 0xc9c6b6);
      }
    if (p.ref.startsWith("U")) {
      box(p.x - W * 0.37, p.y - L * 0.37, H + 0.02, 0.46, 0.46, 0.05, 0xadb0ad);
    }
  }
  return group;
}

function dispose(root) {
  const set = new Set();
  root.traverse((m) => {
    if (m.isMesh) {
      set.add(m.geometry);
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
    s.render = () => {
      if (!s.model) return;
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
      if (s.model) dispose(s.model);
      renderer.dispose();
      state.current = null;
    };
  }, [doc]);
  useEffect(() => {
    let s = state.current;
    if (!s) return;
    try {
      if (s.model) {
        s.scene.remove(s.model);
        dispose(s.model);
      }
      s.model = assembly(doc, hidden, selection);
      s.scene.add(s.model);
    } catch {
      error(true);
    }
  }, [doc, selection, hidden]);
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
    let key = ray.intersectObjects(s.model.children)[0]?.object.userData.ref;
    select(key ? { key, type: "ref" } : null);
  }
  if (fail)
    return (
      <button className="hint" onClick={() => go("PCB")}>
        3D unavailable · Return to PCB
      </button>
    );
  return (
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
  );
}
