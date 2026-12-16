import { useEffect, useState } from "react";
import * as T from "three";
import { gunzipSync, strFromU8, unzipSync } from "fflate";
import wasm from "virtual:occt-wasm";
import ModelWorker from "./model-worker.js?worker&inline";
import {
  embeddedName,
  modelLibrary,
  projectModel,
  standardModel,
  standardUrl,
} from "./model-files.js";

// Loads the 3D models of a board's parts in the background.
let project = modelLibrary();
const folders = modelLibrary();
let online = false,
  version = 0;
const listeners = new Set(),
  cache = new Map(),
  files = new WeakMap();
let serial = 0;

function notify() {
  version++;
  for (const f of listeners) f(version);
}
export function setProjectModels(list) {
  project = modelLibrary();
  project.add(list);
  notify();
}
export function addModelFolder(list) {
  folders.add(list);
  notify();
}
export function allowStandardModels() {
  online = true;
  // Try again after a failed connection.
  for (const [key, job] of cache)
    if (job.failed && key.startsWith("http")) cache.delete(key);
  notify();
}

// Where a model can be read from, or nothing if its file is not at hand.
function locate(path, doc) {
  const inside = embeddedName(path);
  if (inside) {
    const embedded = doc.embedded?.get(inside);
    return embedded && { key: embedded, name: inside, embedded };
  }
  const folder = doc.path?.replace(/[^/]*$/, "") || "";
  const entry = project.find(path, folder) || folders.find(path);
  if (entry) {
    if (!files.has(entry.file)) files.set(entry.file, "file " + ++serial);
    return { key: files.get(entry.file), ...entry };
  }
  const own = doc.url && projectModel(path);
  if (own) {
    const url = new URL(
      own.split("/").map(encodeURIComponent).join("/"),
      new URL(".", doc.url),
    );
    url.search = new URL(doc.url).search;
    return { key: url.href, name: own, url: url.href };
  }
  const standard = online && standardModel(path);
  if (!standard) return null;
  const url = standardUrl(standard);
  return { key: url, name: standard, url };
}

// A few workers share the queue. They stop when there is nothing left to do.
const queue = [],
  idle = [],
  pending = new Map();
let workers = 0,
  compiled;
function compile() {
  compiled ??= (async () => {
    const packed = Uint8Array.from(atob(wasm), (c) => c.charCodeAt(0));
    return WebAssembly.compile(gunzipSync(packed));
  })();
  return compiled;
}
async function startWorker() {
  workers++;
  try {
    const module = await compile();
    const worker = new ModelWorker();
    worker.onmessage = ({ data }) => {
      settle(worker, data.mesh || null, !data.mesh);
    };
    worker.onerror = () => {
      settle(worker, null, true);
    };
    worker.postMessage({ module });
    idle.push(worker);
    feed();
  } catch {
    workers--;
    if (!workers) for (const job of queue.splice(0)) job.done(null);
  }
}
function settle(worker, mesh, broken) {
  const job = pending.get(worker) || (broken && queue.shift());
  if (job) job.done(mesh);
  pending.delete(worker);
  if (broken) {
    worker.terminate();
    workers--;
    if (queue.length) startWorker();
  } else idle.push(worker);
  feed();
}
function feed() {
  while (queue.length && idle.length) {
    const job = queue.shift(),
      worker = idle.pop();
    pending.set(worker, job);
    worker.postMessage(job.message);
  }
  if (!queue.length)
    while (idle.length) {
      idle.pop().terminate();
      workers--;
    }
}
function readStep(message) {
  return new Promise((done) => {
    queue.push({ message, done });
    const limit = Math.min(4, Math.max(1, navigator.hardwareConcurrency - 1));
    if (workers < limit) startWorker();
    else feed();
  });
}

function geometry({ position, normal, color, index }) {
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.BufferAttribute(position, 3));
  g.setAttribute("normal", new T.BufferAttribute(normal, 3));
  g.setAttribute("color", new T.BufferAttribute(color, 3));
  if (index) g.setIndex(new T.BufferAttribute(index, 1));
  g.userData.shared = true;
  return g;
}

async function readVrml(bytes) {
  const { VRMLLoader } = await import(
    "three/examples/jsm/loaders/VRMLLoader.js"
  );
  const scene = new VRMLLoader().parse(strFromU8(bytes), "");
  scene.updateMatrixWorld(true);
  const position = [],
    normal = [],
    color = [],
    p = new T.Vector3(),
    n = new T.Vector3();
  scene.traverse((m) => {
    if (!m.isMesh || !m.geometry.attributes.position) return;
    const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry;
    if (!g.attributes.normal) g.computeVertexNormals();
    const ink = m.material.color || new T.Color(0.6, 0.6, 0.6),
      turn = new T.Matrix3().getNormalMatrix(m.matrixWorld);
    for (let i = 0; i < g.attributes.position.count; i++) {
      // KiCad's VRML models are drawn in tenths of an inch.
      p.fromBufferAttribute(g.attributes.position, i)
        .applyMatrix4(m.matrixWorld)
        .multiplyScalar(2.54);
      n.fromBufferAttribute(g.attributes.normal, i)
        .applyMatrix3(turn)
        .normalize();
      position.push(p.x, p.y, p.z);
      normal.push(n.x, n.y, n.z);
      color.push(ink.r, ink.g, ink.b);
    }
  });
  if (!position.length) return null;
  return {
    position: new Float32Array(position),
    normal: new Float32Array(normal),
    color: new Float32Array(color),
  };
}

function unpack(bytes) {
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) return gunzipSync(bytes);
  if (bytes[0] === 0x50 && bytes[1] === 0x4b)
    return Object.values(unzipSync(bytes))[0];
  return bytes;
}

let downloads = 0;
const waiting = [];
async function download(url) {
  if (downloads >= 6) await new Promise((go) => waiting.push(go));
  downloads++;
  try {
    const response = await fetch(url);
    if (!response.ok) throw Error("HTTP " + response.status);
    return new Uint8Array(await response.arrayBuffer());
  } finally {
    downloads--;
    waiting.shift()?.();
  }
}

async function read({ name, file, url, embedded }) {
  const vrml = /\.wr[lz](\.gz)?$/i.test(name);
  if (embedded && !vrml) return readStep({ id: name, embedded });
  if (embedded) return null;
  const bytes = unpack(
    url ? await download(url) : new Uint8Array(await file.arrayBuffer()),
  );
  return vrml ? readVrml(bytes) : readStep({ id: name, bytes });
}

// The state of each model on a board: geometry, null if it cannot be shown,
// or undefined while it is loading.
export function usePartModels(doc) {
  const [current, refresh] = useState(version);
  useEffect(() => {
    listeners.add(refresh);
    refresh(version);
    return () => listeners.delete(refresh);
  }, []);
  const [state, setState] = useState({ models: new Map(), waiting: 0 });
  useEffect(() => {
    const paths = new Set(
      doc.parts.flatMap((p) => (p.models || []).map((m) => m.path)),
    );
    const models = new Map();
    let left = 0;
    for (const path of paths) {
      const source = locate(path, doc);
      if (!source) {
        models.set(path, null);
        continue;
      }
      let job = cache.get(source.key);
      if (!job) {
        job = {};
        cache.set(source.key, job);
        read(source)
          .then((mesh) => (job.geometry = mesh && geometry(mesh)))
          .catch(() => (job.geometry = null))
          .finally(() => {
            job.failed = !job.geometry;
            notify();
          });
      }
      if (job.geometry === undefined) left++;
      models.set(path, job.geometry);
    }
    setState({ models, waiting: left });
  }, [doc, current]);
  const missing = [...state.models].filter(([, g]) => g === null);
  return {
    ...state,
    missing: missing.map(([path]) => path),
    standard: !online && missing.some(([path]) => standardModel(path)),
  };
}
