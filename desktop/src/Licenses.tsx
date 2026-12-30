import {tr} from "./i18n"
import react from "../node_modules/react/LICENSE?raw";
import tauri from "../node_modules/@tauri-apps/api/LICENSE-MIT?raw";
import lucide from "../node_modules/lucide-react/LICENSE?raw";
import katex from "../node_modules/katex/LICENSE?raw";
import streamdown from "../node_modules/streamdown/LICENSE?raw";
import lobe from "../public/assets/lobe-LICENSE?raw";
import geist from "../public/assets/geist-LICENSE?raw";

const notices = [
  ["Tauri API", "MIT", tauri],
  ["React", "MIT", react],
  ["Lucide", "ISC / MIT", lucide],
  ["Lobe Icons", "MIT", lobe],
  ["Geist", "SIL OFL 1.1", geist],
  ["KaTeX", "MIT", katex],
  ["Streamdown", "Apache 2.0", streamdown],
  [
    "ModelInfo",
    "CC BY 4.0",
    tr("模型目录来自 ModelInfo（https://modelinfo.dev），已精简并转换为本地格式。\nhttps://creativecommons.org/licenses/by/4.0/"),
  ],
];
export default function Licenses() {
  return notices.map(([name, license, body]) => (
    <details name="licenses" key={name}>
      <summary>
        {name}
        <span>{license}</span>
      </summary>
      <pre>{body}</pre>
    </details>
  ));
}
