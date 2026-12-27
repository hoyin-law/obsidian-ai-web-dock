# AI Web Dock

[English](README.md) | 简体中文

一个面向 Obsidian 的 AI 对话 + 内置网页插件。

AI Web Dock 是独立的社区插件，与 Obsidian 官方无关。

- **桌面 / 平板**：从右侧栏打开，AI 对话和网页共用一个侧栏入口。
- **手机**：参考 OPPO 分屏交互，在当前笔记下方打开 AI / 网页面板；默认 50:50，可拖动中间手柄调整。
- **AI**：通过 OpenAI 兼容的 Chat Completions API 接入，支持流式输出、失败自动回退、停止生成和继续对话。

![桌面端：右侧栏中的 AI 对话](docs/screenshots/desktop-chat.png)

![手机端：当前笔记 + AI 面板的 50:50 分屏](docs/screenshots/mobile-split.png)

> 截图中展示的是本地 mock 服务和示例笔记，不是真实 API Key 或真实用户数据。

## 功能

### AI 对话

- 自定义 API Base URL、API Key、模型 ID。
- 内置 DeepSeek、OpenAI、OpenRouter、Ollama 的快速填入项（只是接口地址和示例模型，请按自己账号实际可用的模型修改）。
- SSE 流式输出，回答逐段出现；流式请求失败时会自动回退到 Obsidian `requestUrl` 的普通请求。
- 回答使用 Obsidian 的 Markdown 渲染器，支持标题、列表、代码块、表格等，并自动适配当前主题。
- 支持**停止生成**、**新对话**、复制回答、插入到当前笔记。
- 发送时可以选择「附带当前笔记」，把笔记内容作为参考资料（超过 16000 字符会截断）。
- 对话记录和最后一条提问会保存在当前仓库；出现错误会保留已生成部分或把问题放回输入框。
- 设置页有「测试连接」，可以先验证地址、Key、模型是否可用。

### 内置网页

- 地址栏支持网址和搜索词：网址直接打开，其他内容用 Bing 搜索。
- 后退、前进、刷新 / 停止、主页、外部浏览器打开。
- 桌面端使用 Electron 原生 `webview`，登录 cookie 持久化在 `persist:ai-web-dock` 会话中。
- 手机端使用 `iframe` 内嵌，部分网站即使页面为空也不会报错，所以会显示提示条；遇到禁止嵌入的站点请用右上角的外部打开按钮。

![手机端：网页页签使用 iframe 内嵌](docs/screenshots/mobile-browser.png)

### 手机分屏

手机端不是盖住整个 Obsidian，而是把插件面板固定在屏幕下方，**上半屏仍然是当前笔记的原生编辑器**。

- 默认比例：上方笔记 50%，下方 AI / 网页面板 50%。
- 拖动面板顶部中间的手柄调整比例，范围是笔记 18%–70%、面板 30%–82%。
- 双击手柄恢复 50:50；手柄左侧的「⌃⌃」收起面板，右侧的「⌄⌄」把面板放大。
- 点击上半屏笔记会立即收起面板，进入专注笔记模式；此时右下角出现 **AI / 网页** 悬浮胶囊，点击即可回到刚才的分屏比例。
- 面板高度不足 280px 时自动进入紧凑布局，隐藏模型信息行、收紧留白，保留输入框和页签。
- 分屏比例会保存，下次打开沿用上次的位置。

## 安装

**社区目录状态：** 已上架。可查看 [Obsidian 社区目录页面](https://community.obsidian.md/plugins/ai-web-dock)。

### 通过 Obsidian 安装

在 Obsidian 中打开「设置 → 第三方插件 → 浏览」，搜索 **AI Web Dock** 并安装。也可以打开[社区目录页面](https://community.obsidian.md/plugins/ai-web-dock)点击 **Add to Obsidian**。如果客户端里的插件列表尚未同步到新条目，可以使用下面的手动安装方式。

### 手动安装

1. 打开 [最新 Release](https://github.com/hoyin-law/obsidian-ai-web-dock/releases/latest)。
2. 下载 Release 里的三个资产：`main.js`、`manifest.json`、`styles.css`。
3. 把文件放到你的仓库：

   ```text
   <你的仓库>/.obsidian/plugins/ai-web-dock/
   ```

   该目录里最终应该有：

   ```text
   ai-web-dock/
   ├── main.js
   ├── manifest.json
   └── styles.css
   ```

3. 重新加载 Obsidian，打开「设置 → 第三方插件」，开启第三方插件并启用 **AI Web Dock**。
4. 点击左侧功能区的 ✨ 图标，或者在命令面板执行 **打开 AI 与网页面板**。

如果 Obsidian 提示第三方插件安全确认，需要你自己确认信任。插件源码和构建产物都在这份仓库里，方便先审查再启用。

## 配置 AI

打开 Obsidian 设置 → AI Web Dock：

| 设置 | 说明 |
| --- | --- |
| 快速填入 | 填入一组常见的 Base URL + 示例模型，不会改 API Key |
| API Base URL | 例如 `https://api.deepseek.com/v1`，程序会自动追加 `/chat/completions` |
| API Key | 只保存在本机插件数据中，密码框输入 |
| 模型 | 服务实际支持的模型 ID，例如 `deepseek-chat` |
| 连接测试 | 发送一条极短请求验证配置 |
| 系统提示词 | 每次请求作为 system 消息发送 |
| 温度 / 最大输出 token | 控制随机性和单次回答长度 |
| 流式输出 | 关闭后全部走 Obsidian `requestUrl`，兼容性更稳但不再逐字出现 |
| 手机分屏比例 | 可一键重置为 50:50 |

默认填入的是 DeepSeek 的接口地址和示例模型；你可以在设置里换成任意支持 OpenAI Chat Completions 格式的服务。插件不绑定某个厂商，也不代管 API Key。

## 使用建议

- 用右侧栏的 **AI 对话** 做总结、提问和改写；用 **网页** 快速查文档或资料。
- 提问前点击输入框下的「附带当前笔记」，AI 才能看到当前 Markdown 笔记全文；不点则不会发送笔记内容。
- 回答下方的复制按钮复制 Markdown 文本；「插入到当前笔记」会在当前光标处插入内容，可用 `Cmd/Ctrl+Z` 撤销。
- 手机上点击笔记会收起面板；点击右下角悬浮胶囊恢复。需要看完整笔记时，这是最直接的切换方式。
- 浏览器页面内容**不会自动发送给 AI**，当前版本需要你自己复制要点或把问题粘贴到 AI 对话中。

## 已知限制

- 手机分屏是**应用内分屏**，不是 OPPO 系统的跨应用分屏，也不会把 Obsidian 编辑器重新渲染成另一套界面。
- 手机浏览器使用 `iframe`，受目标网站的 `X-Frame-Options` / CSP 限制；登录、Google 搜索等复杂站点可能无法内嵌。桌面端不受普通 iframe 限制，但个别站点仍可能限制 Electron。
- 桌面端网页是独立的 `webview` 会话；手机端使用系统 WebView 的 iframe，登录状态由平台管理。
- 当前只支持 OpenAI 兼容 Chat Completions 的文本对话；不包含图片输入、工具调用、语音、多会话列表。
- 附带当前笔记时读的是当前打开的 Markdown 笔记全文，不支持只附带选区/多个笔记；超过 16000 字符会截断。
- AI 回答中的外部链接可能受 Obsidian 的链接处理设置影响。

## 验证情况

- 已在 macOS 上的 **Obsidian 1.16.2** 中实际加载插件。
- 桌面端实测：右侧栏、流式 SSE、`requestUrl` 非流式请求、自动回退、附带当前笔记、Markdown 渲染、停止生成、插入当前笔记、错误回滚。
- 手机端实测：用 Obsidian 自带 Mobile Emulation 切换真实 `Platform.isPhone` 分支；验证了 50:50 分屏、拖动、双击复位、面板展开、点击笔记收起、悬浮胶囊恢复、面板内切到网页，以及手机端 `iframe` 回退路径。
- **尚未在真实 Android / iOS 设备或 OPPO 系统分屏环境中验证系统手势、安全区和键盘弹起细节。**
- 自动化逻辑测试覆盖 18 个用例，覆盖 SSE 解析、请求 URL 规范化、流式/非流式调用、回退、错误处理、浏览器输入解析和分屏比例限制。

## 网络使用、隐私与披露

AI Web Dock 不运营自己的服务器。

- **远程服务：** 插件只连接（1）用户配置的 OpenAI 兼容 API 地址，（2）用户输入搜索词时的 Bing，（3）用户在内置浏览器中打开的网站。
- **发送给 AI 的内容：** 对话文本，以及开启「附带当前笔记」时的当前笔记全文。不开启时不会发送笔记内容。
- **不包含遥测、广告、统计或自动更新。**
- **不访问仓库以外的文件。**

- API Key 和对话记录保存在：

  ```text
  <你的仓库>/.obsidian/plugins/ai-web-dock/data.json
  ```

- 它们是**明文**保存的，请不要把 `data.json` 或整个 `.obsidian` 公开分享。
- AI 对话只发送给你配置的 API 地址；附带当前笔记时，笔记内容也会发送给该服务。
- 网页访问产生的 cookie 由 Obsidian / Electron 的对应会话保存。
- 如果使用仓库同步或公开 Git 仓库，请确认 `.obsidian/plugins/ai-web-dock/data.json` 没有被提交。

## 开发

需要 Node.js 20+ 和 pnpm。

```bash
pnpm install
pnpm dev      # 监听并重新打包 main.js
pnpm build    # 类型检查 + 生产构建
pnpm test     # Node 内置测试运行器（tsx）
pnpm lint     # eslint-plugin-obsidianmd
```

构建后把 `main.js`、`manifest.json`、`styles.css` 复制到测试仓库的 `.obsidian/plugins/ai-web-dock/`，重载插件即可。

仓库还包含一个本地 mock 服务，用来手动验证 AI 流式对话和网页嵌入：

```bash
node scripts/mock-server.mjs
```

它会在 `127.0.0.1:8765` 提供一个 OpenAI 兼容接口和一个 `/test-page` 页面。`scripts/obsidian-cdp.mjs` 是开发时的 Obsidian 远程调试辅助脚本，不属于插件运行时。

## 许可

MIT
