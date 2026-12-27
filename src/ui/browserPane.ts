import { Platform, setIcon } from "obsidian";
import type AiWebDockPlugin from "../main";
import { resolveBrowserInput } from "../browserUrl";

interface WebviewElement extends HTMLElement {
  getURL(): string;
  goBack(): void;
  goForward(): void;
  reload(): void;
  stop(): void;
  canGoBack(): boolean;
  canGoForward(): boolean;
}

declare global {
  interface HTMLElementTagNameMap {
    webview: WebviewElement;
  }
}

const QUICK_LINKS: ReadonlyArray<{ label: string; url: string }> = [
  { label: "百度", url: "https://www.baidu.com" },
  { label: "Bing", url: "https://www.bing.com" },
  { label: "维基百科", url: "https://zh.wikipedia.org" },
  { label: "GitHub", url: "https://github.com" },
  { label: "DeepSeek 文档", url: "https://api-docs.deepseek.com" },
];

export class BrowserPane {
  private readonly plugin: AiWebDockPlugin;
  private readonly rootEl: HTMLElement;
  private readonly toolbarEl: HTMLElement;
  private readonly frameHostEl: HTMLElement;
  private readonly addressEl: HTMLInputElement;
  private readonly hintEl: HTMLElement;
  private readonly backButton: HTMLButtonElement;
  private readonly forwardButton: HTMLButtonElement;
  private readonly homeButton: HTMLButtonElement;
  private readonly reloadButton: HTMLButtonElement;
  private readonly externalButton: HTMLButtonElement;
  private readonly startEl: HTMLElement;
  private readonly errorEl: HTMLElement;
  private webview: WebviewElement | null = null;
  private iframe: HTMLIFrameElement | null = null;
  private currentUrl = "";
  private title = "";
  private loading = false;
  private readonly usesWebview =
    Platform.isDesktopApp && !Platform.isMobile && !Platform.isPhone;

  constructor(plugin: AiWebDockPlugin, parent: HTMLElement) {
    this.plugin = plugin;
    this.rootEl = parent.createDiv({ cls: "aiwd-browser" });

    this.toolbarEl = this.rootEl.createDiv({ cls: "aiwd-browser-toolbar" });
    this.backButton = this.createToolbarButton(
      this.toolbarEl,
      "arrow-left",
      "后退",
      () => this.webview?.goBack(),
    );
    this.forwardButton = this.createToolbarButton(
      this.toolbarEl,
      "arrow-right",
      "前进",
      () => this.webview?.goForward(),
    );
    this.reloadButton = this.createToolbarButton(
      this.toolbarEl,
      "rotate-cw",
      "刷新",
      () => this.reload(),
    );
    this.homeButton = this.createToolbarButton(
      this.toolbarEl,
      "house",
      "主页",
      () => this.showStart(),
    );
    this.addressEl = this.toolbarEl.createEl("input", {
      cls: "aiwd-url",
      attr: {
        type: "text",
        inputmode: "url",
        enterkeyhint: "go",
        spellcheck: "false",
        autocomplete: "off",
        autocapitalize: "off",
        placeholder: "输入网址或搜索",
        "aria-label": "网址或搜索词",
      },
    });
    this.addressEl.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && !event.isComposing) {
        event.preventDefault();
        void this.navigate(this.addressEl.value);
        this.addressEl.blur();
      }
    });
    this.addressEl.addEventListener("focus", () => {
      this.addressEl.select();
    });
    this.externalButton = this.createToolbarButton(
      this.toolbarEl,
      "external-link",
      "在系统浏览器打开",
      () => this.openExternal(),
    );

    this.hintEl = this.rootEl.createDiv({ cls: "aiwd-browser-hint" });
    const hintIcon = this.hintEl.createSpan({ cls: "aiwd-btn-icon" });
    setIcon(hintIcon, "info");
    this.hintEl.createSpan({
      text: "部分网站禁止内嵌，页面空白时请点右上角 ↗ 用系统浏览器打开。",
    });
    this.hintEl.hidden = this.usesWebview;

    const body = this.rootEl.createDiv({ cls: "aiwd-browser-body" });
    this.frameHostEl = body.createDiv({ cls: "aiwd-browser-frame-host" });
    this.startEl = body.createDiv({ cls: "aiwd-browser-start" });
    this.errorEl = body.createDiv({ cls: "aiwd-browser-error" });
    this.errorEl.hidden = true;

    this.renderStartPage();
    this.createFrame();
    this.updateNavigationState();
  }

  focusAddress(): void {
    this.addressEl.focus();
  }

  destroy(): void {
    this.webview?.remove();
    this.webview = null;
    this.iframe?.remove();
    this.iframe = null;
    this.rootEl.remove();
  }

  private createToolbarButton(
    parent: HTMLElement,
    iconName: string,
    label: string,
    onClick: () => void,
  ): HTMLButtonElement {
    const button = parent.createEl("button", {
      cls: "aiwd-browser-btn",
      attr: { type: "button", "aria-label": label, title: label },
    });
    setIcon(button, iconName);
    button.addEventListener("click", onClick);
    return button;
  }

  private renderStartPage(): void {
    this.startEl.empty();
    const icon = this.startEl.createDiv({ cls: "aiwd-browser-start-icon" });
    setIcon(icon, "globe");
    this.startEl.createEl("h3", { text: "内置网页" });
    this.startEl.createEl("p", {
      text: this.usesWebview
        ? "在右侧直接查资料；登录状态会保存在当前设备。"
        : "受手机系统限制，手机端使用内嵌网页；不支持的站点可转到系统浏览器。",
    });
    const links = this.startEl.createDiv({ cls: "aiwd-quick-links" });
    for (const link of QUICK_LINKS) {
      const button = links.createEl("button", {
        cls: "aiwd-quick-link",
        text: link.label,
        attr: { type: "button", title: link.url },
      });
      button.addEventListener("click", () => {
        void this.navigate(link.url);
      });
    }
  }

  private createFrame(): void {
    if (this.usesWebview) {
      const webview = this.frameHostEl.createEl("webview", {
        cls: "aiwd-browser-view is-hidden",
      });
      webview.setAttribute("allowpopups", "");
      webview.setAttribute(
        "webpreferences",
        "nodeIntegration=false, contextIsolation=true, sandbox=true",
      );
      webview.setAttribute("partition", "persist:ai-web-dock");
      this.bindWebview(webview);
      this.frameHostEl.appendChild(webview);
      this.webview = webview;
      return;
    }

    const iframe = this.frameHostEl.createEl("iframe", {
      cls: "aiwd-browser-view is-hidden",
    });
    iframe.setAttribute(
      "allow",
      "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen",
    );
    iframe.setAttribute("allowfullscreen", "");
    iframe.addEventListener("load", () => {
      if (this.currentUrl) this.setLoading(false);
    });
    this.frameHostEl.appendChild(iframe);
    this.iframe = iframe;
  }

  private bindWebview(webview: WebviewElement): void {
    webview.addEventListener("did-start-loading", () => this.setLoading(true));
    webview.addEventListener("dom-ready", () => {
      this.updateWebviewState(webview);
    });
    webview.addEventListener("did-stop-loading", () => {
      this.setLoading(false);
      this.updateWebviewState(webview);
    });
    webview.addEventListener("did-navigate", (event) => {
      const url = (event as Event & { url?: string }).url;
      if (url) this.setAddress(url);
      this.updateWebviewState(webview);
    });
    webview.addEventListener("did-navigate-in-page", (event) => {
      const url = (event as Event & { url?: string }).url;
      if (url) this.setAddress(url);
      this.updateWebviewState(webview);
    });
    webview.addEventListener("page-title-updated", (event) => {
      const nextTitle = (event as Event & { title?: string }).title;
      if (nextTitle) {
        this.title = nextTitle;
        webview.setAttribute("title", nextTitle);
      }
    });
    webview.addEventListener("did-fail-load", (event) => {
      const failure = event as Event & {
        errorCode?: number;
        errorDescription?: string;
        validatedURL?: string;
      };
      if (failure.errorCode === -3) return; // User cancelled navigation.
      this.setLoading(false);
      this.showError(
        failure.errorDescription ||
          `页面加载失败${failure.errorCode ? `（${failure.errorCode}）` : ""}`,
      );
    });
  }

  private updateWebviewState(webview: WebviewElement): void {
    try {
      if (webview.getURL()) this.addressEl.value = webview.getURL();
      this.backButton.disabled = !webview.canGoBack();
      this.forwardButton.disabled = !webview.canGoForward();
    } catch {
      // The guest may still be initializing.
    }
  }

  private updateNavigationState(): void {
    if (!this.webview) {
      this.backButton.disabled = true;
      this.forwardButton.disabled = true;
    } else {
      this.updateWebviewState(this.webview);
    }
  }

  private setLoading(loading: boolean): void {
    this.loading = loading;
    this.rootEl.toggleClass("is-loading", loading);
    this.reloadButton.setAttribute(
      "aria-label",
      loading ? "停止加载" : "刷新",
    );
    this.reloadButton.setAttribute("title", loading ? "停止加载" : "刷新");
    this.reloadButton.empty();
    setIcon(this.reloadButton, loading ? "x" : "rotate-cw");
  }

  private reload(): void {
    if (this.loading) {
      if (this.webview) this.webview.stop();
      else if (this.iframe) this.iframe.src = "about:blank";
      this.setLoading(false);
      return;
    }
    if (this.webview) {
      this.webview.reload();
    } else if (this.iframe && this.currentUrl) {
      this.clearError();
      this.iframe.src = this.currentUrl;
      this.setLoading(true);
    }
  }

  private setAddress(url: string): void {
    this.currentUrl = url;
    this.addressEl.value = url;
  }

  private hideStart(): void {
    this.startEl.hidden = true;
  }

  private showStart(): void {
    this.currentUrl = "";
    this.addressEl.value = "";
    this.startEl.hidden = false;
    this.errorEl.hidden = true;
    if (this.webview) {
      this.webview.addClass("is-hidden");
    }
    if (this.iframe) {
      this.iframe.addClass("is-hidden");
    }
    this.setLoading(false);
    this.backButton.disabled = true;
    this.forwardButton.disabled = true;
  }

  private showError(message: string): void {
    this.errorEl.hidden = false;
    this.errorEl.empty();
    const icon = this.errorEl.createDiv({ cls: "aiwd-browser-error-icon" });
    setIcon(icon, "wifi-off");
    this.errorEl.createEl("strong", { text: "页面没有加载成功" });
    this.errorEl.createEl("p", { text: message });
    const retry = this.errorEl.createEl("button", {
      cls: "aiwd-primary-btn",
      text: "重试",
      attr: { type: "button" },
    });
    retry.addEventListener("click", () => {
      this.clearError();
      if (this.webview && this.currentUrl) {
        this.webview.setAttribute("src", this.currentUrl);
      } else if (this.iframe && this.currentUrl) {
        this.iframe.src = this.currentUrl;
      }
    });
  }

  private clearError(): void {
    this.errorEl.hidden = true;
    this.errorEl.empty();
  }

  private async navigate(raw: string): Promise<void> {
    const url = resolveBrowserInput(raw);
    if (!url) return;
    this.hideStart();
    this.clearError();
    this.setAddress(url);
    this.setLoading(true);
    if (this.webview) {
      this.webview.removeClass("is-hidden");
      this.webview.setAttribute("src", url);
    } else if (this.iframe) {
      this.iframe.removeClass("is-hidden");
      this.iframe.src = url;
    }
  }

  private openExternal(): void {
    const url = this.currentUrl;
    if (!url) {
      this.focusAddress();
      return;
    }
    window.open(url, "_blank", "noopener,noreferrer");
  }
}
