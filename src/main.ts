import { Notice, Platform, Plugin, WorkspaceLeaf } from "obsidian";
import { requestChat } from "./ai/client";
import { VIEW_TYPE_AI_WEB_DOCK } from "./constants";
import {
  DEFAULT_SETTINGS,
  sanitizeSplitRatio,
} from "./settings";
import type { ChatMessage, PluginData, PluginSettings } from "./types";
import { DockPanel } from "./ui/dockPanel";
import { AiWebDockView } from "./ui/dockView";
import { MobileSplit } from "./ui/mobileSplit";
import { AiWebDockSettingTab } from "./ui/settingsTab";

function normalizeSettings(input: unknown): PluginSettings {
  const raw =
    input && typeof input === "object"
      ? (input as Partial<PluginSettings>)
      : {};
  const settings: PluginSettings = { ...DEFAULT_SETTINGS, ...raw };
  settings.apiBaseUrl =
    typeof settings.apiBaseUrl === "string" ? settings.apiBaseUrl : "";
  settings.apiKey = typeof settings.apiKey === "string" ? settings.apiKey : "";
  settings.model = typeof settings.model === "string" ? settings.model : "";
  settings.systemPrompt =
    typeof settings.systemPrompt === "string" ? settings.systemPrompt : "";
  settings.temperature = Number.isFinite(settings.temperature)
    ? Math.min(2, Math.max(0, settings.temperature))
    : DEFAULT_SETTINGS.temperature;
  settings.maxTokens = Number.isFinite(settings.maxTokens)
    ? Math.round(Math.min(32768, Math.max(1, settings.maxTokens)))
    : DEFAULT_SETTINGS.maxTokens;
  settings.stream = Boolean(settings.stream);
  settings.mobileSplitRatio = sanitizeSplitRatio(settings.mobileSplitRatio);
  return settings;
}

function normalizeHistory(input: unknown): ChatMessage[] {
  if (!Array.isArray(input)) return [];
  const history: ChatMessage[] = [];
  for (const item of input) {
    if (!item || typeof item !== "object") continue;
    const raw = item as Partial<ChatMessage>;
    if (
      (raw.role !== "user" && raw.role !== "assistant") ||
      typeof raw.content !== "string"
    ) {
      continue;
    }
    history.push({
      id: typeof raw.id === "string" ? raw.id : `${raw.role}-${history.length}`,
      role: raw.role,
      content: raw.content,
      apiContent: typeof raw.apiContent === "string" ? raw.apiContent : undefined,
      notePath: typeof raw.notePath === "string" ? raw.notePath : undefined,
      createdAt:
        typeof raw.createdAt === "number" ? raw.createdAt : Date.now(),
      incomplete: raw.incomplete === true ? true : undefined,
    });
  }
  return history.slice(-80);
}

export default class AiWebDockPlugin extends Plugin {
  settings: PluginSettings = { ...DEFAULT_SETTINGS };
  chatHistory: ChatMessage[] = [];
  private mobileSplit: MobileSplit | null = null;
  private readonly panels = new Set<DockPanel>();
  private saveChain: Promise<void> = Promise.resolve();

  async onload(): Promise<void> {
    const data = (await this.loadData()) as PluginData | null;
    this.settings = normalizeSettings(data?.settings);
    this.chatHistory = normalizeHistory(data?.chatHistory);

    this.registerView(
      VIEW_TYPE_AI_WEB_DOCK,
      (leaf: WorkspaceLeaf) => new AiWebDockView(leaf, this),
    );
    this.addRibbonIcon("sparkles", "AI 与网页", () => {
      void this.openDock();
    });
    this.addCommand({
      id: "open",
      name: "打开 AI 与网页面板",
      callback: () => {
        void this.openDock();
      },
    });
    this.addSettingTab(new AiWebDockSettingTab(this.app, this));
  }

  onunload(): void {
    const split = this.mobileSplit;
    this.mobileSplit = null;
    split?.destroy();
    this.panels.clear();
  }

  async saveSettings(): Promise<void> {
    await this.persist();
    this.notifySettingsChanged();
  }

  setChatHistory(messages: ChatMessage[]): void {
    this.chatHistory = messages.slice(-80).map((message) => ({ ...message }));
    void this.persist();
  }

  registerPanel(panel: DockPanel): void {
    this.panels.add(panel);
  }

  unregisterPanel(panel: DockPanel): void {
    this.panels.delete(panel);
  }

  notifySettingsChanged(): void {
    for (const panel of this.panels) panel.refreshSettings();
  }

  async openDock(): Promise<void> {
    if (Platform.isPhone) {
      this.openMobileSplit();
      return;
    }
    const leaves = this.app.workspace.getLeavesOfType(VIEW_TYPE_AI_WEB_DOCK);
    let leaf: WorkspaceLeaf | null | undefined =
      leaves.find((candidate) =>
        (candidate.getContainer() as unknown as HTMLElement | null)?.classList.contains(
          "mod-right-split",
        ),
      ) ?? leaves[0];
    if (!leaf) {
      leaf = this.app.workspace.getRightLeaf(false);
      if (!leaf) {
        new Notice("无法打开右侧栏，请检查当前工作区布局。");
        return;
      }
    }
    if (leaf.getViewState().type !== VIEW_TYPE_AI_WEB_DOCK) {
      await leaf.setViewState({ type: VIEW_TYPE_AI_WEB_DOCK, active: true });
    } else {
      this.app.workspace.setActiveLeaf(leaf, { focus: true });
    }
    await this.app.workspace.revealLeaf(leaf);
  }

  openMobileSplit(): void {
    if (!this.mobileSplit) {
      this.mobileSplit = new MobileSplit(this, () => {
        this.mobileSplit = null;
      });
    }
    this.mobileSplit.open();
  }

  resetMobileSplit(): void {
    this.settings.mobileSplitRatio = 0.5;
    this.mobileSplit?.resetToHalf();
  }

  openSettings(): void {
    const setting = (
      this.app as unknown as {
        setting?: {
          open?: () => void;
          openTabById?: (id: string) => void;
        };
      }
    ).setting;
    setting?.open?.();
    setting?.openTabById?.(this.manifest.id);
  }

  async testConnection(): Promise<string> {
    const settings: PluginSettings = {
      ...this.settings,
      stream: false,
      maxTokens: Math.min(Math.max(this.settings.maxTokens, 16), 32),
    };
    const outcome = await requestChat(
      settings,
      [
        { role: "system", content: "Reply with OK only." },
        { role: "user", content: "ping" },
      ],
      {},
    );
    return outcome.content.trim().slice(0, 100);
  }

  private persist(): Promise<void> {
    const snapshot: PluginData = {
      settings: { ...this.settings },
      chatHistory: this.chatHistory.map((message) => ({ ...message })),
    };
    const next = this.saveChain
      .catch(() => undefined)
      .then(() => this.saveData(snapshot));
    this.saveChain = next;
    return next;
  }
}
