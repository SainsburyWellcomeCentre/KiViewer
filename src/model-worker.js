import occtimportjs from "occt-import-js";
import { decompress } from "fzstd";

// Turns STEP files into triangles away from the page, one file at a time.
let reader;
const silver = [0.6, 0.6, 0.6];

function unembed(text) {
  const raw = atob(text);
  return decompress(Uint8Array.from(raw, (c) => c.charCodeAt(0)));
}

function triangles(meshes) {
  const used = meshes.filter((m) => m.index?.array.length);
  let points = 0,
    corners = 0;
  for (const m of used) {
    points += m.attributes.position.array.length;
    corners += m.index.array.length;
  }
  const position = new Float32Array(points),
    normal = new Float32Array(points),
    color = new Float32Array(points),
    index = new Uint32Array(corners);
  let at = 0,
    next = 0;
  for (const m of used) {
    const { position: p, normal: n } = m.attributes,
      count = p.array.length / 3;
    position.set(p.array, at * 3);
    if (n) normal.set(n.array, at * 3);
    const own = m.color || silver;
    for (let i = 0; i < count; i++) color.set(own, (at + i) * 3);
    // Faces do not share points, so each can have its own colour.
    for (const face of m.brep_faces || [])
      if (face.color)
        for (let t = face.first * 3; t < (face.last + 1) * 3; t++)
          color.set(face.color, (at + m.index.array[t]) * 3);
    m.index.array.forEach((v, i) => (index[next + i] = v + at));
    at += count;
    next += m.index.array.length;
  }
  return { position, normal, color, index };
}

onmessage = async ({ data }) => {
  if (data.module) {
    reader = occtimportjs({
      instantiateWasm(imports, done) {
        WebAssembly.instantiate(data.module, imports).then(done);
        return {};
      },
    });
    return;
  }
  const { id } = data;
  try {
    const bytes = data.bytes || unembed(data.embedded);
    const result = (await reader).ReadStepFile(bytes, {
      linearUnit: "millimeter",
      linearDeflectionType: "absolute_value",
      linearDeflection: 0.02,
      angularDeflection: 0.5,
    });
    if (!result.success) throw Error("Not a readable STEP file");
    const mesh = triangles(result.meshes);
    postMessage(
      { id, mesh },
      Object.values(mesh).map((a) => a.buffer),
    );
  } catch (e) {
    postMessage({ id, error: String(e?.message || e) });
  }
};
