import React, { useState, useEffect, useRef, Suspense, lazy } from "react";
import { createRoot } from "react-dom/client";
import {
  CircuitBoard,
  Box,
  TableProperties,
  Workflow,
  FolderOpen,
  FolderUp,
  FileArchive,
  Files,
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
import { selectedFiles, droppedFiles } from "./project-files.js";
import { linkedUrls, linkedFiles } from "./linked-files.js";
import ImportWorker from "./import-worker.js?worker&inline";
import logo from "./mark.svg?inline";
import { sample, diagram } from "./demo";
import { defaultSet } from "./draw";
import { Icon, Sidebar, Inspector, Finder, Bom } from "./panels";
import { Plan, initial, units } from "./Plan";
document.querySelector('link[rel="icon"]').href = logo;
const Three = lazy(() => import("./Three"));
// The demo is only built when someone asks for it.
let examples;
function loadExamples() {
  if (!examples) {
    const demo = sample();
    examples = [demo, diagram(demo)];
  }
  return examples;
}
const links = linkedUrls(window.location.search);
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
  const [docs, setDocs] = useState([]),
    [board, setBoard] = useState(null),
    [sch, setSch] = useState(null),
    [view, setView] = useState("PCB");
  const [sidebar, setSide] = useState(window.innerWidth > 900),
    [tab, setTab] = useState("Layers"),
    [opened, open] = useState(""),
    [busy, setBusy] = useState(links.length > 0),
    [error, alert] = useState("");
  const [hidden, setHidden] = useState(new Set()),
    [grid, setGrid] = useState(true),
    [flip, setFlip] = useState(false),
    [full, setFull] = useState(false);
  const [selection, select] = useState(null),
    [focus, locate] = useState(null),
    [pose, setPose] = useState(initial),
    [tool, setTool] = useState("select"),
    [measure, setMeasure] = useState([]),
    [unit, setUnit] = useState("mm");
  const [projects, setProjects] = useState([]),
    [warnings, setWarnings] = useState([]),
    [projectName, setProjectName] = useState("");
  const [trail, setTrail] = useState([]);
  const previous = trail.at(-1);
  const parent = docParent();
  function docParent() {
    if (view !== "Schematic" || !sch?.path) return null;
    return (
      previous?.doc ||
      docs.find(
        (d) => d !== sch && d.blocks?.some((b) => b.target === sch.path),
      )
    );
  }
  const folder = useRef(),
    zipPicker = useRef();
  const coords = useRef(),
    inputRef = useRef(),
    picker = useRef(),
    loader = useRef();
  const doc = view === "Schematic" ? sch : board || sch,
    // With no design to show, ask for one until something is opened.
    menu = opened || (doc || busy ? "" : "start"),
    mode3 = view === "3D",
    bom = view === "BOM",
    layout = view === "PCB";
  const sheets = docs.filter((d) => d.schematic).length,
    boards = docs.length - sheets;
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
    if (s?.type === "sheet") {
      select(null);
      s = null;
    }
    let dest = v === "Schematic" ? sch : board || sch;
    if (v === "Schematic" && s) {
      const match = [sch, ...docs].find(
        (d) =>
          d.schematic &&
          (s.type === "ref"
            ? d.parts.some((p) => p.ref === s.key)
            : d.nets.includes(s.key)),
      );
      if (match) {
        dest = match;
        if (match !== sch) setTrail([]);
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
  function enterSheet(block) {
    const child =
      block.target && docs.find((d) => d.schematic && d.path === block.target);
    if (!child) {
      alert(
        "Cannot open " +
          block.file +
          ". Choose a project folder or ZIP containing this sheet.",
      );
      open("import");
      return;
    }
    if (child === doc) return;
    switchDoc(child, docs, [...trail, { doc, pose, hidden, tab, block }]);
  }
  function parentSheet() {
    if (!parent) return;
    switchDoc(parent, docs, trail.slice(0, -1));
    if (previous) {
      setPose(previous.pose);
      setHidden(previous.hidden);
      setTab(previous.tab);
      if (selection?.type !== "net")
        select({ type: "sheet", block: previous.block });
    }
  }
  function switchDoc(d, all = docs, history = []) {
    setTrail(history);
    if (all === examples) {
      setProjectName("");
      setWarnings([]);
    }
    setDocs(all);
    const retained =
      all === docs &&
      selection?.type === "net" &&
      d.nets.includes(selection.key)
        ? selection
        : null;
    select(retained);
    let other = all.filter((x) => x.schematic !== d.schematic);
    let pair =
      (d.pair && other.find((x) => x.path === d.pair)) ||
      other.find(
        (x) =>
          x.name.replace(/\.[^.]+$/, "") === d.name.replace(/\.[^.]+$/, ""),
      ) ||
      other[0];
    setBoard(d.schematic ? pair : d);
    setSch(d.schematic ? d : pair);
    setTab("Layers");
    changeView(d.schematic ? "Schematic" : "PCB", d, retained);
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
  function cancelImport() {
    loader.current?.terminate();
    loader.current = null;
    setBusy(false);
    setProjects([]);
  }
  function showDemo() {
    alert("");
    const all = loadExamples();
    switchDoc(all[0], all);
  }
  function closeMenu() {
    if (menu === "start") return;
    if (menu === "choose") cancelImport();
    open("");
    alert("");
  }
  async function load(selection, linked = false) {
    cancelImport();
    open("");
    alert("");
    setBusy(true);
    const worker = new ImportWorker();
    loader.current = worker;
    const end = (err) => {
      if (loader.current !== worker) return;
      cancelImport();
      if (err) {
        alert(err);
        open(linked ? "" : "import");
      }
    };
    worker.onmessage = ({ data }) => {
      if (loader.current !== worker) return;
      if (data.projects) {
        setBusy(false);
        setProjects(data.projects);
        open("choose");
        return;
      }
      end(data.error);
      if (data.docs) {
        setProjectName(data.project);
        setWarnings(data.warnings);
        switchDoc(data.docs[0], data.docs);
        if (data.warnings.length) open("project");
      }
    };
    worker.onerror = () =>
      end(
        "Could not read this project. Check the files or try a smaller folder.",
      );
    try {
      const files = await selection;
      if (loader.current !== worker) return;
      if (files.reduce((sum, f) => sum + f.file.size, 0) > 100 * 1024 * 1024)
        throw Error("Choose up to 100 MB of KiCad files or ZIP archives.");
      const entries = await Promise.all(
        files.map(async ({ name, file }) => ({
          name,
          bytes: new Uint8Array(await file.arrayBuffer()),
        })),
      );
      if (loader.current === worker)
        worker.postMessage(
          { files: entries },
          entries.map((e) => e.bytes.buffer),
        );
    } catch (e) {
      end(e.message);
    }
  }
  function picked(e) {
    if (e.target.files.length) load(selectedFiles(e.target.files));
    e.target.value = "";
  }
  function expand() {
    if (document.fullscreenElement) document.exitFullscreen();
    else if (full) setFull(false);
    else if (document.documentElement.requestFullscreen)
      document.documentElement.requestFullscreen().catch(() => setFull(true));
    else setFull(true);
  }
  useEffect(() => {
    if (links.length) load(linkedFiles(links, document.baseURI), true);
  }, []);
  useEffect(() => {
    function key(e) {
      if (e.target.tagName === "INPUT" || e.ctrlKey || e.altKey || e.metaKey)
        return;
      const k = e.key.toLowerCase();
      if (k === "escape") {
        closeMenu();
        select(null);
        chooseTool("select");
        if (!document.fullscreenElement) setFull(false);
        return;
      }
      if (menu || bom || !doc) return;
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
      className={
        "app " +
        (full ? "full " : "") +
        (doc ? "" : "empty ") +
        (sidebar ? "panel" : "")
      }
      onDragOver={(e) => {
        e.preventDefault();
        if (e.dataTransfer.types.includes("Files") && menu !== "drop") {
          if (menu === "choose") cancelImport();
          alert("");
          open("drop");
        }
      }}
      onDragLeave={(e) => {
        if (!e.relatedTarget && menu === "drop") open("");
      }}
      onDrop={(e) => {
        e.preventDefault();
        load(droppedFiles(e.dataTransfer));
      }}
    >
      <header>
        <div className="left">
          <div className="brand">
            <img src={logo} alt="" />
            <span>KiViewer</span>
          </div>
          <div className="divider" />
          {doc && (
            <button
              className="project"
              onClick={() => open("project")}
              title="Project files"
            >
              <span>{doc.name.replace(/\.kicad_(pcb|sch)$/i, "")}</span>
              {docs === examples && <small>Demo</small>}
              <ChevronDown />
            </button>
          )}
          {menu === "project" && (
            <div className="menu files">
              <h4>{projectName || "Project files"}</h4>
              {docs !== examples && (
                <p className="project-summary">
                  {boards} {boards === 1 ? "board" : "boards"} · {sheets}{" "}
                  {sheets === 1 ? "schematic sheet" : "schematic sheets"}
                </p>
              )}
              {warnings.length > 0 && (
                <div className="warnings">
                  {warnings.map((w, i) => (
                    <p key={i}>{w}</p>
                  ))}
                </div>
              )}
              {docs.map((d, i) => (
                <button
                  key={i}
                  title={d.path || d.name}
                  style={{ paddingLeft: 10 + Math.min(5, d.depth || 0) * 13 }}
                  onClick={() => switchDoc(d)}
                >
                  {d.schematic ? <Workflow /> : <CircuitBoard />}
                  <span>{d.displayPath || d.name}</span>
                  {doc === d && <Check />}
                </button>
              ))}
              {docs !== examples && (
                <button onClick={showDemo}>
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
          <button
            className="primary"
            onClick={() => {
              alert("");
              open("import");
            }}
          >
            <FolderOpen />
            Open project
          </button>
        </div>
        <input
          type="file"
          multiple
          hidden
          ref={picker}
          aria-label="KiCad files"
          accept=".kicad_pro,.kicad_pcb,.kicad_sch,.zip"
          onChange={picked}
        />
        <input
          type="file"
          hidden
          ref={folder}
          aria-label="Project folder"
          webkitdirectory=""
          multiple
          onChange={picked}
        />
        <input
          type="file"
          hidden
          ref={zipPicker}
          aria-label="Project ZIP"
          accept=".zip"
          onChange={picked}
        />
      </header>
      <main>
        {!doc ? (
          busy && (
            <div className="loading" role="status">
              Loading design…
            </div>
          )
        ) : bom ? (
          <Bom
            {...{ selection, select, go, can }}
            doc={board || { ...doc, parts: docs.flatMap((d) => d.parts) }}
          />
        ) : (
          <>
            {sidebar && (
              <Sidebar
                onEnterSheet={enterSheet}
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
                  onEnterSheet={enterSheet}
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
                  {parent && (
                    <button
                      className="boxed parent-sheet"
                      aria-label="Parent sheet"
                      title={"Return to " + parent.name}
                      onClick={parentSheet}
                    >
                      <FolderUp />
                      <span>Parent sheet</span>
                    </button>
                  )}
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
              {selection && selection.type !== "sheet" && (
                <Inspector
                  docs={docs}
                  switchDoc={switchDoc}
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
      {doc && (
        <footer>
          <span className="ready">
            <i />
            {busy ? "Reading project…" : "Ready"}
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
      )}
      {menu && <div className="shade" onClick={closeMenu} />}
      {menu === "start" && (
        <div
          role="dialog"
          aria-label="Open a design"
          className="dialog menu importer"
        >
          <h2>Open a design from a URL</h2>
          {error ? (
            <p className="warning" role="alert">
              {error}
            </p>
          ) : (
            <p>
              Paste a link to a .kicad_pro, .kicad_pcb, .kicad_sch or .zip file.
              GitHub file pages work too.
            </p>
          )}
          {/* Submitting reloads the viewer with ?url=, so the address can be shared. */}
          <form className="link-form">
            <input
              type="url"
              name="url"
              required
              aria-label="Design URL"
              placeholder="https://github.com/…/board.kicad_pro"
              defaultValue={links[0]}
            />
            <button className="primary">Open</button>
          </form>
          <p className="or">or</p>
          <button className="import-option" onClick={showDemo}>
            <CircuitBoard />
            <span>
              Try demo project
              <small>Explore the viewer with a sample board</small>
            </span>
          </button>
          <button
            className="import-option"
            onClick={() => {
              alert("");
              open("import");
            }}
          >
            <FolderOpen />
            <span>
              Open from this computer
              <small>Choose a project folder, ZIP or files</small>
            </span>
          </button>
        </div>
      )}
      {(menu === "import" || menu === "choose") && (
        <div
          role="dialog"
          aria-label="Open KiCad project"
          className="dialog menu importer"
        >
          <Icon title="Close" icon={X} onClick={closeMenu} />
          {menu === "choose" ? (
            <>
              <h2>Choose a project</h2>
              <p>Multiple KiCad projects were found.</p>
              {projects.map((path) => (
                <button
                  className="import-option"
                  key={path}
                  onClick={() => {
                    setBusy(true);
                    open("");
                    loader.current.postMessage({ project: path });
                  }}
                >
                  <FolderOpen />
                  <span>{path}</span>
                </button>
              ))}
            </>
          ) : (
            <>
              <h2>Open KiCad project</h2>
              {error ? (
                <p className="warning" role="alert">
                  {error}
                </p>
              ) : (
                <p>
                  Drop a project folder or ZIP here, or choose an option below.
                </p>
              )}
              <button
                className="import-option"
                onClick={() => folder.current.click()}
              >
                <FolderOpen />
                <span>
                  Choose project folder
                  <small>Load the board and schematic sheets together</small>
                </span>
              </button>
              <button
                className="import-option"
                onClick={() => zipPicker.current.click()}
              >
                <FileArchive />
                <span>
                  Open project ZIP
                  <small>Use a zipped KiCad project directory</small>
                </span>
              </button>
              <button
                className="import-option"
                onClick={() => picker.current.click()}
              >
                <Files />
                <span>
                  Open files
                  <small>Choose individual boards or schematics</small>
                </span>
              </button>
              <p className="privacy">
                <ShieldCheck />
                Files stay in this browser tab.
              </p>
            </>
          )}
        </div>
      )}
      {(menu === "help" || menu === "drop") && (
        <div className={"dialog menu " + menu}>
          <Icon
            title="Close"
            icon={X}
            onClick={() => {
              alert("");
              open("");
            }}
          />
          <h2>
            {menu === "drop" ? "Drop a project here" : "KiViewer for KiCad"}
          </h2>
          <p>
            Choose the folder containing your .kicad_pro file, or drop the
            folder or a project ZIP here. Use the project menu to switch sheets.
            KiCad 6+ files are supported.
          </p>
          <p className="privacy">
            <ShieldCheck />
            Files stay in this browser tab.
          </p>
          {menu === "help" && (
            <>
              <p>
                Click a sheet block to highlight it. Double-click to open it.
                Use Parent sheet to return. Scroll to zoom and drag to pan.
                Click a component, wire or track to inspect it across views.
                Shift-click a layer to isolate it. Drag in 3D to orbit the
                board.
              </p>
              <p>
                3D bodies are estimates from footprints. The demo illustrates
                connections and is for viewing only.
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
        </div>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")).render(<App />);
