import React, { useState, useEffect, useRef, Suspense, lazy } from "react";
import { createRoot } from "react-dom/client";
import {
  CircuitBoard,
  Box,
  TableProperties,
  Workflow,
  FolderOpen,
  CircleHelp,
  ChevronDown,
  Check,
  PanelLeft,
  Hand,
  MousePointer2,
  Ruler,
  Minus,
  Plus,
  Scan,
  Maximize,
  Minimize,
  Grid2x2,
  Layers,
  ShieldCheck,
  X,
  FlipHorizontal2,
  Rotate3d,
  RefreshCcw,
  SquareDashed,
  Microchip,
  Waypoints,
} from "lucide-react";
import "@fontsource-variable/inter";
import "./style.css";
import ImportWorker from "./import-worker.js?worker&inline";
import logo from "./mark.svg?inline";
import { sample, diagram } from "./demo";
import { defaultSet } from "./draw";
import { Icon, Sidebar, Inspector, Finder, Bom } from "./panels";
import { Plan, initial, units } from "./Plan";
document.querySelector('link[rel="icon"]').href = logo;
const Three = lazy(() => import("./Three"));
const demo = sample(),
  examples = [demo, diagram(demo)];
const tabs = [
  ["Schematic", Workflow],
  ["PCB", CircuitBoard],
  ["3D", Box],
  ["BOM", TableProperties],
];
const shortcuts = [
  ["Find component or net", "/"],
  ["Select", "V"],
  ["Pan", "H"],
  ["Measure", "M"],
  ["Fit to screen", "F"],
  ["Zoom", "+  −"],
  ["Flip board", "B"],
  ["Toggle grid", "G"],
  ["Toggle panel", "L"],
  ["Clear selection", "Esc"],
];
function App() {
  const [docs, setDocs] = useState(examples),
    [board, setBoard] = useState(demo),
    [sch, setSch] = useState(examples[1]),
    [view, setView] = useState("PCB");
  const [sidebar, setSide] = useState(window.innerWidth > 900),
    [tab, setTab] = useState("Layers"),
    [menu, open] = useState(""),
    [busy, setBusy] = useState(false),
    [error, alert] = useState("");
  const [hidden, setHidden] = useState(defaultSet(demo)),
    [grid, setGrid] = useState(true),
    [flip, setFlip] = useState(false),
    [full, setFull] = useState(false);
  const [selection, select] = useState(null),
    [focus, locate] = useState(null),
    [pose, setPose] = useState(initial),
    [tool, setTool] = useState("select"),
    [measure, setMeasure] = useState([]),
    [unit, setUnit] = useState("mm");
  const coords = useRef(),
    inputRef = useRef(),
    picker = useRef(),
    loader = useRef();
  const doc = view === "Schematic" ? sch : board || sch,
    mode3 = view === "3D",
    bom = view === "BOM",
    layout = view === "PCB";
  const can = (v) => !!(v === "Schematic" ? sch : v === "BOM" ? doc : board);
  const chooseTool = (t) => {
    setTool(t);
    setMeasure([]);
  };
  function fit() {
    setPose({ ...initial });
    locate(null);
  }
  function zoom(k) {
    setPose((p) => {
      let zoom = Math.min(100, Math.max(0.08, p.zoom * k));
      return {
        ...p,
        zoom,
        dx: (p.dx * zoom) / p.zoom,
        dy: (p.dy * zoom) / p.zoom,
      };
    });
  }
  function choose(s) {
    select(s);
    if (s?.type === "ref") {
      locate({ ...s });
    }
    if (s?.type === "net") fit();
    if (window.innerWidth <= 900) setSide(false);
  }
  function changeView(v, d, s) {
    open("");
    setView(v);
    fit();
    chooseTool("select");
    if (d !== doc || v === "3D" || mode3) {
      setHidden(defaultSet(d));
      setFlip(false);
    }
    if (v === "Schematic" && tab === "Layers") setTab("Components");
    if (s?.type === "ref" && v !== "BOM") locate({ ...s });
    if (window.innerWidth <= 900) setSide(false);
  }
  function go(v, s = selection) {
    if (!can(v)) return;
    let dest = v === "Schematic" ? sch : board || sch;
    if (v === "Schematic" && s) {
      const match = docs.find(
        (d) =>
          d.schematic &&
          (s.type === "ref"
            ? d.parts.some((p) => p.ref === s.key)
            : d.nets.includes(s.key)),
      );
      if (match) {
        dest = match;
        setSch(match);
      }
    }
    if (
      s &&
      v !== "BOM" &&
      !(s.type === "ref"
        ? dest.parts.some((p) => p.ref === s.key)
        : dest.nets.includes(s.key))
    ) {
      select(null);
      s = null;
    }
    changeView(v, dest, s);
  }
  function switchDoc(d, all = docs) {
    setDocs(all);
    select(null);
    let other = all.filter((x) => x.schematic !== d.schematic);
    let pair =
      other.find(
        (x) =>
          x.name.replace(/\.[^.]+$/, "") === d.name.replace(/\.[^.]+$/, ""),
      ) || other[0];
    setBoard(d.schematic ? pair : d);
    setSch(d.schematic ? d : pair);
    setTab("Layers");
    changeView(d.schematic ? "Schematic" : "PCB", d, null);
    setHidden(defaultSet(d));
    setFlip(false);
  }
  function toggleFlip() {
    const next = !flip;
    setFlip(next);
    setPose((p) => ({ ...p, dx: -p.dx }));
    const h = new Set(hidden);
    for (let l of doc.layers.filter((s) => s.startsWith("F."))) {
      let o = "B." + l.slice(2);
      if (!doc.layers.includes(o)) continue;
      const a = h.has(l),
        b = h.has(o);
      if (a !== b) {
        h.add(a ? o : l);
        h.delete(a ? l : o);
      }
    }
    setHidden(h);
  }
  async function load(files) {
    if (!files?.length) return;
    loader.current?.terminate();
    open("");
    alert("");
    setBusy(true);
    const worker = new ImportWorker();
    loader.current = worker;
    const end = (err) => {
      if (loader.current !== worker) return;
      worker.terminate();
      setBusy(false);
      if (err) alert(err);
    };
    worker.onmessage = ({ data }) => {
      end(data.error);
      if (data.docs)
        switchDoc(
          data.docs.find((d) => !d.schematic) || data.docs[0],
          data.docs,
        );
    };
    worker.onerror = () =>
      end("Could not read this project. Try opening a single design file.");
    try {
      if ([...files].reduce((sum, f) => sum + f.size, 0) > 100 * 1024 * 1024)
        throw Error("Choose up to 100 MB of files.");
      let entries = await Promise.all(
        [...files].map(async (f) => ({
          name: f.name,
          bytes: new Uint8Array(await f.arrayBuffer()),
        })),
      );
      worker.postMessage(
        entries,
        entries.map((e) => e.bytes.buffer),
      );
    } catch (e) {
      end(e.message);
    }
  }
  function expand() {
    if (document.fullscreenElement) document.exitFullscreen();
    else if (full) setFull(false);
    else if (document.documentElement.requestFullscreen)
      document.documentElement.requestFullscreen().catch(() => setFull(true));
    else setFull(true);
  }
  useEffect(() => {
    function key(e) {
      if (e.target.tagName === "INPUT" || e.ctrlKey || e.altKey || e.metaKey)
        return;
      const k = e.key.toLowerCase();
      if (k === "escape") {
        open("");
        alert("");
        select(null);
        chooseTool("select");
        if (!document.fullscreenElement) setFull(false);
        return;
      }
      if (menu || bom) return;
      if (k === "/") {
        e.preventDefault();
        inputRef.current?.focus();
      }
      if (k === "f") fit();
      if (k === "+" || k === "=") zoom(1.25);
      if (k === "-") zoom(0.8);
      if (k === "b" && !doc.schematic) toggleFlip();
      if (k === "g" && !mode3) setGrid((g) => !g);
      if (k === "l") setSide((s) => !s);
      if (k === "m" && !mode3) chooseTool("measure");
      if (k === "v" || k === "h") chooseTool(k === "v" ? "select" : "pan");
    }
    function fullscreen() {
      setFull(!!document.fullscreenElement);
    }
    window.addEventListener("keydown", key);
    document.addEventListener("fullscreenchange", fullscreen);
    return () => {
      window.removeEventListener("keydown", key);
      document.removeEventListener("fullscreenchange", fullscreen);
    };
  });
  return (
    <div
      className={"app " + (full ? "full " : "") + (sidebar ? "panel" : "")}
      onDragOver={(e) => {
        e.preventDefault();
        if (e.dataTransfer.types.includes("Files")) open("drop");
      }}
      onDragLeave={(e) => {
        if (!e.relatedTarget && menu === "drop") open("");
      }}
      onDrop={(e) => {
        e.preventDefault();
        load(e.dataTransfer.files);
      }}
    >
      <header>
        <div className="left">
          <div className="brand">
            <img src={logo} alt="" />
            <span>Traceview</span>
          </div>
          <div className="divider" />
          <button
            className="project"
            onClick={() => open("project")}
            title="Project files"
          >
            <span>{doc.name.replace(/\.kicad_(pcb|sch)$/i, "")}</span>
            {docs === examples && <small>Demo</small>}
            <ChevronDown />
          </button>
          {menu === "project" && (
            <div className="menu files">
              <h4>Project files</h4>
              {docs.map((d, i) => (
                <button key={i} onClick={() => switchDoc(d)}>
                  {d.schematic ? <Workflow /> : <CircuitBoard />}
                  {d.name}
                  {doc === d && <Check />}
                </button>
              ))}
              {docs !== examples && (
                <button onClick={() => switchDoc(demo, examples)}>
                  <RefreshCcw />
                  Load demo project
                </button>
              )}
            </div>
          )}
        </div>
        <nav>
          {tabs.map(([name, I]) => (
            <button
              key={name}
              className={view === name ? "tab active" : "tab"}
              disabled={!can(name)}
              title={
                can(name)
                  ? name
                  : "Open the corresponding KiCad file to enable this view"
              }
              onClick={() => go(name)}
            >
              <I />
              {name}
              {name === "3D" && <span>View</span>}
            </button>
          ))}
        </nav>
        <div className="right">
          <Icon
            icon={CircleHelp}
            title="Viewer help"
            onClick={() => open("help")}
          />
          <div className="divider" />
          <button className="primary" onClick={() => picker.current.click()}>
            <FolderOpen />
            Open files
          </button>
        </div>
        <input
          type="file"
          multiple
          hidden
          ref={picker}
          accept=".kicad_pcb,.kicad_sch,.zip"
          onChange={(e) => {
            load(e.target.files);
            e.target.value = "";
          }}
        />
      </header>
      <main>
        {bom ? (
          <Bom {...{ doc, selection, select, go, can }} />
        ) : (
          <>
            {sidebar && (
              <Sidebar
                {...{ doc, choose, selection, hidden, setHidden, tab, setTab }}
                close={() => setSide(false)}
              />
            )}
            {sidebar && (
              <div className="mobile shade" onClick={() => setSide(false)} />
            )}
            <div className="workspace">
              {mode3 ? (
                <Suspense
                  fallback={<div className="hint">Building 3D view…</div>}
                >
                  <Three
                    {...{
                      doc,
                      hidden,
                      selection,
                      pose,
                      setPose,
                      flip,
                      tool,
                      select,
                      go,
                    }}
                  />
                </Suspense>
              ) : (
                <Plan
                  {...{
                    doc,
                    hidden,
                    selection,
                    grid,
                    flip,
                    pose,
                    setPose,
                    measure,
                    setMeasure,
                    tool,
                    unit,
                    coords,
                    focus,
                  }}
                  onSelect={select}
                />
              )}
              <div className="top">
                <div className="row">
                  <Icon
                    icon={PanelLeft}
                    title="Toggle panel (L)"
                    className="boxed"
                    onClick={() => setSide(!sidebar)}
                  />
                  <Finder key={view} {...{ doc, choose, inputRef }} />
                </div>
                <div className="row">
                  {!doc.schematic && (
                    <button
                      className="boxed side"
                      title="Flip board (B)"
                      onClick={toggleFlip}
                    >
                      <FlipHorizontal2 />
                      {flip ? "Back" : "Front"}
                    </button>
                  )}
                  <div className="boxed row">
                    {!mode3 && (
                      <Icon
                        icon={Grid2x2}
                        title="Toggle grid (G)"
                        active={grid}
                        onClick={() => setGrid(!grid)}
                      />
                    )}
                    <Icon
                      icon={full ? Minimize : Maximize}
                      title={full ? "Exit full screen" : "Full screen"}
                      onClick={expand}
                    />
                  </div>
                </div>
              </div>
              {selection && (
                <Inspector
                  {...{ doc, selection, select, locate, view, go, can, board }}
                />
              )}
              <div className="floating tools">
                <Icon
                  icon={mode3 ? Rotate3d : MousePointer2}
                  title={mode3 ? "Orbit" : "Select (V)"}
                  active={tool === "select"}
                  onClick={() => chooseTool("select")}
                />
                <Icon
                  icon={Hand}
                  title="Pan (H)"
                  active={tool === "pan"}
                  onClick={() => chooseTool("pan")}
                />
                {!mode3 && (
                  <Icon
                    icon={Ruler}
                    title="Measure (M)"
                    active={tool === "measure"}
                    onClick={() => chooseTool("measure")}
                  />
                )}
                <div className="divider" />
                <Icon
                  icon={Minus}
                  title="Zoom out (-)"
                  onClick={() => zoom(0.8)}
                />
                <button className="percent" title="Reset view" onClick={fit}>
                  {Math.round(pose.zoom * 100)}%
                </button>
                <Icon
                  icon={Plus}
                  title="Zoom in (+)"
                  onClick={() => zoom(1.25)}
                />
                <div className="divider" />
                <Icon icon={Scan} title="Fit to screen (F)" onClick={fit} />
              </div>
            </div>
          </>
        )}
      </main>
      <footer>
        <span className="ready">
          <i />
          {busy ? "Reading files…" : "Ready"}
        </span>
        <div className="divider" />
        <span>
          <SquareDashed />
          {+units(doc.box.w, unit)} × {+units(doc.box.h, unit)} {unit}
        </span>
        {!doc.schematic && (
          <span>
            <Layers />
            {doc.copper.length} layers
          </span>
        )}
        <span>
          <Microchip />
          {doc.parts.length} components
        </span>
        <span>
          <Waypoints />
          {doc.nets.length} nets
        </span>
        <div className="grow" />
        {!mode3 && !bom && (
          <span className="coords" ref={coords}>
            X 0.00 Y 0.00
          </span>
        )}
        <button title="Change units" onClick={() => open("unit")}>
          {unit}
          <ChevronDown />
        </button>
        {menu === "unit" && (
          <div className="menu units">
            {["mm", "mil"].map((u) => (
              <button
                key={u}
                onClick={() => {
                  setUnit(u);
                  open("");
                  if (coords.current)
                    coords.current.textContent = "X  0.00     Y  0.00";
                }}
              >
                {u}
                {unit === u && <Check />}
              </button>
            ))}
          </div>
        )}
      </footer>
      {menu && <div className="shade" onClick={() => open("")} />}
      {(menu === "help" || menu === "drop" || error) && (
        <div className={"dialog menu " + menu}>
          <Icon
            title="Close"
            icon={X}
            onClick={() => {
              alert("");
              open("");
            }}
          />
          {error ? (
            <>
              <h2>Unable to open project</h2>
              <p>{error}</p>
            </>
          ) : (
            <>
              <h2>
                {menu === "drop"
                  ? "Drop design files here"
                  : "Traceview for KiCad"}
              </h2>
              <p>
                Open or drop .kicad_pcb and .kicad_sch files together, or choose
                a project ZIP. Use modern KiCad formats (6+).
              </p>
              <p className="privacy">
                <ShieldCheck />
                Files stay in this browser tab.
              </p>
              {menu === "help" && (
                <>
                  <p>
                    Scroll to zoom and drag to pan. Click a component or track
                    to inspect it across views. Shift-click a layer to isolate
                    it. Drag in 3D to orbit the board.
                  </p>
                  <p>
                    3D bodies are estimates from footprints. The demo
                    illustrates connections and is for viewing only.
                  </p>
                  <h4>Keyboard shortcuts</h4>
                  <div className="keys">
                    {shortcuts.map(([label, key]) => (
                      <div key={key}>
                        {label}
                        <kbd>{key}</kbd>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")).render(<App />);
