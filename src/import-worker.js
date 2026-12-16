import { archivedModels, projectEntries, openProject } from "./kicad.js";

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
    const opened = openProject(source, data.project);
    postMessage({ ...opened, models: archivedModels(source, opened.docs) });
  } catch (e) {
    postMessage({ error: e.message });
  }
};
