import { ItemView, WorkspaceLeaf } from "obsidian";
import type AiWebDockPlugin from "../main";
import { VIEW_TYPE_AI_WEB_DOCK } from "../constants";
import { DockPanel } from "./dockPanel";

export class AiWebDockView extends ItemView {
  private readonly plugin: AiWebDockPlugin;
  private panel: DockPanel | null = null;

  constructor(leaf: WorkspaceLeaf, plugin: AiWebDockPlugin) {
    super(leaf);
    this.plugin = plugin;
  }

  getViewType(): string {
    return VIEW_TYPE_AI_WEB_DOCK;
  }

  getDisplayText(): string {
    return "AI Web Dock";
  }

  getIcon(): string {
    return "sparkles";
  }

  async onOpen(): Promise<void> {
    this.contentEl.empty();
    this.contentEl.addClass("aiwd-view-content");
    this.panel = new DockPanel(this.plugin, this.contentEl);
  }

  async onClose(): Promise<void> {
    this.panel?.destroy();
    this.panel = null;
  }
}
