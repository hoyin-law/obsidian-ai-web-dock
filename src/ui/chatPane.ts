import {
  Component,
  MarkdownRenderer,
  MarkdownView,
  Notice,
  setIcon,
} from "obsidian";
import type AiWebDockPlugin from "../main";
import { AiAbortError, requestChat } from "../ai/client";
import { buildApiMessages, noteContextMessage } from "../ai/sse";
import type { ChatMessage } from "../types";

const QUICK_PROMPTS: ReadonlyArray<{
  label: string;
  prompt: string;
  needsNote: boolean;
}> = [
  {
    label: "总结当前笔记",
    prompt: "请总结当前笔记的核心观点，并列出三个要点。",
    needsNote: true,
  },
  {
    label: "整理成提纲",
    prompt: "请把当前笔记整理成结构清晰的提纲，保留重要细节。",
    needsNote: true,
  },
  {
    label: "给我下一步建议",
    prompt: "基于当前笔记，请给我三条具体、可执行的下一步建议。",
    needsNote: true,
  },
];

function createId(prefix: string): string {
  const random = Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now().toString(36)}-${random}`;
}

export class ChatPane {
  private readonly plugin: AiWebDockPlugin;
  private readonly rootEl: HTMLElement;
  private readonly messagesEl: HTMLElement;
  private readonly errorEl: HTMLElement;
  private readonly inputEl: HTMLTextAreaElement;
  private readonly sendButton: HTMLButtonElement;
  private readonly attachButton: HTMLButtonElement;
  private readonly modelEl: HTMLElement;
  private readonly statusDotEl: HTMLElement;

  private messages: ChatMessage[];
  private attachNote = false;
  private isStreaming = false;
  private abortController: AbortController | null = null;
  private runId = 0;
  private stickToBottom = true;
  private renderVersion = 0;
  private markdownComponents = new Map<string, Component>();

  constructor(plugin: AiWebDockPlugin, parent: HTMLElement) {
    this.plugin = plugin;
    this.messages = plugin.chatHistory.map((message) => ({ ...message }));
    this.rootEl = parent.createDiv({ cls: "aiwd-chat" });

    const meta = this.rootEl.createDiv({ cls: "aiwd-chat-meta" });
    const modelWrap = meta.createDiv({ cls: "aiwd-model" });
    this.statusDotEl = modelWrap.createSpan({ cls: "aiwd-status-dot" });
    this.modelEl = modelWrap.createSpan({ cls: "aiwd-model-name" });
    const newChatButton = meta.createEl("button", {
      cls: "aiwd-soft-btn aiwd-new-chat",
      attr: { type: "button", "aria-label": "开始新对话" },
    });
    const newChatIcon = newChatButton.createSpan({ cls: "aiwd-btn-icon" });
    setIcon(newChatIcon, "plus");
    newChatButton.createSpan({ text: "新对话" });
    newChatButton.addEventListener("click", () => this.newConversation());

    this.messagesEl = this.rootEl.createDiv({ cls: "aiwd-messages" });
    this.messagesEl.addEventListener("scroll", () => {
      this.stickToBottom =
        this.messagesEl.scrollTop + this.messagesEl.clientHeight >=
        this.messagesEl.scrollHeight - 36;
    });

    this.errorEl = this.rootEl.createDiv({ cls: "aiwd-error" });
    this.errorEl.hidden = true;

    const composer = this.rootEl.createDiv({ cls: "aiwd-composer" });
    const composerBox = composer.createDiv({ cls: "aiwd-composer-box" });
    this.inputEl = composerBox.createEl("textarea", {
      cls: "aiwd-input",
      attr: {
        rows: "1",
        placeholder: "问点什么… Enter 发送，Shift+Enter 换行",
        "aria-label": "向 AI 提问",
      },
    });
    const composerFooter = composerBox.createDiv({
      cls: "aiwd-composer-footer",
    });
    this.attachButton = composerFooter.createEl("button", {
      cls: "aiwd-attach",
      attr: {
        type: "button",
        "aria-pressed": "false",
        title: "把当前笔记全文作为参考资料发送给模型",
      },
    });
    const attachIcon = this.attachButton.createSpan({ cls: "aiwd-btn-icon" });
    setIcon(attachIcon, "file-text");
    this.attachButton.createSpan({ text: "附带当前笔记" });
    this.attachButton.addEventListener("click", () => this.toggleAttachNote());

    this.sendButton = composerFooter.createEl("button", {
      cls: "aiwd-send",
      attr: { type: "button", "aria-label": "发送", title: "发送" },
    });
    setIcon(this.sendButton, "arrow-up");
    this.sendButton.addEventListener("click", () => {
      if (this.isStreaming) {
        this.abortController?.abort();
      } else {
        void this.handleSend();
      }
    });

    this.inputEl.addEventListener("input", () => {
      this.autoGrow();
    });
    this.inputEl.addEventListener("keydown", (event) => {
      if (
        event.key === "Enter" &&
        !event.shiftKey &&
        !event.isComposing &&
        !this.isStreaming
      ) {
        event.preventDefault();
        void this.handleSend();
      }
    });

    this.refreshSettings();
    this.renderMessages();
  }

  refreshSettings(): void {
    const base = this.plugin.settings.apiBaseUrl.trim();
    const model = this.plugin.settings.model.trim();
    this.modelEl.setText(model || "尚未配置模型");
    this.modelEl.setAttribute("title", base ? `${base} · ${model}` : "尚未配置 API");
    this.statusDotEl.toggleClass("is-ready", Boolean(base && model));
    this.statusDotEl.setAttribute("aria-label", base && model ? "已配置" : "未配置");
    if (this.messages.length === 0) this.renderMessages();
  }

  focus(): void {
    this.inputEl.focus();
  }

  destroy(): void {
    this.runId++;
    this.abortController?.abort();
    this.unloadMarkdownComponents();
    this.rootEl.remove();
  }

  private configured(): boolean {
    return Boolean(
      this.plugin.settings.apiBaseUrl.trim() &&
        this.plugin.settings.model.trim(),
    );
  }

  private autoGrow(): void {
    this.inputEl.setCssProps({ height: "auto" });
    const next = Math.min(Math.max(this.inputEl.scrollHeight, 28), 150);
    this.inputEl.setCssProps({ height: `${next}px` });
  }

  private updateComposer(): void {
    this.sendButton.empty();
    setIcon(this.sendButton, this.isStreaming ? "square" : "arrow-up");
    this.sendButton.setAttribute(
      "aria-label",
      this.isStreaming ? "停止生成" : "发送",
    );
    this.sendButton.setAttribute(
      "title",
      this.isStreaming ? "停止生成" : "发送",
    );
    this.sendButton.toggleClass("is-stop", this.isStreaming);
  }

  private updateAttachButton(): void {
    this.attachButton.setAttribute(
      "aria-pressed",
      this.attachNote ? "true" : "false",
    );
    this.attachButton.toggleClass("is-active", this.attachNote);
  }

  private toggleAttachNote(): void {
    if (!this.attachNote) {
      const file = this.plugin.app.workspace.getActiveFile();
      if (!file || file.extension !== "md") {
        new Notice("请先打开一篇 Markdown 笔记。");
        return;
      }
    }
    this.attachNote = !this.attachNote;
    this.updateAttachButton();
  }

  private setError(message: string | null): void {
    if (!message) {
      this.errorEl.hidden = true;
      this.errorEl.empty();
      return;
    }
    this.errorEl.hidden = false;
    this.errorEl.empty();
    const icon = this.errorEl.createSpan({ cls: "aiwd-error-icon" });
    setIcon(icon, "circle-alert");
    this.errorEl.createSpan({ text: message });
  }

  private scrollToBottom(): void {
    this.messagesEl.scrollTop = this.messagesEl.scrollHeight;
  }

  private unloadMarkdownComponents(): void {
    for (const component of this.markdownComponents.values()) {
      component.unload();
    }
    this.markdownComponents.clear();
  }

  private renderEmptyState(): void {
    this.unloadMarkdownComponents();
    this.messagesEl.empty();
    const empty = this.messagesEl.createDiv({ cls: "aiwd-empty" });
    const icon = empty.createDiv({ cls: "aiwd-empty-icon" });
    setIcon(icon, "sparkles");
    empty.createEl("h3", { text: "问 AI，或顺手查资料" });
    if (!this.configured()) {
      empty.createEl("p", {
        cls: "aiwd-empty-desc",
        text: "先填写 OpenAI 兼容 API 的地址、模型和 Key，就可以在这里对话。",
      });
      const configure = empty.createEl("button", {
        cls: "aiwd-primary-btn",
        text: "打开设置",
        attr: { type: "button" },
      });
      configure.addEventListener("click", () => this.plugin.openSettings());
      return;
    }
    empty.createEl("p", {
      cls: "aiwd-empty-desc",
      text: "可以随时提问；切到上方「网页」还能直接查资料。",
    });
    const chips = empty.createDiv({ cls: "aiwd-empty-actions" });
    for (const item of QUICK_PROMPTS) {
      const chip = chips.createEl("button", {
        cls: "aiwd-chip",
        text: item.label,
        attr: { type: "button" },
      });
      chip.addEventListener("click", () => {
        if (item.needsNote) {
          const file = this.plugin.app.workspace.getActiveFile();
          if (!file || file.extension !== "md") {
            new Notice("请先打开一篇 Markdown 笔记。");
            return;
          }
          this.attachNote = true;
          this.updateAttachButton();
        }
        this.inputEl.value = item.prompt;
        this.autoGrow();
        this.inputEl.focus();
      });
    }
  }

  private renderMessages(): void {
    const version = ++this.renderVersion;
    this.unloadMarkdownComponents();
    this.messagesEl.empty();
    if (this.messages.length === 0) {
      this.renderEmptyState();
      return;
    }
    for (const message of this.messages) {
      this.appendMessageElement(message);
    }
    if (version === this.renderVersion && this.stickToBottom) {
      this.scrollToBottom();
    }
  }

  private appendMessageElement(message: ChatMessage): void {
    const article = this.messagesEl.createDiv({
      cls: `aiwd-msg aiwd-msg-${message.role}${
        message.incomplete ? " is-incomplete" : ""
      }`,
      attr: { "data-message-id": message.id },
    });
    const avatar = article.createDiv({ cls: "aiwd-avatar" });
    setIcon(avatar, message.role === "assistant" ? "bot" : "user");
    const body = article.createDiv({ cls: "aiwd-msg-body" });
    const surface = body.createDiv({ cls: "aiwd-msg-surface" });
    const content = surface.createDiv({ cls: "aiwd-msg-content" });
    const markdownEl = content.createDiv({ cls: "aiwd-md" });

    const component = new Component();
    component.load();
    this.markdownComponents.set(message.id, component);
    void MarkdownRenderer.render(
      this.plugin.app,
      message.content,
      markdownEl,
      "",
      component,
    ).catch(() => {
      markdownEl.setText(message.content);
    });

    if (message.incomplete) {
      surface.createDiv({
        cls: "aiwd-incomplete-note",
        text: "这次回答没有完整结束，已保留目前生成的部分。",
      });
    }

    const actions = body.createDiv({ cls: "aiwd-msg-actions" });
    if (message.notePath) {
      const chip = actions.createSpan({ cls: "aiwd-note-chip" });
      const chipIcon = chip.createSpan({ cls: "aiwd-btn-icon" });
      setIcon(chipIcon, "file-text");
      chip.createSpan({ text: "附带笔记" });
      chip.setAttribute("title", message.notePath);
    }
    this.addMessageAction(actions, "copy", "复制", async () => {
      try {
        await navigator.clipboard.writeText(message.content);
        new Notice("已复制。");
      } catch {
        new Notice("复制失败，请手动选择文本复制。");
      }
    });
    if (message.role === "assistant") {
      this.addMessageAction(actions, "file-plus", "插入到当前笔记", () =>
        this.insertIntoNote(message.content),
      );
    }
  }

  private addMessageAction(
    parent: HTMLElement,
    iconName: string,
    label: string,
    onClick: () => void | Promise<void>,
  ): void {
    const button = parent.createEl("button", {
      cls: "aiwd-msg-action",
      attr: { type: "button", "aria-label": label, title: label },
    });
    setIcon(button, iconName);
    button.addEventListener("click", () => {
      void onClick();
    });
  }

  private async insertIntoNote(text: string): Promise<void> {
    const file = this.plugin.app.workspace.getActiveFile();
    if (!file || file.extension !== "md") {
      new Notice("没有打开的 Markdown 笔记。");
      return;
    }
    const activeView = this.plugin.app.workspace.getActiveViewOfType(MarkdownView);
    let targetView: MarkdownView | null =
      activeView && activeView.file?.path === file.path ? activeView : null;
    if (!targetView) {
      for (const leaf of this.plugin.app.workspace.getLeavesOfType("markdown")) {
        const view = leaf.view;
        if (view instanceof MarkdownView && view.file?.path === file.path) {
          targetView = view;
          break;
        }
      }
    }
    try {
      const block = `\n\n${text.trim()}\n\n`;
      if (targetView) {
        targetView.editor.replaceSelection(block);
      } else {
        await this.plugin.app.vault.append(file, block);
      }
      new Notice(`已插入到《${file.basename}》。`);
    } catch (error) {
      new Notice(
        `写入笔记失败：${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  private newConversation(): void {
    this.runId++;
    this.abortController?.abort();
    this.abortController = null;
    this.isStreaming = false;
    this.messages = [];
    this.inputEl.value = "";
    this.autoGrow();
    this.setError(null);
    this.updateComposer();
    this.plugin.setChatHistory([]);
    this.stickToBottom = true;
    this.renderMessages();
  }

  private appendStreamingMessage(): HTMLElement {
    const article = this.messagesEl.createDiv({
      cls: "aiwd-msg aiwd-msg-assistant is-streaming",
    });
    const avatar = article.createDiv({ cls: "aiwd-avatar" });
    setIcon(avatar, "bot");
    const body = article.createDiv({ cls: "aiwd-msg-body" });
    const surface = body.createDiv({ cls: "aiwd-msg-surface" });
    const content = surface.createDiv({
      cls: "aiwd-streaming-text is-waiting",
      text: "正在思考…",
    });
    this.streamingTextEl = content;
    if (this.stickToBottom) this.scrollToBottom();
    return article;
  }

  private streamingTextEl: HTMLElement | null = null;

  private updateStreamingText(content: string): void {
    if (!this.streamingTextEl) return;
    this.streamingTextEl.classList.remove("is-waiting");
    this.streamingTextEl.setText(content);
    if (this.stickToBottom) this.scrollToBottom();
  }

  private async handleSend(): Promise<void> {
    if (this.isStreaming) return;
    const question = this.inputEl.value.trim();
    if (!question) return;
    const settings = this.plugin.settings;
    if (!settings.apiBaseUrl.trim() || !settings.model.trim()) {
      new Notice("请先配置 API Base URL 与模型名称。");
      this.plugin.openSettings();
      return;
    }

    let notePath: string | undefined;
    let apiContent: string | undefined;
    if (this.attachNote) {
      const file = this.plugin.app.workspace.getActiveFile();
      if (!file || file.extension !== "md") {
        new Notice("当前没有打开的 Markdown 笔记，无法附带内容。");
        return;
      }
      try {
        const noteText = await this.plugin.app.vault.cachedRead(file);
        notePath = file.path;
        apiContent = noteContextMessage(question, file.path, noteText);
      } catch (error) {
        new Notice(
          `读取当前笔记失败：${
            error instanceof Error ? error.message : String(error)
          }`,
        );
        return;
      }
    }

    this.setError(null);
    const userMessage: ChatMessage = {
      id: createId("user"),
      role: "user",
      content: question,
      apiContent,
      notePath,
      createdAt: Date.now(),
    };
    this.messages.push(userMessage);
    this.inputEl.value = "";
    this.autoGrow();
    this.stickToBottom = true;
    this.renderMessages();

    const runId = ++this.runId;
    const controller = new AbortController();
    this.abortController = controller;
    this.isStreaming = true;
    this.updateComposer();
    this.appendStreamingMessage();

    let content = "";
    let handledError = false;
    try {
      const apiMessages = buildApiMessages(settings, this.messages);
      const outcome = await requestChat(settings, apiMessages, {
        signal: controller.signal,
        onDelta: (chunk) => {
          if (runId !== this.runId) return;
          content += chunk;
          this.updateStreamingText(content);
        },
      });
      if (runId !== this.runId) return;
      if (!content) content = outcome.content;
      this.messages.push({
        id: createId("assistant"),
        role: "assistant",
        content,
        createdAt: Date.now(),
      });
      this.plugin.setChatHistory(this.messages);
      this.isStreaming = false;
      this.abortController = null;
      this.streamingTextEl = null;
      this.updateComposer();
      this.renderMessages();
      if (outcome.usedFallback) {
        new Notice("流式请求没有成功，已自动改用普通请求。");
      }
    } catch (error) {
      if (runId !== this.runId) return;
      handledError = true;
      this.isStreaming = false;
      this.abortController = null;
      this.streamingTextEl = null;
      this.updateComposer();
      const wasAbort = error instanceof AiAbortError || controller.signal.aborted;
      if (content) {
        this.messages.push({
          id: createId("assistant"),
          role: "assistant",
          content,
          createdAt: Date.now(),
          incomplete: true,
        });
        this.plugin.setChatHistory(this.messages);
        this.setError(
          wasAbort
            ? "已停止生成，保留了目前已生成的部分。"
            : `生成中断：${error instanceof Error ? error.message : String(error)}`,
        );
        this.renderMessages();
      } else {
        const index = this.messages.findIndex((m) => m.id === userMessage.id);
        if (index !== -1) this.messages.splice(index, 1);
        this.plugin.setChatHistory(this.messages);
        this.inputEl.value = question;
        this.autoGrow();
        this.renderMessages();
        if (wasAbort) {
          this.setError("已停止生成，问题已放回输入框。");
        } else {
          this.setError(
            `请求失败：${error instanceof Error ? error.message : String(error)}`,
          );
        }
      }
    } finally {
      if (runId === this.runId && !handledError) {
        this.isStreaming = false;
        this.abortController = null;
        this.updateComposer();
      }
    }
  }
}
