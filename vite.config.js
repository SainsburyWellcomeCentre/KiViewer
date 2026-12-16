import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

// The build is one portable page in dist/. Keep the editable page in src/.
export default defineConfig({
  root: "src",
  // Pre-bundle the import worker dependency to avoid reloading on first file open.
  optimizeDeps: { include: ["fflate", "fzstd", "occt-import-js"] },
  build: {
    outDir: "../dist",
    emptyOutDir: true,
    modulePreload: false,
  },
  plugins: [
    viteSingleFile(),
    {
      // Carry the STEP reader in the page, so 3D models also load offline.
      name: "kiviewer-occt",
      resolveId: (id) => (id === "virtual:occt-wasm" ? "\0" + id : null),
      load(id) {
        if (id !== "\0virtual:occt-wasm") return null;
        const file = "node_modules/occt-import-js/dist/occt-import-js.wasm";
        const packed = gzipSync(readFileSync(file), { level: 9 });
        return "export default " + JSON.stringify(packed.toString("base64"));
      },
    },
    {
      name: "kiviewer-licenses",
      apply: "build",
      enforce: "post",
      generateBundle(_, bundle) {
        const dependencies = [
          "react",
          "react-dom",
          "scheduler",
          "lucide-react",
          "three",
          "fflate",
          "fzstd",
          "@fontsource-variable/inter",
        ];
        const notices = dependencies.map(
          (pkg) =>
            pkg +
            "\n" +
            readFileSync("node_modules/" + pkg + "/LICENSE", "utf8"),
        );
        for (const part of ["occt-import-js", "occt"])
          notices.push(
            part +
              "\n" +
              readFileSync(
                "node_modules/occt-import-js/dist/license." + part + ".txt",
                "utf8",
              ),
          );
        const page = bundle["index.html"];
        page.source = page.source.replace(
          "</body>",
          () =>
            "<!-- Third-party licenses\n" +
            notices.join("\n") +
            "\n-->\n</body>",
        );
      },
    },
  ],
});
