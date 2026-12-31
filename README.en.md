<p align="center">
  <img src="docs/loopline.svg" alt="Loopline" width="84" height="84">
</p>

<h1 align="center">Loopline</h1>
<p align="center"><a href="README.md">简体中文</a> · <strong>English</strong></p>

<p align="center"><strong>A lightweight, elegant cross-platform AI client. Bring your own API key and switch models freely within a single conversation.</strong></p>

<p align="center">
  <a href="https://github.com/JayLinton/loopline/releases/tag/v0.26.3"><img alt="Windows 0.7.1" src="https://img.shields.io/badge/Windows-0.7.1-365c92?style=flat-square"></a>
  <a href="https://github.com/JayLinton/loopline/releases/tag/v0.26.3"><img alt="Android 0.26.3" src="https://img.shields.io/badge/Android-0.26.3-28705b?style=flat-square&logo=android&logoColor=white"></a>
  <a href="LICENSE"><img alt="License: Apache 2.0" src="https://img.shields.io/badge/License-Apache%202.0-386b61?style=flat-square"></a>
  <img alt="18 providers" src="https://img.shields.io/badge/Providers-18-565e73?style=flat-square">
  <img alt="Chinese and English" src="https://img.shields.io/badge/UI-ZH%20%C2%B7%20EN-545964?style=flat-square">
  <a href="https://github.com/JayLinton/loopline/releases"><img alt="Downloads" src="https://img.shields.io/github/downloads/JayLinton/loopline/total?style=flat-square&color=c94a29"></a>
  <a href="https://github.com/JayLinton/loopline/commits/master"><img alt="Last commit" src="https://img.shields.io/github/last-commit/JayLinton/loopline?style=flat-square&color=595b76"></a>
</p>

<p align="center"><a href="https://github.com/JayLinton/loopline/releases/download/v0.26.3/Loopline-0.7.1-x64-setup.exe"><strong>Windows installer</strong></a>　·　<a href="https://github.com/JayLinton/loopline/releases/download/v0.26.3/Loopline-0.7.1-x64-standalone.zip">Standalone ZIP</a>　·　<a href="https://github.com/JayLinton/loopline/releases/download/v0.26.3/Loopline-0.26.3.apk"><strong>Android APK</strong></a></p>

![Loopline showing code on Windows and reasoning controls on Android](docs/loopline-platforms.png)

## Why Loopline?

**Ask a question without leaving your document.** On Windows, even with the main window minimized or in the tray, press <kbd>Ctrl</kbd> + <kbd>Alt</kbd> + <kbd>Space</kbd> to open Quick question over your work. Get a quick edit, then return to writing or open the conversation in the main window. [Try the interactive demo](https://loopline.thelinai.com/#ask-heading).

**Small downloads, built-in system features.** The Windows installer is **6.83 MB** and the Android APK is **710 KB**. Loopline uses WebView2 and Android System WebView instead of bundling a browser engine. Windows has native app windows and tray controls. On Android, pick photos from your gallery and keep a reply running in the background.

**A layout that fits the screen.** Set your reading width on desktop. On mobile, translucent menus keep the conversation in view. Light and dark themes carry through from message text to code blocks and formulas.

**Try a different model without losing an answer.** Branch from a message and continue with another model. Compare regenerated answers and bookmark a specific version. The picker groups models by provider so you can tell identical names apart.

**Find your place in a long chat.** Jump to a question from the outline or search for a phrase. Scroll up while a reply streams and keep your place. Read highlighted code with line wrapping, render equations locally and export tables to CSV.

**Choose which messages to send.** Start context at a particular message or keep just the latest turns. By default, switching providers includes prior context. Choose to ask every time or isolate providers in Chat preferences. Chats are encrypted on your device. No Loopline account is required.

## Get started

| Platform | Downloads | Requirements |
| --- | --- | --- |
| [Windows 0.7.1](https://github.com/JayLinton/loopline/releases/tag/v0.26.3) | [Installer](https://github.com/JayLinton/loopline/releases/download/v0.26.3/Loopline-0.7.1-x64-setup.exe) · [Standalone ZIP](https://github.com/JayLinton/loopline/releases/download/v0.26.3/Loopline-0.7.1-x64-standalone.zip) | x64 with WebView2 |
| [Android 0.26.3](https://github.com/JayLinton/loopline/releases/tag/v0.26.3) | [Download APK](https://github.com/JayLinton/loopline/releases/download/v0.26.3/Loopline-0.26.3.apk) | Android 9 or later |

Windows builds are unsigned. Extract the ZIP and launch `Loopline.exe`. Both builds share the same local profile for your Windows account. Quit the previous version from the tray before upgrading.

1. Open **Settings → Model providers** and choose one of 18 presets or specify a custom endpoint.
2. Enter your API key, fetch the model list, select the models you use and save. You can also enter a model ID manually.
3. Pick a model at the top of the chat. Loopline supports OpenAI Chat Completions and Responses, plus native Anthropic and Gemini APIs. File input and web search depend on the provider, model and account permissions. Your provider bills you for usage.

## On Windows

- **Run several chats at once.** The sidebar marks ongoing and unread replies. Right-click for actions, Ctrl-click to select multiple chats and drag to reorder within a group.
- **Sync between Windows and Android.** Open Settings → Device sync, connect your WebDAV folder and choose chats and files, bookmarks, provider profiles or preferences. Click Sync now to transfer end-to-end encrypted changes. Provider API keys stay local by default. Turn on Sync API keys on both devices to include them. Turning it off leaves previously synced keys on the server. Back up first, as deletions also sync.
- **Choose the menu surface.** Select Glass, System or Solid in Appearance. Glass works on Windows 10 even when Windows transparency is off.
- **Customize shortcuts.** Rebind Quick question and other actions in Settings. Loopline flags conflicts and can restore the defaults.
- **Work with screenshots and files.** Drop in a file, paste and annotate a screenshot, or expand the editor for long prompts. Choose from three reading widths.

[Windows guide, shortcuts and build instructions in Chinese](desktop/README.md)

## On Android

Share a link, photo or PDF to Loopline and review the draft before sending. Turn a reply into an image to save or share. Long-press the app icon for a new chat, or long-press a chat to pin or delete several at once.

Pick images from the gallery, swipe between them, pinch to zoom and swipe down to dismiss. Long-press a message to select text, quote it or start a branch. Enable background generation to keep receiving replies while using other apps.

![Android chat, reasoning slider and model picker](docs/overview.png)

## Reasoning levels

Providers supply reasoning levels and input/output capabilities when available. Each field has an in-app multi-select menu. Tap **Reset** to clear overrides and restore detected values. Reasoning levels are saved per model.

> Providers determine which levels work. Screenshots show demo conversations on a Windows test build and an Android emulator.

**Model capabilities** list input and output types separately. Provider data comes first, with missing fields filled from the public model catalog. You can adjust the selected values in model details. Editing them does not enable additional attachment types.

## Android usage and storage

- **Usage** shows monthly replies, active days, and input and output tokens. Tap either filter to choose a provider or model. With all providers selected, each model lists its provider underneath. Tap a date for daily totals. Totals start in 0.16.0 and include successful regenerations. Provider and model filters cover replies since 0.17.0. You can hide reply token counts in **Settings → Chat preferences**. An ≈ indicates an estimate. Branch copies do not count. The estimate count covers replies with incomplete usage data. Refer to your provider for billing.
- **Trash** keeps deleted chats for 30 days by default. Tap **Days to keep** to pick 7, 14, 30 or 90 days in a bottom sheet or enter any value from 1 to 365. If a shorter period would delete items immediately, you can review the count before confirming. Restoring a chat brings back images, bookmarks and answer versions. Removed draft images open in a new draft. Items that expire while the app is closed are removed on the next launch. Existing backup files are unaffected.
- **Storage** shows app, data and cache sizes reported by Android. Clear web, model catalog and release caches without touching chats, Trash, keys or settings.

## Android privacy and backups

- API keys, chats and images are encrypted on the device. No Loopline account is required. Android 0.25.0 and later can share the same WebDAV library as Windows.
- **Settings → Chat preferences → Cross-provider context** defaults to Always include. Ask every time prompts before each request containing another provider’s history. Automatic isolation keeps the transcript on your device and sends only the current provider’s history and new input.
- **＋ → Files** accepts PDF, UTF-8 TXT and Markdown documents, up to 10.49 MB per file and 33.55 MB per request. Web search availability depends on model capabilities. Override detection in model details. Providers may charge for searches.
- Upgrades migrate local data to SQLite and verify the result before removing the old file. Messages, attachments, providers and keys are individually encrypted.
- The public catalog download includes no API key, endpoint, model name or conversation. Checking for updates or opening release notes contacts GitHub.
- The context meter estimates usage and assumes 32K when the provider omits its limit. It appears at 80%. By default, at 85% Loopline uses local excerpts of older text and omits older images. You can also keep recent turns only or disable compression.
- Backups exclude API keys by default. You can also omit images and files. Secrets typed in messages remain in the backup. Back up before uninstalling and keep the password safe. Import Android or Windows backups and choose to merge or replace local data.

## Move between devices

Open **Backup and restore** and export an encrypted `.loopline` file. Transfer it to the other device, import it and enter the backup password. API keys are excluded by default and attachments are optional. For ongoing sync between Android and Windows, use WebDAV. Windows appends imported records, so repeated imports can create duplicates. Android offers merge and replace options.

## Build from source

**Windows** uses Tauri 2, React, TypeScript and Rust. Install WebView2, Node.js, Rust MSVC and Visual Studio C++ Build Tools. From `desktop/`, run `npm ci` followed by `npm run tauri build`. See the [desktop guide](desktop/README.md).

**Android** uses Java, Android WebView and bundled HTML, CSS and JavaScript. On Windows, install PowerShell 7, Node.js, JDK 25, Android SDK 36 and Build Tools 36.1.0. From the repository root, run the following commands.

```powershell
Set-Location client
pwsh -NoProfile -File package.ps1
```

The APK appears in `client`. A local build uses your own signing key and cannot update an official build in place. Use `-TestBuild` for a separate test app. See the [developer notes in Chinese](client/README.md#开发) for emulator tests.

Thanks to [Lucide](assets/lucide-LICENSE), [Lobe Icons](assets/lobe-LICENSE), [markdown-it](client/vendor/markdown-it/LICENSE), [KaTeX](client/vendor/katex/LICENSE) and [highlight.js](client/vendor/highlight/LICENSE).

The desktop app uses [Geist](desktop/public/assets/geist-LICENSE). Both apps include a condensed [ModelInfo catalog by Owlbay and contributors](client/vendor/modelinfo-LICENSE).

## License

Loopline’s original code is licensed under the [Apache License 2.0](LICENSE). Third-party code, fonts, icons and model data remain under their respective licenses, linked above.

## Community links

[LINUX DO](https://linux.do/) · Where possible begins.
