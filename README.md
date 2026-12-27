# AI Web Dock

English | [简体中文](README.zh-CN.md)

An Obsidian community plugin that puts an OpenAI-compatible AI chat and a built-in web browser in one dock. On desktop and tablet it lives in the right sidebar; on phones it opens as a resizable split view below the current note.

[![Latest release](https://img.shields.io/github/v/release/hoyin-law/obsidian-ai-web-dock)](https://github.com/hoyin-law/obsidian-ai-web-dock/releases/latest)

![Desktop: AI chat in the right sidebar](docs/screenshots/desktop-chat.png)

![Mobile: 50:50 split between the current note and the AI panel](docs/screenshots/mobile-split.png)

> Screenshots use a local mock API and sample notes. They do not contain a real API key or real user data.

## Features

### AI chat

- Connect to any OpenAI-compatible Chat Completions API by setting the base URL, API key, and model ID.
- Quick-fill presets for DeepSeek, OpenAI, OpenRouter, and Ollama (endpoint plus an example model; use a model available to your account).
- SSE streaming with automatic fallback to Obsidian `requestUrl` when a streaming request fails before producing text.
- Markdown rendering through Obsidian's own renderer, theme-aware styling, and code-block copy support.
- Stop generation, start a new conversation, copy an answer, or insert an answer into the current note.
- Optionally attach the active Markdown note as reference material (truncated at 16,000 characters).
- Conversation history and the last failed prompt are handled locally; errors restore the prompt or preserve the partial answer.
- A connection test in settings validates the endpoint, key, and model.

### Built-in browser

- Address bar accepts URLs or search terms; non-URL text is sent to Bing.
- Back, forward, reload/stop, home, and open-in-system-browser controls.
- On desktop, pages run in Electron `webview` with persistent cookies in the `persist:ai-web-dock` session.
- On mobile, pages use an `iframe`. Some sites refuse embedding and may render blank without an error, so a hint bar points to the external-browser button.

![Mobile: embedded browser tab using an iframe](docs/screenshots/mobile-browser.png)

### Phone split view

- The current note is **not** covered by a full-screen panel: the top half remains Obsidian's native editor.
- Default split: 50% note / 50% AI and web panel.
- Drag the handle at the top of the panel to resize. The note can take 18%–70% and the panel 30%–82%.
- Double-tap the handle (double-click on desktop) to restore 50:50. The left chevron collapses the panel; the right chevron expands it.
- Tapping the note collapses the panel into a floating **AI / 网页** pill. Tap the pill to return to the previous split.
- Below 280px, the panel switches to a compact layout that hides the model row and tightens spacing while keeping tabs and the composer available.
- The last split ratio is saved.

## Installation

**Community directory status:** listed. View the [Obsidian Community listing](https://community.obsidian.md/plugins/ai-web-dock).

### Install from Obsidian

In Obsidian, open **Settings → Community plugins → Browse**, search for **AI Web Dock**, and install it. You can also open the [community listing](https://community.obsidian.md/plugins/ai-web-dock) and choose **Add to Obsidian**. If the in-app browser has not picked up the new entry yet, use a manual installation below.

### Manual installation

1. Open the [latest release](https://github.com/hoyin-law/obsidian-ai-web-dock/releases/latest).
2. Download the release assets: `main.js`, `manifest.json`, and `styles.css`.
3. Put them in your vault at:

   ```text
   <your vault>/.obsidian/plugins/ai-web-dock/
   ```

4. Reload Obsidian, open **Settings → Community plugins**, enable community plugins, and turn on **AI Web Dock**.
5. Click the sparkles ribbon icon, or run **Open AI and web panel** from the command palette.

The three required files in that folder are:

```text
ai-web-dock/
├── main.js
├── manifest.json
└── styles.css
```

## Configuration

Open **Settings → AI Web Dock**:

| Setting | Purpose |
| --- | --- |
| Quick fill | Fill a common base URL and example model without changing the API key |
| API Base URL | For example `https://api.deepseek.com/v1`; `/chat/completions` is appended automatically |
| API Key | Stored only in local plugin data; masked in the settings field |
| Model | A model ID supported by your service, such as `deepseek-chat` |
| Connection test | Sends a very short request to validate endpoint, key, and model |
| System prompt | Sent as the system message on every request |
| Temperature / Max output tokens | Controls randomness and maximum answer length |
| Streaming | When disabled, all requests use Obsidian `requestUrl`; compatibility improves but answers are not incremental |
| Mobile split ratio | Reset the ratio to 50:50 |

The default values point to DeepSeek's API and an example model. They are only defaults: the plugin is not tied to one vendor.

## Usage tips

- Click **Attach current note** under the composer before asking for the AI to see the active Markdown note. Without it, note content is not sent.
- Copy copies the answer's Markdown text. **Insert into current note** adds it at the cursor position in the active Markdown note (undo with `Cmd/Ctrl+Z`).
- On phones, tap the note to collapse the panel and tap the floating pill to restore it.
- Browser page content is not sent to AI automatically in this version. Copy relevant text into the chat if you want AI to use it.

## Network use, privacy, and disclosures

AI Web Dock is an independent community plugin, not affiliated with Obsidian.

- **Remote services:** The plugin connects only to (1) the OpenAI-compatible API endpoint configured by the user, (2) Bing when the user enters a search query, and (3) websites the user opens in the built-in browser. The plugin operates no server of its own.
- **What is sent to AI:** The conversation text and, when enabled, the active note text are sent to the configured API provider. The current note is never sent unless the attach option is enabled.
- **Credentials and history:** The API key and conversation history are stored in plaintext in `<vault>/.obsidian/plugins/ai-web-dock/data.json`. Do not publish or share this file. Sync tools may copy it.
- **Browser data:** Website cookies are handled by the Electron/WebView session for the built-in browser.
- **No telemetry, advertising, analytics, or self-update:** The plugin contains none of these.
- **Files outside the vault:** The plugin does not access files outside the Obsidian vault.
- The UI is currently Chinese; the plugin works with any model that accepts Chinese prompts or with an English system prompt.

## Known limitations

- Phone split view is an **in-app** split view, not an OPPO/system-level multi-app split. It does not reimplement the Obsidian editor.
- Mobile browsing uses an `iframe` and is subject to `X-Frame-Options` and CSP restrictions. Complex sites, sign-in flows, or Google search may not embed. Desktop browsing uses Electron `webview` and is less restricted, though some sites still restrict embedded browsers.
- Only text chat over OpenAI-compatible Chat Completions is supported. Images, tool calling, voice, and multiple conversation threads are not implemented.
- Note context includes the entire active Markdown note, truncated at 16,000 characters. Selection-only or multi-note context is not supported yet.
- External links inside AI answers follow Obsidian's link handling settings.

## Verification

- Manually loaded and tested in **Obsidian 1.16.2** on macOS.
- Desktop verification covered the right sidebar, SSE streaming, `requestUrl` non-streaming requests, automatic fallback, attaching the current note, Markdown rendering, stopping generation, inserting into a note, and error recovery.
- Mobile verification used Obsidian's built-in **Mobile Emulation** so the real `Platform.isPhone` branch ran. It covered the 50:50 split, dragging, double-tap reset, panel focus, note-focus collapse, restoring from the floating pill, switching to the browser tab, and the `iframe` fallback.
- **Not yet verified on a physical Android/iOS device or inside OPPO's system split-screen environment** (system gestures, safe areas, and keyboard behavior may still need adjustment).
- 18 automated logic tests pass, covering SSE parsing, URL normalization, streaming/non-streaming calls, fallback, error handling, browser input parsing, and split-ratio limits.

## Development

Requires Node.js 20+ and pnpm.

```bash
pnpm install
pnpm dev      # watch and rebuild main.js
pnpm build    # type-check and production build
pnpm test     # Node's test runner via tsx
pnpm lint     # eslint-plugin-obsidianmd
```

Copy the built `main.js`, `manifest.json`, and `styles.css` into `<vault>/.obsidian/plugins/ai-web-dock/`, then reload the plugin. The repository also includes a local mock API and test page:

```bash
node scripts/mock-server.mjs
```

It serves an OpenAI-compatible endpoint and `/test-page` on `127.0.0.1:8765`. `scripts/obsidian-cdp.mjs` is a QA helper and is not part of the plugin runtime.

## License

[MIT](LICENSE)
