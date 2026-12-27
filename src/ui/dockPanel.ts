import { setIcon } from "obsidian";
import type AiWebDockPlugin from "../main";
import { BrowserPane } from "./browserPane";
import { ChatPane } from "./chatPane";

type DockTab = "chat" | "browser";

export interface DockPanelOptions {
  mobileOverlay?: boolean;
  onClose?: () => void;
}

export class DockPanel {
  readonly el: HTMLElement;
  private readonly plugin: AiWebDockPlugin;
  private readonly options: DockPanelOptions;
  private readonly chatHostEl: HTMLElement;
  private readonly browserHostEl: HTMLElement;
  private readonly chatTab: HTMLButtonElement;
  private readonly browserTab: HTMLButtonElement;
  private readonly chatPane: ChatPane;
  private browserPane: BrowserPane | null = null;
  private activeTab: DockTab = "chat";

  constructor(
    plugin: AiWebDockPlugin,
    parent: HTMLElement,
    options: DockPanelOptions = {},
  ) {
    this.plugin = plugin;
    this.options = options;
    this.el = parent.createDiv({
      cls: `aiwd-dock${options.mobileOverlay ? " is-mobile-dock" : ""}`,
    });
    if (!options.mobileOverlay) {
      const statusBar = document.querySelector<HTMLElement>(".status-bar");
      if (statusBar && getComputedStyle(statusBar).display !== "none") {
        this.el.addClass("has-status-bar");
      }
    }

    const header = this.el.createDiv({ cls: "aiwd-dock-header" });
    const tabs = header.createDiv({
      cls: "aiwd-tabs",
      attr: { role: "tablist", "aria-label": "AI 与网页" },
    });
    this.chatTab = this.createTab(
      tabs,
      "chat",
      "message-square",
      "AI 对话",
    );
    this.browserTab = this.createTab(tabs, "browser", "globe", "网页");

    const actions = header.createDiv({ cls: "aiwd-dock-actions" });
    const settingsButton = this.createHeaderButton(
      actions,
      "settings",
      "打开插件设置",
    );
    settingsButton.addEventListener("click", () => this.plugin.openSettings());
    if (options.onClose) {
      const closeButton = this.createHeaderButton(actions, "x", "关闭");
      closeButton.addEventListener("click", () => options.onClose?.());
    }

    const body = this.el.createDiv({ cls: "aiwd-dock-body" });
    this.chatHostEl = body.createDiv({ cls: "aiwd-pane" });
    this.browserHostEl = body.createDiv({ cls: "aiwd-pane" });
    this.browserHostEl.hidden = true;
    this.chatPane = new ChatPane(plugin, this.chatHostEl);
    plugin.registerPanel(this);
    this.setActiveTab("chat", false);
  }

  refreshSettings(): void {
    this.chatPane.refreshSettings();
  }

  focus(): void {
    if (this.activeTab === "chat") this.chatPane.focus();
    else this.browserPane?.focusAddress();
  }

  destroy(): void {
    this.plugin.unregisterPanel(this);
    this.chatPane.destroy();
    this.browserPane?.destroy();
    this.el.remove();
  }

  private createTab(
    parent: HTMLElement,
    tab: DockTab,
    iconName: string,
    label: string,
  ): HTMLButtonElement {
    const button = parent.createEl("button", {
      cls: "aiwd-tab",
      attr: {
        type: "button",
        role: "tab",
        "aria-selected": tab === "chat" ? "true" : "false",
        title: label,
      },
    });
    const icon = button.createSpan({ cls: "aiwd-btn-icon" });
    setIcon(icon, iconName);
    button.createSpan({ text: label });
    button.addEventListener("click", () => this.setActiveTab(tab));
    return button;
  }

  private createHeaderButton(
    parent: HTMLElement,
    iconName: string,
    label: string,
  ): HTMLButtonElement {
    const button = parent.createEl("button", {
      cls: "aiwd-icon-btn",
      attr: { type: "button", "aria-label": label, title: label },
    });
    setIcon(button, iconName);
    return button;
  }

  private setActiveTab(tab: DockTab, focus = true): void {
    this.activeTab = tab;
    const chatActive = tab === "chat";
    this.chatHostEl.hidden = !chatActive;
    this.browserHostEl.hidden = chatActive;
    this.chatTab.setAttribute("aria-selected", String(chatActive));
    this.browserTab.setAttribute("aria-selected", String(!chatActive));
    this.chatTab.toggleClass("is-active", chatActive);
    this.browserTab.toggleClass("is-active", !chatActive);

    if (!chatActive && !this.browserPane) {
      this.browserPane = new BrowserPane(this.plugin, this.browserHostEl);
    }
    if (focus && !this.options.mobileOverlay) {
      if (chatActive) this.chatPane.focus();
      else {
        // A freshly created webview needs the pane to be visible first.
        if (this.activeTab === "browser") this.browserPane?.focusAddress();
      }
    }
  }
}
