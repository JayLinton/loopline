<p align="center">
  <img src="docs/loopline.svg" alt="Loopline" width="84" height="84">
</p>

<h1 align="center">Loopline</h1>
<p align="center"><strong>简体中文</strong> · <a href="README.en.md">English</a></p>

<p align="center"><strong>带上自己的 API Key，在 Android 上和不同的模型对话。</strong></p>
<p align="center">
  <a href="https://github.com/JayLinton/loopline/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/JayLinton/loopline?label=APK&style=flat-square&color=c94a29"></a>
  <img alt="Android 9+" src="https://img.shields.io/badge/Android-9%2B-222529?style=flat-square&logo=android">
  <img alt="18 providers" src="https://img.shields.io/badge/Providers-18-526d93?style=flat-square">
  <img alt="Chinese and English" src="https://img.shields.io/badge/UI-ZH%20%C2%B7%20EN-545964?style=flat-square">
  <a href="https://github.com/JayLinton/loopline/releases"><img alt="Downloads" src="https://img.shields.io/github/downloads/JayLinton/loopline/total?style=flat-square&color=357866"></a>
  <a href="https://github.com/JayLinton/loopline/commits/master"><img alt="Last commit" src="https://img.shields.io/github/last-commit/JayLinton/loopline?style=flat-square&color=595b76"></a>
</p>

<p align="center"><a href="https://github.com/JayLinton/loopline/releases/latest"><strong>下载 Android 安装包</strong></a>　·　<a href="#开始聊天">开始聊天</a>　·　<a href="client/README.md">自行构建</a></p>

![Loopline 浅色对话、深色思考滑杆与按服务商分组的模型菜单](docs/overview.png)

## 为什么选 Loopline

**常用模型，一点就到。** 用自己的 API Key 连接 18 个官方预设或自定义服务商，无需注册 Loopline 账号。相同模型按服务商分组，切换时能看清用的是哪条线路。平时只展开当前分组，思考档位按模型记住。

**旧答案随时能找回。** 重新生成后，点回答下方的左右箭头比较版本。侧栏能搜全部对话，回答下方的 **更多 → 对话内搜索** 可以直接跳到高亮的原句。模型还在写时，往上翻就能停在想读的地方。

**在手机上也能读懂长回答。** 公式和代码高亮在本机渲染。代码能换行，表格能复制到电子表格或导出 CSV，两者都支持全屏查看。Android 安装包不到 1 MiB。

**自己决定哪些内容随对话发送。** 长按一条消息选择 **从这里开始上下文**，或在 **＋ → 上下文** 清除、恢复历史范围。本机仍保留原文。加密备份也可以排除服务商密钥。

## 一段对话，多种走法

写到一半，想看看另一个模型会怎么回答？长按消息，选择 **从这里新建分支**，再点顶部的模型名切换。原来的对话留在原处，新的思路可以单独聊下去。

| 想做什么 | 在 Loopline 里 |
| --- | --- |
| 让新对话用常用模型 | 在 **设置 → 默认模型** 中选好模型。聊天顶部的切换只影响当前对话 |
| 区分不同渠道的同名模型 | 按服务商分组，单独改显示名，保留原始请求 ID |
| 读一段长回答 | 展开服务商返回的思考摘要，阅读 Markdown 表格与代码，直接选取或引用原文 |
| 把图片带进对话 | 直接拍照或选择相册图片，发送给支持视觉输入的模型 |
| 暂时离开聊天 | 启用后台生成，通过 Android 前台服务继续接收回复 |
| 换一台手机 | 导出带密码的加密备份，在另一台设备上恢复 |

## 开始聊天

1. 在 [Releases](https://github.com/JayLinton/loopline/releases/latest) 下载并安装 `.apk`。需要 Android 9 或更高版本，建议更新系统 WebView。
2. 点 **添加服务商**，从按首字母排序的 18 个预设中选择（包括 Xiaomi MiMo 和 MiniMax），或手动填写接口地址。支持 OpenAI 兼容 Chat Completions、Anthropic Messages 和 Gemini 原生协议。
3. 输入自己的 API Key，点 **获取模型**。勾选要使用的模型，确认选择并保存。服务商按你的账户和用量计费。

## 思考档位，按模型来

![左侧显示自动识别来源，中间手动编辑可选档位，右侧在聊天中调节强度](docs/reasoning.png)

**自动识别** 优先使用服务商明确返回的档位。缺失时，Loopline 下载 [modelinfo.dev](https://modelinfo.dev/) 公共目录并在本机匹配。目录缓存 24 小时，更新失败时沿用旧缓存。应用同时匹配主 ID 和目录别名。比如，`deepseek-v4-flash` 会匹配到 `deepseek-flash`，滑杆显示 `Low`、`High`、`Max` 三档。只有在服务商与目录都无法提供可用信息时，才按协议和型号推断。

**自定义** 适合中转服务只开放部分档位的情况。打开 **模型服务商 → 选择服务商 → 点模型名称 → 思考强度**，勾选需要的档位，保存模型详情和服务商。重新获取列表会保留自定义，切回「自动识别」即可撤销。清空全部档位会省略思考参数。

> 目录记录只供参考，实际支持范围以服务商为准。截图来自 Android 模拟器，使用演示对话和示例配置。

**模型能力** 在模型详情中分别显示输入和输出类型。服务商未提供的字段由 ModelInfo 补全，也可以手动编辑。能力标签只记录模型信息，实际能发送的附件类型仍取决于客户端和接口。

## 用量与存储

- **用量统计** 按月显示成功回复次数、活跃天数和输入输出 Token。轻点顶部的服务商或模型，在原地展开菜单。查看全部服务商时，模型下方会标明所属服务商。点热力图中的日期查看当天用量。总量从 0.16.0 开始记录，按服务商和模型筛选从 0.17.0 开始。回复右侧的 Token 数可以在 **设置 → 对话偏好** 中关闭，≈ 表示估算。重新生成成功会计入，复制分支不会。服务商未提供完整用量时会标出估算次数，费用以服务商账单为准。
- **回收站** 默认保留 30 天，点 **保留天数**，在底部抽屉选择 7、14、30、90 天或填写 1 至 365 天。缩短保留期会立即删除项目时，确认前会显示数量。恢复对话会同时还原图片、收藏和回答版本。移除的待发图片可恢复到新草稿。应用关闭时到期的项目在下次启动清理，已导出的备份不受影响。
- **存储空间** 显示 Android 统计的应用、用户数据和缓存大小。清理网页、模型目录和版本缓存会保留对话、回收站、密钥和设置。

## 数据去哪了

- API 密钥、聊天记录和图片加密保存在设备上。Loopline 无需单独注册，当前没有云同步。
- **设置 → 对话偏好 → 跨服务商上下文** 默认始终携带历史和附件。选择「每次询问」后，每次请求涉及其他服务商记录时都可单独决定。「自动隔离」仅使用当前服务商的历史和新输入，原对话保留。
- **＋ → 文件** 支持 PDF、UTF-8 TXT 和 Markdown，每条消息一个文件，单文件上限 4 MiB。**联网搜索** 新对话默认开启，可按对话关闭。开启时使用服务商原生工具，可能额外计费。引用来源随回答保存。兼容接口需要支持对应能力，联网需要 Responses、Anthropic 或 Gemini 原生工具。如果网关仅支持 Chat Completions，点输入框里的地球图标关闭联网后再发送。
- 从旧版升级后，本机数据自动迁移到 SQLite。消息、附件、服务商和密钥按记录加密，迁移通过回读校验后才移除旧文件。
- 上下文占用为估算值，未获知窗口大小时按 32K 计算。达到 80% 时提醒，默认在 85% 时本地摘录较早的文字、略去早期图片。可以关闭自动压缩。
- 目录站点仅收到公共目录下载请求。应用不会向它发送密钥、接口地址、模型名称或对话。检查更新或打开更新日志时会访问 GitHub。
- 备份包含回收站、用量统计，默认也包含 API 密钥。勾选 **不包含 API Key** 后，恢复时需重新填写密钥。此选项不会清理你写进消息正文的敏感内容。请妥善保管备份文件及密码，卸载前先备份。恢复会覆盖设备上的当前数据。

## 开发与致谢

客户端由 Java、Android WebView 和本地 HTML、CSS、JavaScript 构建。详见 [构建与回归测试](client/README.md#开发)。

感谢 [Lucide](assets/lucide-LICENSE)、[Lobe Icons](assets/lobe-LICENSE)、[markdown-it](client/vendor/markdown-it/LICENSE)、[KaTeX](client/vendor/katex/LICENSE)、[highlight.js](client/vendor/highlight/LICENSE) 和 [modelinfo.dev](https://modelinfo.dev/)。
