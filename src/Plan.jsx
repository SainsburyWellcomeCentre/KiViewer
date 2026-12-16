import React, { useLayoutEffect, useRef, useState } from "react";
import { paint, pick, sheetAt } from "./draw";
import { dist } from "./model";
export const initial = { zoom: 1, dx: 0, dy: 0 };
export const units = (n, u) =>
  u === "mil" ? (n / 0.0254).toFixed(1) : n.toFixed(2);
export function Plan({
  doc,
  pose,
  setPose,
  selection,
  onSelect,
  onEnterSheet,
  hidden,
  grid,
  flip,
  tool,
  measure,
  setMeasure,
  unit,
  coords,
  focus,
}) {
  let canvas = useRef(),
    drag = useRef(new Map()),
    target = useRef();
  const [[w, h], resize] = useState([0, 0]),
    [hover, setHover] = useState(null);
  let b = doc.box,
    sign = flip ? -1 : 1,
    small = w < 640;
  let fit = Math.max(
    0.001,
    Math.min(
      (w * (small ? 0.92 : 0.83)) / b.w,
      (h - (small ? 165 : 176)) / b.h,
    ),
  );
  let scale = fit * pose.zoom,
    ox = w / 2 + pose.dx,
    oy = h / 2 + pose.dy - 2;
  const world = ([x, y]) => [
    b.x + (sign * (x - ox)) / scale,
    b.y + (y - oy) / scale,
  ];
  const screen = ([x, y]) => [
    ox + (x - b.x) * scale * sign,
    oy + (y - b.y) * scale,
  ];
  useLayoutEffect(() => {
    let observer = new ResizeObserver(([e]) =>
      resize([e.contentRect.width, e.contentRect.height]),
    );
    observer.observe(canvas.current);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    if (!w || !h) return;
    let c = canvas.current,
      d = Math.min(devicePixelRatio || 1, 2);
    c.width = Math.round(w * d);
    c.height = Math.round(h * d);
    let ctx = c.getContext("2d");
    ctx.scale(d, d);
    if (grid) {
      let step = scale;
      while (step < 16) step *= 2;
      while (step > 32) step /= 2;
      ctx.fillStyle = "#30353a";
      for (let x = ox % step; x < w; x += step)
        for (let y = oy % step; y < h; y += step)
          ctx.fillRect(Math.round(x), Math.round(y), 1.35, 1.35);
    }
    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(scale * sign, scale);
    ctx.translate(-b.x, -b.y);
    paint(ctx, doc, hidden, selection, flip);
    ctx.restore();
    if (measure.length) {
      let [a, z] = measure,
        p = screen(a),
        q = screen(z || hover || a);
      ctx.strokeStyle = "#faf295";
      ctx.lineWidth = 1.7;
      ctx.beginPath();
      ctx.moveTo(...p);
      ctx.lineTo(...q);
      ctx.stroke();
      ctx.fillStyle = "#ffea82";
      for (let pt of [p, q]) {
        ctx.beginPath();
        ctx.arc(...pt, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }, [
    w,
    h,
    doc,
    hidden,
    flip,
    grid,
    pose,
    selection,
    measure,
    measure.length === 1 ? hover : null,
  ]);
  useLayoutEffect(() => {
    canvas.current.style.cursor = "";
    canvas.current.removeAttribute("title");
  }, [tool, doc, hidden]);
  function magnify(k, [x, y], dx = 0, dy = 0) {
    let zoom = Math.max(0.08, Math.min(100, pose.zoom * k)),
      ratio = zoom / pose.zoom;
    setPose({
      zoom,
      dx: pose.dx + (ox - x) * (ratio - 1) + dx,
      dy: pose.dy + (oy - y) * (ratio - 1) + dy,
    });
  }
  useLayoutEffect(() => {
    let c = canvas.current;
    function wheel(e) {
      e.preventDefault();
      magnify(Math.exp(-e.deltaY * 0.0016), [e.offsetX, e.offsetY]);
    }
    c.addEventListener("wheel", wheel, { passive: false });
    return () => c.removeEventListener("wheel", wheel);
  });
  useLayoutEffect(() => {
    if (!focus || !w || !h) return;
    const p = doc.parts.find((p) => p.ref === focus.key);
    if (!p) return;
    let zoom = Math.min(
      16,
      Math.max(1.5, (Math.min(w / (p.w + 6), h / (p.h + 6)) * 0.43) / fit),
    );
    setPose({
      zoom,
      dx: (b.x - p.x) * sign * fit * zoom,
      dy: (b.y - p.y) * fit * zoom,
    });
  }, [focus]);
  function position(e) {
    return [e.nativeEvent.offsetX, e.nativeEvent.offsetY];
  }
  function move(e) {
    let q = position(e),
      pt = world(q);
    if (coords.current)
      coords.current.textContent =
        "X  " + units(pt[0], unit) + "     Y  " + units(pt[1], unit);
    if (measure.length === 1) setHover(pt);
    let points = drag.current,
      a = points.get(e.pointerId);
    if (!a) {
      if (doc.schematic && tool === "select") {
        const item = pick(doc, pt, hidden, 5 / scale);
        const block = item?.block;
        canvas.current.style.cursor = item ? "pointer" : "";
        canvas.current.title = block
          ? "Click to highlight · Double-click to open " + block.file
          : "";
      }
      return;
    }
    canvas.current.style.cursor = "";
    if (dist(q, target.current) > 3) target.current = [Infinity, Infinity];
    points.set(e.pointerId, q);
    if (points.size === 1)
      setPose((prev) => ({
        ...prev,
        dx: prev.dx + q[0] - a[0],
        dy: prev.dy + q[1] - a[1],
      }));
    if (points.size === 2) {
      let o = [...points.values()].find((v) => v !== q);
      magnify(dist(q, o) / (dist(a, o) || 1), o);
    }
  }
  function up(e) {
    drag.current.delete(e.pointerId);
    if (
      !target.current ||
      dist(target.current, position(e)) > 3 ||
      e.button !== 0
    )
      return;
    let pt = world(position(e));
    if (tool === "measure") {
      setHover(pt);
      setMeasure(measure.length === 1 ? [measure[0], pt] : [pt]);
    } else if (tool === "select") onSelect(pick(doc, pt, hidden, 5 / scale));
  }
  let endpoint = measure[1] || hover || measure[0];
  return (
    <>
      <canvas
        className={"plan " + tool}
        aria-label={doc.schematic ? "Schematic canvas" : "PCB canvas"}
        ref={canvas}
        onPointerDown={(e) => {
          canvas.current.setPointerCapture(e.pointerId);
          target.current = drag.current.size
            ? [Infinity, Infinity]
            : position(e);
          drag.current.set(e.pointerId, position(e));
        }}
        onDoubleClick={(e) => {
          if (!doc.schematic || tool !== "select" || e.button !== 0) return;
          const block = sheetAt(doc, world(position(e)), hidden, 2 / scale);
          if (block) onEnterSheet(block);
        }}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={() => drag.current.clear()}
        onContextMenu={(e) => e.preventDefault()}
      />
      {tool === "measure" && (
        <div className="hint">
          {measure.length
            ? units(dist(measure[0], endpoint), unit) +
              " " +
              unit +
              "     ΔX " +
              units(endpoint[0] - measure[0][0], unit) +
              "    ΔY " +
              units(endpoint[1] - measure[0][1], unit)
            : "Select two points to measure"}
        </div>
      )}
      <svg className="axis" width="66" height="62" viewBox="0 0 66 62">
        <path
          d="M11 49 V13 m-3 5 3-5 3 5"
          stroke="#65dab2"
          fill="none"
          strokeWidth="1.6"
        />
        <path
          d={flip ? "M11 49H0" : "M11 49H49l-5 -3m5 3-5 3"}
          stroke="#f57b79"
          fill="none"
          strokeWidth="1.6"
        />
        <circle cx="11" cy="49" r="3" fill="#e1e6e9" />
        <text x="7" y="10" fill="#65dab2">
          Y
        </text>
        <text x={flip ? 0 : 54} y="53" fill="#f57b79">
          X
        </text>
      </svg>
    </>
  );
}
