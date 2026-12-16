import React, { useEffect, useRef, useState } from "react";
import { CloudDownload, FolderOpen, X } from "lucide-react";
import { addModelFolder, allowStandardModels } from "./part-models";
import { leaf, selectedFiles, isModel } from "./project-files.js";
import { Icon } from "./panels";

// Reports parts shown as simple shapes, and offers to find their 3D models.
export function ModelStatus({ doc, models, waiting, missing, standard }) {
  const folder = useRef();
  const [closed, close] = useState(false);
  useEffect(() => close(false), [doc]);
  if (waiting)
    return (
      <div className="models" role="status">
        Loading 3D models… {models.size - waiting} of {models.size}
      </div>
    );
  const lost = new Set(missing);
  const parts = doc.parts.filter(
    (p) => p.models?.length && p.models.every((m) => lost.has(m.path)),
  );
  if (!parts.length || closed) return null;
  return (
    <div className="models" role="status">
      <Icon title="Hide" icon={X} onClick={() => close(true)} />
      <strong>
        {parts.length} {parts.length === 1 ? "part has" : "parts have"} no 3D
        model here
      </strong>
      <p>
        {parts.length === 1 ? "It is" : "They are"} shown as simple shapes.
        Choose the folder with your 3D model library to show the real parts.
      </p>
      <details>
        <summary>Missing files</summary>
        <ul>
          {[...new Set(parts.flatMap((p) => p.models.map((m) => m.path)))].map(
            (path) => (
              <li key={path} title={path}>
                {leaf(path.replaceAll("\\", "/"))}
              </li>
            ),
          )}
        </ul>
      </details>
      <button onClick={() => folder.current.click()}>
        <FolderOpen />
        Choose model folder
      </button>
      {standard && (
        <button
          title="Requests the missing model files from gitlab.com. Your design is not sent."
          onClick={allowStandardModels}
        >
          <CloudDownload />
          Download KiCad&apos;s models
        </button>
      )}
      <input
        ref={folder}
        type="file"
        hidden
        webkitdirectory=""
        aria-label="3D model folder"
        onChange={(e) => {
          addModelFolder(
            selectedFiles(e.target.files).filter((f) => isModel(f.name)),
          );
          e.target.value = "";
        }}
      />
    </div>
  );
}
