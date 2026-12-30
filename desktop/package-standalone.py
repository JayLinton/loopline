"""Package the verified standalone release without including any local profile."""
import json
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

root = Path(__file__).resolve().parent
manifest = json.loads((root / "package.json").read_text(encoding="utf-8"))
version = manifest["version"]
stem = f"Loopline-{version}-x64"
exe = root / "src-tauri/target/release/loopline.exe"
output_dir = root / "releases"
output_dir.mkdir(exist_ok=True)
archive = output_dir / (stem + "-standalone.zip")
files = {"Loopline.exe": exe, "licenses/Geist.txt": root / "public/assets/geist-LICENSE",
         "licenses/Lobe-Icons.txt": root / "public/assets/lobe-LICENSE"}
for library in manifest["dependencies"]:
    directory = root / "node_modules" / library
    for license_file in sorted(directory.glob("LICENSE*")):
        if license_file.is_file():
            name = library.replace("/", "-").strip("@")
            files[f"licenses/{name}-{license_file.name}.txt"] = license_file
for file in files.values():
    if not file.is_file():
        raise FileNotFoundError(file)
intro = f"""Loopline {version} · Windows x64 免安装版

请完整解压后运行 Loopline.exe。需要 Microsoft Edge WebView2 运行时。
如果旧版正在运行，请先完全退出，再打开此版本。

初次使用
从「设置 → 模型服务商」选择官方模板或自定义服务商，填写 API Key。
点击「获取模型」并选择需要的模型，保存后即可开始聊天。

数据与迁移
免安装版与安装版共用当前 Windows 账户的应用数据，数据不会写入解压目录。
复制此程序或 ZIP 文件无法迁移对话和密钥。
换电脑前，请在「设置 → 备份与恢复」导出加密备份并妥善保管密码。
默认不包含 API Key，恢复后需重新填写密钥。

主要第三方许可见 licenses 文件夹和「设置 → 关于 Loopline → 开源许可」。
模型目录来自 ModelInfo（https://modelinfo.dev），已精简并转换为本地格式。
CC BY 4.0 · https://creativecommons.org/licenses/by/4.0/
"""
with ZipFile(archive, "x", ZIP_DEFLATED, compresslevel=9) as output:
    output.writestr("README.txt", intro.replace("\n", "\r\n").encode("utf-8-sig"))
    for name, file in files.items():
        output.write(file, name)
with ZipFile(archive) as check:
    assert check.testzip() is None
    assert check.read("Loopline.exe") == exe.read_bytes()
    print(archive.name, archive.stat().st_size, "bytes,", len(check.namelist()), "files verified")
