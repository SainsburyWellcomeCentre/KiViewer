import React, { useState, useEffect } from "react";
import {
  X,
  Search,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  RotateCcw,
  Microchip,
  Waypoints,
  Workflow,
  CircuitBoard,
  Focus,
  Download,
} from "lucide-react";
import { color, defaultSet } from "./draw";
import { sort } from "./model";
export function Icon({ icon: I, title, active, className = "", ...props }) {
  return (
    <button
      aria-label={title}
      title={title}
      className={"icon " + className + (active ? " active" : "")}
      {...props}
    >
      <I />
    </button>
  );
}
export function Filter({
  value,
  onChange,
  hint = "Search",
  inputRef,
  keys,
  ...props
}) {
  return (
    <label className="search">
      <Search />
      <input
        {...props}
        ref={inputRef}
        placeholder={hint}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      {value ? (
        <Icon title="Clear search" icon={X} onClick={() => onChange("")} />
      ) : (
        keys && <kbd>/</kbd>
      )}
    </label>
  );
}
export const matches = (s, q) =>
  s?.toLowerCase().includes(q.trim().toLowerCase());
export const partsFor = (parts, q) =>
  parts.filter((p) => [p.ref, p.value, p.footprint].some((s) => matches(s, q)));
function Result({ part, net, choose, selected }) {
  const s = net ? { type: "net", key: net } : { type: "ref", key: part.ref };
  return (
    <button
      className={"result " + (selected === s.key ? "picked" : "")}
      onClick={() => choose(s)}
    >
      {net ? <Waypoints /> : <Microchip />}
      <strong>{s.key}</strong>
      {part && <span>{part.value}</span>}
    </button>
  );
}
export function Finder({ doc, choose, inputRef }) {
  let [q, setQ] = useState(""),
    [open, toggle] = useState(false);
  let parts = partsFor(doc.parts, q).slice(0, 10),
    nets = doc.nets.filter((n) => matches(n, q)).slice(0, 10);
  function select(s) {
    choose(s);
    toggle(false);
    setQ("");
    inputRef.current.blur();
  }
  return (
    <div
      className="finder"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) toggle(false);
      }}
    >
      <Filter
        hint="Find component or net"
        value={q}
        onChange={(v) => {
          setQ(v);
          toggle(true);
        }}
        keys
        inputRef={inputRef}
        onFocus={() => toggle(true)}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            toggle(false);
            e.target.blur();
          }
          if (e.key === "Enter") {
            let p = parts[0],
              net = nets.find((n) => n.toLowerCase() === q.toLowerCase());
            if (p || nets.length)
              select(
                net || !p
                  ? { type: "net", key: net || nets[0] }
                  : { type: "ref", key: p.ref },
              );
          }
        }}
      />
      {open && (
        <div className="menu results">
          {parts.length > 0 && <h4>Components</h4>}
          {parts.map((p, i) => (
            <Result key={i} part={p} choose={select} />
          ))}
          {nets.length > 0 && <h4>Nets</h4>}
          {nets.map((n) => (
            <Result net={n} key={n} choose={select} />
          ))}
          {!parts.length && !nets.length && <p>No matches found</p>}
        </div>
      )}
    </div>
  );
}
const human = {
  "F.Cu": "Front Copper",
  "B.Cu": "Back Copper",
  "In1.Cu": "Inner Copper 1",
  "In2.Cu": "Inner Copper 2",
  "F.SilkS": "Front Silkscreen",
  "B.SilkS": "Back Silkscreen",
  "Edge.Cuts": "Board Outline",
  "F.Mask": "Front Mask",
  "B.Mask": "Back Mask",
  "F.Fab": "Front Fabrication",
  "B.Fab": "Back Fabrication",
  Packages: "Component Bodies",
  Zones: "Copper Zones",
};
function Group({ title, children }) {
  let [open, set] = useState(true);
  return (
    <section>
      <button className="group" onClick={() => set(!open)} aria-expanded={open}>
        {open ? <ChevronDown /> : <ChevronRight />}
        {title}
      </button>
      {open && children}
    </section>
  );
}
function LayerPanel({ doc, hidden, setHidden }) {
  let layers = [...doc.layers];
  if (doc.items.some((i) => i.reference)) layers.push("References");
  if (doc.items.some((i) => i.zone)) layers.push("Zones");

  let objects = ["Pads", "Vias", "Packages", "Zones", "References"].filter(
    (l) => layers.includes(l),
  );
  let copper = [
    ...new Set([...doc.copper, ...layers.filter((l) => l.endsWith(".Cu"))]),
  ].filter((l) => layers.includes(l));
  let technical = layers
    .filter((l) => !objects.includes(l) && !copper.includes(l))
    .sort(sort);
  if (!doc.schematic) technical.sort((a, b) => rank(a) - rank(b));
  function rank(a) {
    let k = ["F.SilkS", "B.SilkS", "F.Mask", "B.Mask", "Edge.Cuts"].indexOf(a);
    return k < 0 ? 6 : k;
  }
  const groups = doc.schematic
    ? [["Schematic", layers]]
    : [
        ["Copper", copper],
        ["Technical", technical],
        ["Objects", objects],
      ];
  return (
    <>
      <div className="visibility">
        <span>Visibility</span>
        <button onClick={() => setHidden(new Set())}>All</button>
        <button onClick={() => setHidden(new Set(layers))}>None</button>
        <Icon
          title="Reset visibility"
          icon={RotateCcw}
          onClick={() => setHidden(defaultSet(doc))}
        />
      </div>
      {groups.map(
        ([name, list]) =>
          list.length > 0 && (
            <Group key={name} title={name}>
              {list.map((l) => {
                let off = hidden.has(l);
                return (
                  <button
                    className={"layer " + (off ? "off" : "")}
                    key={l}
                    title={l + " · Shift-click to isolate"}
                    aria-pressed={!off}
                    onClick={(e) => {
                      let next = new Set(hidden);
                      if (off) next.delete(l);
                      else next.add(l);
                      setHidden(
                        e.shiftKey
                          ? new Set(layers.filter((a) => a !== l))
                          : next,
                      );
                    }}
                  >
                    <i style={{ background: color(l) }} />
                    {human[l] || l}
                    {off ? <EyeOff /> : <Eye />}
                  </button>
                );
              })}
            </Group>
          ),
      )}
    </>
  );
}
// Name sheets as their parent does, so they match the blocks on the drawing.
function sheetName(doc, docs) {
  for (const d of docs) {
    const block = d.blocks?.find((b) => b.target && b.target === doc.path);
    if (block) return block.title;
  }
  return doc.name.replace(/\.kicad_(pcb|sch)$/i, "");
}
function Sheets({ doc, docs, switchDoc, selection, warnings, projectName }) {
  const marked = selection?.type === "sheet" && selection.block.target;
  return (
    <div className="sheets">
      <Group title={projectName || "Project"}>
        {docs.map((d, i) => (
          <button
            key={i}
            className={
              "result" +
              (d === doc ? " picked" : "") +
              (marked && d.path === marked ? " marked" : "")
            }
            aria-current={d === doc ? "page" : undefined}
            title={d.displayPath || d.name}
            style={{ paddingLeft: 10 + Math.min(5, d.depth || 0) * 14 }}
            onClick={() => switchDoc(d)}
          >
            {d.schematic ? <Workflow /> : <CircuitBoard />}
            <strong>{sheetName(d, docs)}</strong>
            {!d.schematic && <small>PCB</small>}
          </button>
        ))}
        {warnings.length > 0 && (
          <div className="warnings">
            {warnings.map((w, i) => (
              <p key={i}>{w}</p>
            ))}
          </div>
        )}
      </Group>
    </div>
  );
}
export function Sidebar({
  doc,
  docs,
  switchDoc,
  warnings,
  projectName,
  hidden,
  setHidden,
  choose,
  selection,
  tab,
  setTab,
  close,
}) {
  let [q, change] = useState("");
  useEffect(() => change(""), [tab, doc]);
  let parts = tab === "Components",
    list = parts
      ? partsFor(doc.parts, q)
      : doc.nets.filter((n) => matches(n, q));
  return (
    <aside>
      <Sheets {...{ doc, docs, switchDoc, selection, warnings, projectName }} />
      <div className="tabs">
        {["Layers", "Components", "Nets"].map((t) => (
          <button
            key={t}
            className={tab === t ? "tab active" : "tab"}
            onClick={() => setTab(t)}
          >
            {t}
          </button>
        ))}
        <Icon
          className="mobile"
          icon={X}
          title="Close sidebar"
          onClick={close}
        />
      </div>
      <div className="sidebody" key={tab}>
        {tab === "Layers" ? (
          <LayerPanel {...{ doc, hidden, setHidden }} />
        ) : (
          <div className="listing">
            <Filter
              value={q}
              onChange={change}
              hint={"Filter " + tab.toLowerCase()}
            />
            <h4>
              {list.length} {tab}
            </h4>
            {list.map((p, i) => (
              <Result
                part={parts ? p : null}
                net={parts ? null : p}
                key={i}
                selected={selection?.key}
                choose={choose}
              />
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}
function Properties({ part }) {
  const list = part.properties || [["Footprint", part.footprint]];
  return (
    <dl className="properties">
      {list
        .filter(([name, value]) => value && !/^(Reference|Value)$/.test(name))
        .map(([name, value]) => (
          <React.Fragment key={name}>
            <dt>{name}</dt>
            <dd>
              {/^https?:\/\//i.test(value) ? (
                <a href={value} target="_blank" rel="noopener noreferrer">
                  {value}
                </a>
              ) : (
                value
              )}
            </dd>
          </React.Fragment>
        ))}
    </dl>
  );
}
export function Inspector({
  doc,
  docs,
  switchDoc,
  selection: s,
  select,
  locate,
  view,
  can,
  go,
  board,
}) {
  let byRef = s.type === "ref",
    part = byRef ? doc.parts.find((p) => p.ref === s.key) : null;
  const source = byRef ? part : doc;
  const linkedSheets = byRef
    ? []
    : docs.filter(
        (d) =>
          d.schematic &&
          d !== doc &&
          d.nets.includes(s.key) &&
          (!board || !d.pair || d.pair === board.path),
      );
  const noBoardNet = !byRef && board && !board.nets.includes(s.key);
  let connections = byRef
    ? [...new Set(source?.pads.map((i) => i.net).filter(Boolean))]
    : [
        ...new Set(
          doc.parts
            .filter((p) => p.pads.some((i) => i.net === s.key))
            .map((p) => p.ref),
        ),
      ];
  return (
    <div className="inspector menu">
      <div className="inspectTop">
        {byRef ? <Microchip /> : <Waypoints />}
        <b>{s.key}</b>
        <Icon title="Clear selection" icon={X} onClick={() => select(null)} />
      </div>
      {part && (
        <>
          <h3>{part.value}</h3>
          <p>
            {part.side} · {source.pads.length} pins
          </p>
          <Properties part={part} />
        </>
      )}
      {noBoardNet && <p>No matching PCB net</p>}
      {linkedSheets.length > 0 && (
        <>
          <h4>Connected sheets</h4>
          <div className="chips">
            {linkedSheets.map((d) => (
              <button
                key={d.path || d.name}
                title={d.displayPath || d.name}
                onClick={() => switchDoc(d)}
              >
                {d.name.replace(/\.kicad_sch$/i, "")}
              </button>
            ))}
          </div>
        </>
      )}
      {connections.length > 0 && (
        <>
          <h4>
            {byRef ? "Nets" : "Components"} ({connections.length})
          </h4>
          <div className="chips">
            {connections.map((key) => (
              <button
                key={key}
                onClick={() => {
                  const s = { type: byRef ? "net" : "ref", key };
                  select(s);
                  if (!byRef) locate(s);
                }}
              >
                {key}
              </button>
            ))}
          </div>
        </>
      )}
      <div className="cross">
        {part && view !== "3D" && (
          <Icon
            title="Zoom to component"
            icon={Focus}
            onClick={() => locate({ ...s })}
          />
        )}
        {["PCB", "Schematic", "3D", "BOM"].map(
          (v) =>
            v !== view &&
            can(v) &&
            !noBoardNet && (
              <button key={v} onClick={() => go(v)}>
                {v}
              </button>
            ),
        )}
      </div>
    </div>
  );
}
export function Bom({ doc, go, can, selection, select }) {
  const [q, change] = useState(""),
    [grouped, group] = useState(true),
    [sortKey, setSort] = useState("ref"),
    [reverse, rev] = useState(false);
  let map = new Map();
  for (let p of partsFor(doc.parts, q)) {
    let key = JSON.stringify(grouped ? [p.value, p.footprint] : [p.ref]);
    if (!map.has(key)) map.set(key, { ...p, refs: [] });
    let row = map.get(key);
    if (!row.refs.includes(p.ref)) row.refs.push(p.ref);
    row.qty = row.refs.length;
  }
  let rows = [...map.values()].sort(
    (a, b) => sort(a[sortKey], b[sortKey]) * (reverse ? -1 : 1),
  );
  let fields = {
    ref: "References",
    value: "Value",
    footprint: "Footprint",
    qty: "Qty",
  };
  function download() {
    let csv = [
      Object.values(fields),
      ...rows.map((r) => [r.refs.join(", "), r.value, r.footprint, r.qty]),
    ]
      .map((line) =>
        line
          .map(
            (s) =>
              '"' +
              String(s ?? "")
                .replace(/^[=+@-]/, "'$&")
                .replaceAll('"', '""') +
              '"',
          )
          .join(","),
      )
      .join("\r\n");
    let a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = doc.name.split(".")[0] + "-BOM.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 500);
  }
  useEffect(() => {
    document.querySelector("tr.picked")?.scrollIntoView({ block: "center" });
  }, [selection]);
  return (
    <div className="bom">
      <div className="bomHeader">
        <h2>Bill of materials</h2>
        <Filter value={q} onChange={change} hint="Filter parts" />
        <label>
          <input
            type="checkbox"
            checked={grouped}
            onChange={(e) => group(e.target.checked)}
          />{" "}
          Group parts
        </label>
        <button className="boxed" onClick={download}>
          <Download />
          Export CSV
        </button>
      </div>
      <div className="table">
        <table>
          <thead>
            <tr>
              {Object.entries(fields).map(([k, v]) => (
                <th key={k}>
                  <button
                    onClick={() => {
                      setSort(k);
                      rev(k === sortKey ? !reverse : false);
                    }}
                  >
                    {v}
                    {sortKey === k && (
                      <ChevronDown
                        style={{ transform: reverse ? "rotate(180deg)" : "" }}
                      />
                    )}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr
                key={i}
                className={
                  r.refs.includes(selection?.key) ||
                  r.pads.some((p) => p.net && p.net === selection?.key)
                    ? "picked"
                    : ""
                }
              >
                <td>
                  {r.refs.map((key) => (
                    <button
                      title={"Locate " + key}
                      key={key}
                      onClick={() => {
                        select({ key, type: "ref" });
                        go(can("PCB") ? "PCB" : "Schematic", {
                          key,
                          type: "ref",
                        });
                      }}
                    >
                      {key}
                    </button>
                  ))}
                </td>
                <td>{r.value}</td>
                <td>{r.footprint}</td>
                <td>{r.qty}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <p>No matching parts</p>}
      </div>
    </div>
  );
}
