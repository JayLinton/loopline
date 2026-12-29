<p align="center">
  <img src="docs/loopline.svg" alt="Loopline" width="84" height="84">
</p>

<h1 align="center">Loopline</h1>
<p align="center"><a href="README.md">简体中文</a> · <strong>English</strong></p>

<p align="center"><strong>Bring your own API key and switch between AI models on Android.</strong></p>
<p align="center">
  <a href="https://github.com/JayLinton/loopline/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/JayLinton/loopline?label=APK&style=flat-square&color=c94a29"></a>
  <img alt="Android 9+" src="https://img.shields.io/badge/Android-9%2B-222529?style=flat-square&logo=android">
  <img alt="18 providers" src="https://img.shields.io/badge/Providers-18-526d93?style=flat-square">
  <img alt="Chinese and English" src="https://img.shields.io/badge/UI-ZH%20%C2%B7%20EN-545964?style=flat-square">
  <a href="https://github.com/JayLinton/loopline/releases"><img alt="Downloads" src="https://img.shields.io/github/downloads/JayLinton/loopline/total?style=flat-square&color=357866"></a>
  <a href="https://github.com/JayLinton/loopline/commits/master"><img alt="Last commit" src="https://img.shields.io/github/last-commit/JayLinton/loopline?style=flat-square&color=595b76"></a>
</p>

<p align="center"><a href="https://github.com/JayLinton/loopline/releases/latest"><strong>Download the APK</strong></a> · <a href="#get-started">Get started</a> · <a href="#build-from-source">Build from source</a></p>

![A conversation in light mode, the reasoning slider in dark mode and the model picker](docs/overview.png)

## Why Loopline?

**Know which provider you’re using.** Bring your keys to 18 presets or a custom endpoint. No Loopline account is required. The picker groups identical model names by provider, expands the active group and remembers reasoning levels per model.

**Keep the first answer.** Regenerate a reply, then use the arrows below it to compare versions. Search across chats or tap **More → Find in chat** below a reply to jump to a highlighted passage. Scroll up while a reply streams and keep your place.

**Read on a small screen.** Formulas and syntax highlighting work offline. Wrap code, expand a table to full screen, copy it into a spreadsheet or export CSV. The Android APK is under 1 MiB.

**Choose what travels with the next message.** Long-press a message to start context there. Clear or restore context under **＋ → Context** without deleting the transcript. You can also leave provider keys out of encrypted backups.

## Take a conversation in a new direction

Curious how another model would answer the same question? Long-press a message, start a branch and tap the model name at the top. Your original chat stays intact.

| What you want to do | How Loopline helps |
| --- | --- |
| Start each chat with a favorite model | Choose **Settings → Default model**. Switching models at the top of a chat affects only that conversation. |
| Tell identical model names apart | Group models by provider and rename them without changing the API request ID. |
| Read a long answer | Expand reasoning summaries when available, read Markdown tables and code, or select a passage to quote. |
| Ask about a picture | Take or pick a photo and send it to a model that accepts images. |
| Switch apps while waiting | Enable background generation to keep receiving a reply through an Android foreground service. |
| Move to a new device | Export a password-protected backup and restore it on your other phone. |

## Get started

1. Download the APK from [Releases](https://github.com/JayLinton/loopline/releases/latest). You need Android 9 or later. Keep Android System WebView up to date.
2. Add a provider. Choose from 18 alphabetically sorted presets, including Xiaomi MiMo and MiniMax, or enter a custom endpoint. Loopline supports OpenAI-compatible Chat Completions, Anthropic Messages and the native Gemini API.
3. Enter your API key, fetch models, select the ones you want and save the provider. Your provider bills usage to your account.

## Reasoning levels

![Automatic detection, a custom level selection and the in-chat slider](docs/reasoning.png)

**Automatic detection** starts with the levels reported by your provider. If those are missing, Loopline downloads the public [ModelInfo](https://modelinfo.dev/) catalog and matches model IDs and aliases on your device. For example, `deepseek-v4-flash` matches `deepseek-flash` and offers Low, High and Max. Loopline caches the directory for 24 hours and keeps the previous copy if a refresh fails. When neither source provides an answer, it estimates levels from the protocol and model ID.

**Custom levels** let you tailor the slider to a provider that only accepts a subset of the available options. Open a provider, tap a model name, choose **Custom** and select the levels. Save both the model and the provider. Your choices survive catalog refreshes. Switch back to **Automatic** to remove the override, or clear all levels to omit reasoning parameters.

> Providers determine which levels work. Screenshots show sample conversations and settings on an Android emulator.

**Model capabilities** list input and output types separately. Provider data comes first, with missing fields filled from ModelInfo. You can override these labels in model details. Editing them does not enable additional attachment types.

## Usage and storage

- **Usage** shows monthly replies, active days, and input and output tokens. Tap either filter to choose a provider or model. With all providers selected, each model lists its provider underneath. Tap a date for daily totals. Totals start in 0.16.0 and include successful regenerations. Provider and model filters cover replies since 0.17.0. You can hide reply token counts in **Settings → Chat preferences**. An ≈ indicates an estimate. Branch copies do not count. The estimate count covers replies with incomplete usage data. Refer to your provider for billing.
- **Trash** keeps deleted chats for 30 days by default. Tap **Days to keep** to pick 7, 14, 30 or 90 days in a bottom sheet or enter any value from 1 to 365. If a shorter period would delete items immediately, you can review the count before confirming. Restoring a chat brings back images, bookmarks and answer versions. Removed draft images open in a new draft. Items that expire while the app is closed are removed on the next launch. Existing backup files are unaffected.
- **Storage** shows app, data and cache sizes reported by Android. Clear web, model catalog and release caches without touching chats, Trash, keys or settings.

## Privacy and backups

- API keys, chats and images are encrypted on the device. Loopline requires no separate account and has no cloud sync.
- **Settings → Chat preferences → Cross-provider context** defaults to Always include. Ask every time prompts before each request containing another provider’s history. Automatic isolation keeps the transcript on your device and sends only the current provider’s history and new input.
- **＋ → Files** accepts one PDF, UTF-8 TXT or Markdown file per message, up to 4 MiB. Web search is on by default for new chats. If your gateway only supports Chat Completions, tap the globe in the composer to turn search off before sending. Sources stay with the reply. Search requires Responses, Anthropic or Gemini tool support and may cost extra.
- Upgrades migrate local data to SQLite and verify the result before removing the old file. Messages, attachments, providers and keys are individually encrypted.
- The public catalog download includes no API key, endpoint, model name or conversation. Checking for updates or opening release notes contacts GitHub.
- The context meter estimates usage and assumes 32K when the provider omits its limit. It appears at 80%. By default, at 85% Loopline uses local excerpts of older text and omits older images. You can turn this off.
- Backups include Trash and usage statistics, plus API keys by default. Select **Exclude API keys** to enter them again after restoring. This does not redact secrets in your own messages. Protect the file and password. Back up before uninstalling. Restoring replaces current app data.

## Build from source

Loopline uses Java, Android WebView and bundled HTML, CSS and JavaScript. On Windows, install PowerShell 7, Node.js, JDK 25, Android SDK 36 and Build Tools 36.1.0. From the repository root, run the following commands.

```powershell
Set-Location client
pwsh -NoProfile -File package.ps1
```

The APK appears in `client`. A local build uses your own signing key and cannot update an official build in place. Use `-TestBuild` for a separate test app. See the [developer notes in Chinese](client/README.md#开发) for emulator tests.

Thanks to [Lucide](assets/lucide-LICENSE), [Lobe Icons](assets/lobe-LICENSE), [markdown-it](client/vendor/markdown-it/LICENSE), [KaTeX](client/vendor/katex/LICENSE), [highlight.js](client/vendor/highlight/LICENSE) and [ModelInfo](https://modelinfo.dev/).
