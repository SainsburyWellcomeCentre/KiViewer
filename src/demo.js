import { sheet, finish, pad, path, text, rect, arc, rotate } from "./model.js";

// Illustrative development board. Positions and distances are in millimetres.
export function sample() {
  const doc = sheet("Orbit-F4.kicad_pcb"),
    d = doc.items;
  doc.copper = ["F.Cu", "In1.Cu", "In2.Cu", "B.Cu"];
  const silk = "F.SilkS",
    front = "F.Cu",
    back = "B.Cu";
  const line = (p, w = 0.14, l = silk, attrs = {}) =>
    d.push(path(p, l, w, attrs));
  const box = (x, y, w, h, attrs = {}) =>
    d.push(rect(x, y, w, h, silk, 0.14, attrs));
  const label = (x, y, s, size = 1, attrs = {}) =>
    d.push(text(x, y, s, size, attrs));
  const wire = (pts, net, l = front, w = 0.235) =>
    line(pts, w, l, { net, track: true });
  const via = (x, y, net) =>
    d.push(
      pad(x, y, 0.72, 0.72, "", net, {
        round: true,
        hole: 0.35,
        layer: "Vias",
      }),
    );
  const W = 80,
    H = 50,
    r = 3.4;
  line(
    [
      [r, 0],
      ...arc([W - r, r], r, -Math.PI / 2, Math.PI / 2),
      ...arc([W - r, H - r], r, 0, Math.PI / 2),
      ...arc([r, H - r], r, Math.PI / 2, Math.PI / 2),
      ...arc([r, r], r, Math.PI, Math.PI / 2),
    ],
    0.18,
    "Edge.Cuts",
  );
  for (const x of [4, 76])
    for (const y of [4, 46]) {
      d.push(pad(x, y, 5.1, 5.1, "", "GND", { round: true, hole: 3.3 }));
      line(arc([x, y], 2.93), 0.12);
      for (let i = 0; i < 8; i++) {
        let [a, b] = rotate([2.12, 0], i * 45);
        d.push(
          pad(x + a, y + b, 0.38, 0.38, "", "GND", { round: true, hole: 0.22 }),
        );
      }
    }
  function part(ref, value, footprint, x, y, w, h, attrs = {}) {
    let p = {
      ref,
      value,
      footprint,
      x,
      y,
      w,
      h,
      pads: [],
      side: front,
      ...attrs,
    };
    doc.parts.push(p);
    return (dx, dy, pw, ph, net = "GND", opts = {}) => {
      let land = pad(x + dx, y + dy, pw, ph, String(p.pads.length + 1), net, {
        ref,
        ...opts,
      });
      d.push(land);
      p.pads.push(land);
      return [x + dx, y + dy];
    };
  }
  const top =
    "3V3 GND B12 B13 B14 B15 A8 A9 A10 A11 A12 A13 A14 A15 B3 B4 B5 B6 B7 B8 B9 5V GND VIN".split(
      " ",
    );
  const bot =
    "VBAT C13 C14 C15 A0 A1 A2 A3 A4 A5 A6 A7 B0 B1 B2 B10 B11 NRST C6 C7 C8 C9 GND 3V3".split(
      " ",
    );
  for (const i of [0, 1]) {
    let y = i ? 47 : 3,
      s = i ? -1 : 1,
      ref = "J" + (i + 1),
      nets = i ? bot : top;
    let land = part(
      ref,
      "GPIO " + (i ? "B" : "A"),
      "PinHeader_1x24_P2.54mm",
      40,
      y,
      61,
      2.8,
      { type: "header" },
    );
    box(40, y, 61.3, 3.1, { ref });
    for (let j = 0; j < 24; j++) {
      let x = 40 + (j - 11.5) * 2.54,
        n = nets[j];
      land(x - 40, 0, 1.78, 1.78, n, { round: j !== 0, hole: 1 });
      label(x, y + s * 2.73, n, 0.87);
      let end = 10 + ((j * 7) % 9) * 0.62,
        offset = ((j % 5) - 2) * 1.1;
      let v = [x + offset, y + s * end];
      wire(
        [
          [x, y],
          [x, y + s * (6 + (j % 3) * 0.55)],
          [v[0], y + s * (6 + (j % 3) * 0.55 + Math.abs(offset))],
          v,
        ],
        n,
        j % 4 === 0 ? back : front,
        j % 7 === 0 ? 0.47 : 0.24,
      );
      if (j % 3 !== 0) via(...v, n);
    }
    line([
      [12.05, y - 1.55],
      [12.05, y + 1.55],
    ]);
  }
  const cx = 40,
    cy = 24.7;
  const cpu = part(
    "U1",
    "STM32F407VGT6",
    "LQFP-100_14x14mm",
    cx,
    cy,
    14.4,
    14.4,
    { type: "ic" },
  );
  function chip(x, y, w, h, ref, desc) {
    d.push(rect(x, y, w, h, "Packages", 0.1, { fill: true, ref }));
    box(x, y, w + 0.25, h + 0.25, { ref });
    line(arc([x - w / 2 + 1, y - h / 2 + 1], 0.31), 0.13, silk, {
      fill: true,
      ref,
    });
    label(x, y - 0.9, ref, 1.45, { ref });
    label(x, y + 1.15, desc, 1.12, { ref });
  }
  chip(cx, cy, 13.7, 13.7, "U1", "STM32F407");
  for (let i = 0; i < 4; i++) {
    function pos(a, b) {
      let [u, v] = rotate([a, b], 90 * i);
      return [cx + u, cy + v];
    }
    for (let j = 0; j < 25; j++) {
      let z = (j - 12) * 0.5,
        [x, y] = pos(7.85, z);
      let net = [top, bot, bot, top][i][(i === 1 || i === 2 ? 24 - j : j) % 24];
      cpu(x - cx, y - cy, i % 2 ? 0.32 : 1.84, i % 2 ? 1.84 : 0.32, net);
      let step = 9.15 + (12 - Math.abs(j - 12)) * 0.27,
        off = z * 0.88;
      let end = Math.max(step + Math.abs(off) + 0.7, 14 + ((j * 11) % 7) * 0.5);
      let p = pos(end, z + off);
      let pts = [[x, y], pos(step, z), pos(step + Math.abs(off), z + off), p];
      if (i % 2 === 0 && j % 3 !== 0) {
        let b = z + off + (j > 12 ? 1 : -1) * (1 + (j % 5));
        pts.push(
          pos(end + Math.abs(z + off - b), b),
          pos(20 + (j % 5) * 1.5, b),
        );
      }
      wire(pts, net, j % 6 === 0 ? back : front, j % 11 === 0 ? 0.32 : 0.19);
      if (j % 3 === 0 || j % 7 === 0) via(...pts.at(-1), net);
    }
  }
  // Edge power and signal runs
  for (let i = 0; i < 6; i++) {
    let u = i * 0.56;
    wire(
      [
        [3 + u, 9],
        [3 + u, 14],
        [10 + u, 21],
        [19, 21],
        [23 + u, 25 + u],
        [29, 25 + u],
      ],
      ["5V", "USB_D+", "USB_D-", "GND", "3V3", "VIN"][i],
      i % 2 ? back : front,
      0.29,
    );
    wire(
      [
        [47 + i, 39],
        [52 + i, 34],
        [65 + u, 34],
        [68 + u, 31],
        [68 + u, 14],
        [72 + u, 10],
      ],
      top[15 + i],
      i % 3 ? front : back,
    );
    wire(
      [
        [13 + u, 39],
        [13 + u, 33],
        [19 + u, 27],
        [25 + u, 27],
        [27 + u, 25],
      ],
      bot[i],
      i % 2 ? front : back,
    );
  }
  for (let i = 0; i < 8; i++) {
    const y = 9 + i * 0.54;
    wire(
      [
        [22, 15 + i],
        [22, 13 + i * 0.54],
        [26, y],
        [32, y],
        [36, y + 4],
        [43, y + 4],
        [46, y + 1],
        [60, y + 1],
        [64, y + 5],
      ],
      top[i + 8],
      back,
    );
  }
  for (let [x, l] of [
    [1.5, "In1.Cu"],
    [78.5, "In2.Cu"],
  ]) {
    let net = l === "In1.Cu" ? "GND" : "3V3",
      a = x < 40 ? 1 : -1;
    for (let i = 0; i < 3; i++) {
      let start = [x + 2 * a, 8.4 + i * 0.57],
        end = [x + 2 * a, 41.5 - i * 0.57];
      let u = x - i * 0.45 * a;
      wire(
        [start, [u, start[1] + 2 + i * 0.45], [u, end[1] - 2 - i * 0.45], end],
        net,
        l,
        0.2,
      );
      if (i === 0) {
        via(...start, net);
        via(...end, net);
      }
    }
  }
  let usb = part("J3", "USB-C", "USB_C_Receptacle", 4.2, 24.8, 9, 10, {
    type: "usb",
  });
  box(4.3, 24.8, 9.5, 11.3, { ref: "J3" });
  line(
    [
      [0.7, 19.2],
      [0.7, 30.4],
    ],
    0.3,
  );
  box(3.45, 24.8, 6.35, 7.15);
  box(1.2, 24.8, 0.8, 6.1);
  label(4.3, 24.8, "USB-C", 1.1, { angle: -90, ref: "J3" });
  for (let s of [-1, 1]) {
    for (let a of [-2.6, 2.25])
      usb(a, s * 4.32, 2.25, 1.35, "GND", { hole: 0.78, round: true });
    usb(0.15, s * 2.9, 0.9, 0.9, "GND", { round: true, hole: 0.63 });
  }
  for (let i = 0; i < 16; i++) {
    let net = ["GND", "5V", "CC1", "USB_D+", "USB_D-", "CC2", "5V", "GND"][
        i % 8
      ],
      p = usb(3.4, (i - 7.5) * 0.45, 1.5, 0.28, net);
    wire(
      [p, [10, p[1]], [12, p[1] + (i - 8) * 0.22], [16, p[1] + (i - 8) * 0.22]],
      net,
    );
  }
  function button(x, y, ref, desc) {
    let land = part(ref, desc, "SW_Push_6mm", x, y, 6.6, 6.3, {
      type: "button",
    });
    box(x, y, 6.2, 6.2, { ref });
    line(arc([x, y], 2.1), 0.19);
    line(arc([x, y], 1.76), 0.1);
    for (let i of [-1, 1])
      for (let j of [-1, 1]) {
        let p = land(3.08 * i, 2 * j, 1.55, 1.23, j === 1 ? desc : "GND");
        wire(
          [p, [p[0] + i * 0.94, p[1]], [p[0] + i * 2.5, p[1] - 1.56]],
          j === 1 ? desc : "GND",
        );
      }
    label(x, y + 4.37, desc, 1.1, { ref });
  }
  button(7, 12, "SW1", "RESET");
  button(7, 37.2, "SW2", "BOOT");
  function smallIC(x, y, ref, value, pins = 4) {
    let land = part(ref, value, "SOIC-" + pins * 2, x, y, 5, 1.27 * pins, {
      type: "ic",
    });
    chip(x, y, 4.75, pins * 1.27, ref, "");
    for (let s of [-1, 1])
      for (let i = 0; i < pins; i++) {
        let v = (i - (pins - 1) / 2) * 1.27,
          net = top[(i + (s > 0 ? 4 : 0) + 12) % 24],
          p = land(s * 3.22, v, 1.68, 0.62, net);
        wire(
          [
            p,
            [p[0] + 1.5 * s, p[1]],
            [p[0] + 3 * s, p[1] + 1.5],
            [p[0] + 4.5 * s, p[1] + 1.5],
          ],
          net,
        );
      }
  }
  smallIC(19.7, 24.8, "U2", "CP2102", 6);
  smallIC(62, 22.3, "U3", "W25Q64");
  smallIC(20, 12.45, "U4", "TPS62160");
  const xtal = part("Y1", "8 MHz", "Crystal_3225", 24.3, 34.5, 6.4, 3.6);
  box(24.3, 34.5, 6.8, 4.1);
  label(24.3, 34.5, "8M", 1);
  for (let i of [-1, 1])
    for (let j of [-1, 1]) xtal(2.25 * i, 1.05 * j, 1.65, 1.2, "OSC" + i);
  const debug = part("J4", "SWD", "PinHeader_2x05", 74.2, 24.5, 5.3, 12.8, {
    type: "header",
  });
  box(74.2, 24.5, 5.47, 13.1);
  label(74.2, 16.68, "SWD", 1.22);
  for (let i = 0; i < 10; i++) {
    let n = [
      "3V3",
      "A13",
      "GND",
      "A14",
      "GND",
      "B3",
      "NC",
      "NC",
      "GND",
      "NRST",
    ][i];
    let p = debug(
      ((i % 2) - 0.5) * 2.54,
      (Math.floor(i / 2) - 2) * 2.54,
      1.77,
      1.77,
      n,
      { round: i !== 0, hole: 1 },
    );
    wire([p, [p[0] - 3, p[1]], [p[0] - 6, p[1] + 3]], n, i % 2 ? back : front);
  }
  let counts = { C: 0, R: 0, D: 0 };
  function passive(x, y, k = "C", vertical = false, show = true) {
    let ref = k + ++counts[k],
      value =
        k === "R"
          ? "10k"
          : k === "C"
            ? "100nF"
            : ref === "D1"
              ? "Power LED"
              : "Status LED";
    let w = vertical ? 1.25 : 2.68,
      h = vertical ? 2.68 : 1.25;
    const put = part(ref, value, k + "_0603", x, y, w, h);
    for (let i of [-1, 1]) {
      let n = i === 1 ? "GND" : k === "C" ? "3V3" : top[(counts[k] * 3) % 24];
      let p = put(
        vertical ? 0 : i * 0.91,
        vertical ? i * 0.91 : 0,
        vertical ? 1 : 0.86,
        vertical ? 0.86 : 1,
        n,
      );
      if (k === "C" && i === 1 && counts[k] % 2 === 0) {
        let v = [p[0] + (vertical ? 0 : 1.12), p[1] + (vertical ? 1.1 : 0)];
        wire([p, v], n, front, 0.36);
        via(...v, n);
      }
    }
    box(x, y, w + 0.4, h + 0.36, { ref });
    if (show)
      label(x + (vertical ? 0 : 2.86), y + (vertical ? -2.42 : 0), ref, 0.85, {
        ref,
      });
  }
  for (let j = 0; j < 4; j++) {
    passive(13.3, 9.5 + j * 2.18, j % 2 ? "C" : "R", false, false);
    passive(26.8, 10 + j * 2.14);
    passive(12.2, 33.85 + j * 2.16, "R");
    passive(54.4, 10 + j * 2.2, "C");
    passive(61, 10 + j * 2.2, "R");
    passive(54.8, 26.5 + j * 2.2, j % 2 ? "C" : "R");
    passive(66, 26.6 + j * 2.2, "C");
    passive(17.8, 33.7 + j * 2.18, "C", false, false);
  }
  for (let i = 0; i < 5; i++)
    passive(22 + i * 2.25, 40, "R", true, i % 2 === 0);
  for (let i = 0; i < 3; i++) {
    passive(26.7, 21 + i * 2.6, "C");
    passive(59.8 + i * 2.27, 30.7, "R", true, i === 1);
    passive(68.9, 9.7 + i * 2.37, "D", false, false);
    label(72.2, 9.7 + i * 2.37, ["PWR", "TX", "RX"][i], 0.96);
    passive(12.4, 21.9 + i * 2.87, "R", false, false);
  }
  for (let i = 0; i < 2; i++)
    for (let j = 0; j < 3; j++) {
      passive(34 + j * 2.26 + i * 8.2, 38.6, "C", true, j === 1);
      passive(34 + j * 2.26 + i * 8.2, 11.2, "C", true, j === 1);
    }
  for (let i = 0; i < 4; i++) {
    const x = 72 + i * 1.58;
    d.push(pad(x, 36, 1.05, 1.05, "", bot[i], { round: true }));
    label(x, 37.65, "T" + i, 0.72);
  }
  // Silkscreen signature
  label(61.9, 38.05, "ORBIT F4", 1.87, { bold: true });
  label(62, 40.76, "REV 1.0   /   STM32", 0.87);
  line(arc([52.5, 39], 2.06), 0.24);
  line(
    arc([0, 0], 1)
      .map(([x, y]) => rotate([3.38 * x, y * 0.88], -32))
      .map(([x, y]) => [52.5 + x, 39 + y]),
    0.23,
  );
  line(arc([55.18, 37.21], 0.29), 0.14, silk, { fill: true });
  label(40, 24.7, "ORBIT   •   F4", 2, { layer: "B.SilkS", mirror: true });
  return finish(doc);
}

// The sample schematic groups pin connections by reference.
export function diagram(board) {
  const doc = sheet("Orbit-F4.kicad_sch", true);
  const positions = {
    U1: [158, 72],
    J1: [36, 36],
    J2: [280, 36],
    J3: [36, 92],
    J4: [280, 92],
    U2: [36, 136],
    U3: [280, 136],
    U4: [99, 136],
    Y1: [218, 136],
    SW1: [99, 30],
    SW2: [218, 30],
  };
  let idx = 0;
  function title(x, y, str) {
    doc.items.push(
      text(x, y, str, 3, { layer: "Labels", bold: true, align: "left" }),
    );
  }
  title(4, -9, "ORBIT F4    /    Controller and I/O");
  title(4, 168, "Decoupling and bias networks");
  for (const part of board.parts) {
    const { ref, value, pads } = part;
    let x,
      y,
      w = 24,
      h = 14;
    function label(x, y, s, size, more) {
      doc.items.push(text(x, y, s, size, { layer: "Labels", ref, ...more }));
    }
    function line(points, net) {
      doc.items.push(
        path(points, net ? "Wires" : "Symbols", 0.32, { ref, net }),
      );
    }
    if (positions[ref]) {
      [x, y] = positions[ref];
      const cpu = ref === "U1",
        n = cpu ? 25 : Math.ceil(pads.length / 2);
      h = Math.max(14, n * 4.25 + 4);
      w = cpu ? 48 : 24;
      doc.items.push(rect(x, y, w, h, "Symbols", 0.35, { ref }));
      label(x, y - 1.7, ref, 2.25, { bold: true });
      label(x, y + 2, value, 1.7);
      pads.forEach(({ net, num }, i) => {
        const side = i < n * (cpu ? 2 : 1) ? -1 : 1;
        const a = x + (side * w) / 2,
          z =
            y +
            ((i % n) - (n - 1) / 2) * 4.25 +
            (cpu ? ((Math.floor(i / n) % 2) - 0.5) * 1.95 : 0);
        line(
          [
            [a, z],
            [a + 7 * side, z],
          ],
          net,
        );
        label(a - 2.6 * side, z, num, 1.4, { layer: "Pins", net });
        label(a + 7.8 * side, z, net, 1.57, {
          net,
          align: side === 1 ? "left" : "right",
        });
      });
    } else {
      x = 16 + (idx % 16) * 19;
      y = 187 + Math.floor(idx / 16) * 29;
      idx++;
      w = 5;
      h = 9;
      let a = pads[0].net,
        b = pads[1].net;
      line(
        [
          [x, y - 9],
          [x, y - 3],
        ],
        a,
      );
      line(
        [
          [x, y + 3],
          [x, y + 9],
        ],
        b,
      );
      label(x, y - 11, a, 1.9, { net: a });
      label(x, y + 11, b, 1.9, { net: b });
      label(x + 3.7, y - 1.8, ref, 1.74, { align: "left" });
      label(x + 3.7, y + 1.8, value, 1.58, { align: "left" });
      if (ref.startsWith("C")) {
        for (let s of [-1, 1]) {
          line([
            [x, y + 3 * s],
            [x, y + s],
          ]);
          line([
            [x - 2.6, y + s],
            [x + 2.6, y + s],
          ]);
        }
      } else if (ref.startsWith("R"))
        doc.items.push(rect(x, y, 2.8, 6, "Symbols", 0.32, { ref }));
      else {
        line([
          [x - 2, y - 3],
          [x + 2, y - 3],
          [x, y + 3],
          [x - 2, y - 3],
        ]);
        line([
          [x - 2, y + 3],
          [x + 2, y + 3],
        ]);
      }
    }
    doc.parts.push({ ...part, x, y, h, w, side: "Schematic" });
  }
  return finish(doc);
}
