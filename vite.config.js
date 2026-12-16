import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";
import { copyFileSync, readFileSync } from "node:fs";

// The repository entry point is a portable build. Keep the editable page in src/.
export default defineConfig({
  root: "src",
  // Pre-bundle the import worker dependency to avoid reloading on first file open.
  optimizeDeps: { include: ["fflate"] },
  build: {
    outDir: "../dist",
    emptyOutDir: true,
    modulePreload: false,
  },
  plugins: [
    viteSingleFile(),
    {
      name: "traceview-portable-copy",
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
          "@fontsource-variable/inter",
        ];
        const notices = dependencies.map(
          (pkg) =>
            pkg +
            "\n" +
            readFileSync("node_modules/" + pkg + "/LICENSE", "utf8"),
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
      writeBundle({ dir }) {
        copyFileSync(dir + "/index.html", "index.html");
      },
    },
  ],
});
