import { projectEntries, openProject } from "./kicad.js";

let source;
onmessage = ({ data }) => {
  try {
    if (data.files) {
      source = projectEntries(data.files);
      if (source.projects.length > 1) {
        postMessage({ projects: source.projects });
        return;
      }
    }
    postMessage(openProject(source, data.project));
  } catch (e) {
    postMessage({ error: e.message });
  }
};
