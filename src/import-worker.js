import { loadFiles } from "./kicad.js";
onmessage = ({ data }) => {
  try {
    postMessage({ docs: loadFiles(data) });
  } catch (e) {
    postMessage({ error: e.message });
  }
};
