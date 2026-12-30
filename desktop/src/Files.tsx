import { tr } from "./i18n";
import { useState, useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { X, FileText, Image } from "lucide-react";
import * as Dialog from "@radix-ui/react-dialog";
import { toast } from "./store";
export type FileRef = { id: string; name: string; mime: string; size: number };
export const draftsFiles = new Map<string, FileRef[]>();
export async function readMedia(f: File) {
  if (f.size > 10 * 1024 * 1024) throw Error(tr("单份文件不能超过 10 MiB"));
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = () => reject(Error(tr("文件读取失败")));
    reader.readAsDataURL(f);
  });
  return invoke<FileRef>("add_file", { name: f.name, data });
}
function Thumbnail({
  file,
  remove,
  edit,
}: {
  file: FileRef;
  edit?: (f: FileRef) => void;
  remove?: () => void;
}) {
  const [src, show] = useState(""),
    [full, open] = useState(false);
  const isImage = file.mime.startsWith("image/");
  useEffect(() => {
    if (isImage && remove)
      invoke<string>("preview_image", { id: file.id })
        .then(show)
        .catch((e) => toast(String(e)));
  }, [file.id, !!remove]);
  async function preview() {
    if (!isImage) return;
    if (edit) return edit(file);
    try {
      if (!src) show(await invoke<string>("preview_image", { id: file.id }));
      open(true);
    } catch (e) {
      toast(String(e));
    }
  }
  return (
    <div className="file" data-tip={file.name}>
      <button className="attachment" onClick={preview} disabled={!isImage}>
        {src ? (
          <img src={src} alt="" />
        ) : isImage ? (
          <Image size={19} />
        ) : (
          <FileText size={19} />
        )}
        <span>
          <b className="truncate">{file.name}</b>
          <small>
            {isImage ? tr("图片") : "PDF"} ·{" "}
            {file.size > 1048576
              ? (file.size / 1048576).toFixed(1) + " MiB"
              : Math.ceil(file.size / 1024) + " KiB"}
          </small>
        </span>
      </button>
      {remove && (
        <button className="ib" aria-label={tr("移除附件")} onClick={remove}>
          <X size={14} />
        </button>
      )}
      {full && (
        <Dialog.Root open onOpenChange={open}>
          <Dialog.Portal>
            <Dialog.Overlay id="shade">
              <Dialog.Content
                id="modal"
                className="lightbox"
                aria-describedby={undefined}
              >
                <Dialog.Title hidden>{file.name}</Dialog.Title>
                <img src={src} alt={file.name} />
                <Dialog.Close className="ib close" aria-label={tr("关闭预览")}>
                  <X size={18} />
                </Dialog.Close>
              </Dialog.Content>
            </Dialog.Overlay>
          </Dialog.Portal>
        </Dialog.Root>
      )}
    </div>
  );
}
export function Files({
  files,
  edit,
  remove,
}: {
  files?: FileRef[];
  edit?: (f: FileRef) => void;
  remove?: (id: string) => void;
}) {
  return files?.length ? (
    <div className="filelist">
      {files.map((f) => (
        <Thumbnail
          key={f.id}
          file={f}
          edit={edit}
          remove={remove ? () => remove(f.id) : undefined}
        />
      ))}
    </div>
  ) : null;
}
