# Loopline Android 0.26.3

本地构建产物为 `Loopline-0.26.3.apk`，公开安装包见 [GitHub Releases](https://github.com/JayLinton/loopline/releases)。最低 Android 9，建议使用更新过的 Android System WebView。

保留原包名和签名，可以覆盖安装签名相同的旧版本。

## 分享与整理

- 从系统分享菜单接收图片、PDF、文字或链接，内容会进入草稿，点击发送后才会提交给模型。长按支持快捷方式的桌面图标可以直接新建对话。
- 点击回复下方的分享按钮，预览并分享或保存当前回答的正文。长图不含提问和思考过程，保留表格、代码高亮、粗体和列表，数学公式以源码显示，超长回复可逐页导出。Android 10 及以上保存至相册，Android 9 需选择保存位置。收藏移至更多菜单。
- 长按历史对话可批量置顶、取消置顶或移入回收站。

## 首次使用

1. 在欢迎页点击「选择服务商」，从 18 个官方预设中选择，或手动选择 OpenAI、Anthropic 或 Gemini。填写 HTTPS 地址和 API Key。选择 OpenAI 时，打开「Responses API」可让普通对话也走 /responses。
2. 点击「获取模型」，点模型名称进入详情，可复制原始 ID 或修改自动生成的显示名称。点右侧圆圈勾选需要的模型，再点「确认选择」和「保存」。模型别名跟随服务商保存，搜索同时匹配别名与原始 ID，发送请求始终使用原始 ID。重复添加服务商时请使用不同名称。
3. 顶部显示模型名。点击可按服务商切换模型。默认只展开当前服务商，点击其他分组标题可展开，搜索时自动展开所有匹配分组。底部可管理服务商。输入框下方点开思考强度，滑杆按可用强度显示，右上角显示当前英文档位，每家服务商的每个模型独立记忆。
4. 在「设置 → 默认模型」中选择新对话使用的模型。聊天顶部切换模型只影响当前对话。删除默认模型所属的服务商后，应用会返回服务商列表，并选用其余可用模型中的第一个。若无可用模型，默认模型显示「未选择」。
5. 跨服务商上下文默认始终携带，设置 → 对话偏好可改为每次询问或自动隔离。

在「设置 → 语言」中切换跟随系统、简体中文和 English。新安装默认跟随系统，中文系统使用简体中文，其他语言使用英文。语言偏好和模型别名随加密备份保存，旧版备份缺少这些字段时沿用默认值。

获取列表需要等待服务商的 `/models` 请求。显示名称、思考档位与输入输出能力优先使用手动设置，其次使用服务商提供的值，缺失时由本机目录补充。首次可离线使用随包目录，在线缓存超过一天时先读取旧数据，再后台刷新。详情页点 **重置** 恢复能力与档位的自动识别，点 **恢复自动名称** 单独重置别名。发送时始终使用原始 ID。

开启联网后，Responses 默认允许模型按需搜索。以“联网查询”或“帮我上网查”等明确指令开头时，客户端要求调用搜索工具。部分兼容网关会拒绝或忽略这些参数。回复保留正文中的链接，不额外显示搜索状态和来源列表。

长按自己的消息，选择「重新编辑并发送」。确认发送后会从该位置建立分支，保留原对话。点编辑栏右侧的关闭按钮可恢复原草稿。在「设置 → 对话偏好 → 启动时打开」的下拉菜单中，可选择欢迎页或上次对话。

升级请用相同签名的 APK 覆盖安装。卸载会移除本机数据。卸载前在 **设置 → 备份与恢复 → 导出加密备份** 保存到下载目录或网盘，重装后用原密码选择 **从文件恢复**。恢复前可选择合并或覆盖。覆盖会替换本机数据，请先备份另存。

在「关于」页点击「GitHub」直接打开 [Loopline 仓库](https://github.com/JayLinton/loopline)，点击「更新日志」打开底部抽屉，查看发布日期和最新说明或跳转到 [历次发布](https://github.com/JayLinton/loopline/releases)。「检查更新」直接在右侧显示结果。GitHub API 不可用时会查询发布页跳转，离线结果会标注来源。

在「设置 → 用量统计」中查看每月用量和每日回复热力图，点顶部筛选按钮打开应用内菜单。用量从 0.16.0 开始按成功回复汇总，服务商缺少用量时使用估算。0.17.0 起可按服务商和模型筛选，回复右侧的输出 Token 数可在「设置 → 对话偏好」中关闭。模型详情可用多选菜单编辑输入与输出能力，优先使用服务商返回资料。

「数据管理」包含我的收藏、回收站、备份与恢复和存储空间。回收站默认保留 30 天，点「保留天数」即可在底部抽屉选取常用天数或填写 1 至 365 天。到期后在运行中或下次打开时清理。缩短期限导致数据过期时需确认。清理缓存保留密钥、聊天、设置和回收站。

## 阅读与操作

对话达到三个问题后，拖动右侧刻度预览并定位问题。点开图片可左右切换、双击或双指缩放，恢复原比例后向下滑关闭。

「设置 → 对话偏好」可选择本地摘录、保留最近或关闭压缩。按估算用量在 80% 提醒、85% 压缩，压缩仅作用于请求。

在聊天区右滑打开抽屉，向左拖动约 28 个逻辑像素即可关闭，也可以快速短划。编辑中的搜索文字和可横向滚动的代码块、表格保留自己的手势。长按历史对话或点击省略号，在触点附近管理对话。长按回复打开就近菜单，点「选取文字」后在原消息中拖动选区两端，可全选、复制或引用片段。

思考区显示服务商返回的 reasoning_content、reasoning、thinking 字符串或开头的 <think> 段落。生成时展开，正文开始后默认折叠。没有返回内容的模型或旧版未保存的思考内容无法补回。

正文使用本地 markdown-it 15.2.2 排版。代码块可高亮、换行与全屏查看。表格支持全屏、复制及 CSV 导出。公式由 KaTeX 离线渲染。网页链接可以打开或复制，HTTPS 页面还可在禁用脚本的独立窗口预览。为保护隐私，远程图片只显示替代文本。

## 接口与数据

- 支持 OpenAI 兼容 Chat Completions、OpenAI Responses、Anthropic Messages 和 Gemini Developer API 的 streamGenerateContent。获取模型使用 GET /models，原生协议支持分页。支持调用系统相机拍照、选择相册图片、PDF、UTF-8 TXT 与 Markdown。每条消息可附一个文档，上限 10.49 MB，每次请求中文档合计上限 33.55 MB。联网开关位于「＋」菜单，不支持联网的模型会禁用开关。可在模型详情中修正服务商未标明的能力。联网使用 Responses 的 web_search、Anthropic 的 web_search 或 Gemini 的 google_search，具体支持情况取决于接口和模型。
- Chat Completions 使用 reasoning_effort，Responses 使用 reasoning 配置和流式事件。Claude 和 Gemini 按模型映射思考强度，部分模型无法完全关闭思考，关闭时会尽量降低强度并隐藏摘要。第三方自定义模型名可能无法识别，遇到参数错误可在模型详情点「重置」并用纯文字重试。
- Android Keystore 管理本地加密密钥，SQLite 按记录加密保存凭据、附件和对话。卸载或清除数据会丢失记录。删除服务商会移除其密钥，保留历史对话。请使用自己信任的接口。
- 启动时读取会话信息，打开对话后再解密该会话的历史消息和附件。当前对话较长时仍需等待内容加载。跨设备同步时会读取完整的加密历史。
- 在「设置 → 跨设备同步」填入已创建的 HTTPS WebDAV 目录和 Windows 使用的独立同步密码，可手动预览、确认同步或开启空闲同步。目录需支持强 ETag 和条件写入。首次使用前请备份，两端都修改同一条记录时可选择保留本机或远端，删除也会同步。
- 同步支持对话、图片、PDF、收藏、服务商配置和通用偏好。API Key 默认留在本机，两端开启「同步 API Key」后才会加密同步。关闭开关不会清除远端已有密钥。同步密码至少 8 位。使用坚果云时可先在根目录创建 Loopline 文件夹。TXT 和 Markdown 文件随对话加密保存，仅 Android 端可以直接使用。
- 长按消息新建独立分支。从提问分支可编辑草稿，从回复分支保留截至该回复的对话。
- 服务商连接测试仅校验模型列表接口并展示耗时，未验证具体模型的生成权限。
- 在对话偏好开启后台生成后，新请求会使用 Android 前台服务。切换应用时可以继续接收回复，强制停止、系统回收或网络中断可能导致生成中断。
- 在设置中导出密码加密的 .loopline 文件，默认不含 API Key，可排除图片与附件。可导入 Windows 加密备份。安卓每份草稿只支持一个同类附件，额外附件会拆分为独立草稿。备份明文上限为 134.22 MB，使用 PBKDF2-HMAC-SHA256 与 AES-256-GCM。请保管好密码。合并时保留现有设置和凭据，跳过内容相同的记录。
- 本轮回归使用 Android 模拟器和本地 HTTP 服务商，覆盖冷启动、聊天、模型发现、多选覆盖与重置及 Responses 请求。未验证真实服务商或实体手机。

## 开发

随包目录基于 [Owlbay 和贡献者的 ModelInfo 数据](https://github.com/Owlbay/modelinfo-data)（[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)）。将公共接口 `https://modelinfo.dev/v1/models` 的响应保存为 `build/live-models.json`，运行 `node directory.cjs build/live-models.json` 提取字段、标准化 ID 并展开别名，更新 `vendor/modelinfo-LICENSE` 的快照日期。构建无需联网。仅在已开启飞行模式的独立测试模拟器上运行 `python checks/offline_directory.py`，它会清空测试包数据。

每次更新都在 android/AndroidManifest.xml 提升 versionName 和 versionCode。版本格式为 MAJOR.MINOR.PATCH，不兼容大改升主版本，较大功能迭代升次版本，小特性、增强、UI 微调及修复升修订号。构建脚本按清单生成安装包名称和关于页版本号。

运行模拟器接口回归后可单独运行 `python checks/catalog.py` 测试预设、详情、别名、滑杆与语言，或运行 python checks/features.py 测试分支、测试连接、后台和备份。重新运行接口回归后，依次运行 `python checks/motion.py` 与 `python checks/protocols.py` 检查连续手势、键盘和原生协议。动画回调间隔仅用于同一环境下的对比。

构建前同步更新 `release.json` 内的语义版本号、发布日期和中英文更新日志。分类和顺序固定为 **新增 Added、优化 Changed、修复 Fixed、移除 Removed、弃用 Deprecated、安全 Security**。每条使用「分类 · 内容」格式，中英文逐条对应，空分类自动隐藏。构建时会校验分类和条数。

发布标题为 `Loopline x.x.x`。在 client 目录运行 `node release-notes.cjs` 生成 GitHub Release 的完整双语正文，只包含更新日志。运行 `node checks/changelog.cjs` 验证分类与应用解析。

运行 `python checks/emulator.py` 后可依次执行 `python checks/library.py` 与 `python checks/purge.py` 验证统计、缓存清理、回收站确认和图片恢复。该测试会删除测试包内的部分对话。

运行 `python checks/emulator.py` 后可执行 `python checks/reading.py`，验证阅读、上下文、回答版本、搜索和无密钥恢复。此测试会停用测试包内的服务商。

运行 `python checks/directory.py` 验证目录数据与多选菜单，添加 `--live` 使用在线数据。依次运行 `python checks/responses.py` 和 `python checks/startup.py` 验证 Responses、启动偏好、旧配置迁移和按需渲染。

在 `catalog.py` 之后运行 `python checks/release.py`，通过 Android 36 模拟器的窗口跳转日志核对关于页外链。最后运行 `python checks/remove_last.py`，删除测试包内最后一个服务商并检查历史记录。

本地 WebView 渲染界面。Java 负责网络、图片选择和加密存储。构建依赖上级目录的 assets，包括 Lucide 和 Lobe 图标及许可证。

在 client 目录使用 PowerShell 7、Node.js、JDK 25 和 Android SDK 36（build-tools 36.1.0）运行 `pwsh -NoProfile -File package.ps1`。签名材料保存在当前 Windows 用户的 %LOCALAPPDATA%\MoriBuild，更新同包名 APK 需要相同签名。请妥善保管，勿上传。

使用 `-TestBuild` 生成独立的 app.mori.mobile.test 包，仅该包允许 HTTP 回环地址并开启 WebView 调试。在专用模拟器安装 build/Mori-test/Mori-test.apk，设置 ANDROID_SERIAL 后运行 `python checks/emulator.py`，需要 websocket-client。脚本清空模拟器中的测试包数据，使用本机 18693 和 19897 端口，测试完成后解除映射。
