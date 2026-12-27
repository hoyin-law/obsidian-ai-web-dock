import { setIcon } from "obsidian";
import type AiWebDockPlugin from "../main";
import { sanitizeSplitRatio } from "../settings";
import { DockPanel } from "./dockPanel";

function clampRatio(value: number): number {
  return Math.min(0.7, Math.max(0.18, value));
}

/**
 * OPPO-style split view for phones.
 *
 * The Obsidian workspace remains visible and interactive in the top area.
 * This host only occupies the bottom area with the plugin dock. Tapping the
 * note collapses the dock to a floating pill; tapping the pill restores the
 * previous split size. The handle can be dragged or double-tapped to reset.
 */
export class MobileSplit {
  private readonly plugin: AiWebDockPlugin;
  private readonly onClosed: () => void;
  private readonly rootEl: HTMLElement;
  private readonly panelEl: HTMLElement;
  private readonly handleEl: HTMLElement;
  private readonly restoreEl: HTMLButtonElement;
  private readonly dockPanel: DockPanel;
  private fraction: number;
  private minimized = false;
  private dragging = false;
  private dragPointerId: number | null = null;
  private destroyed = false;
  private compactObserver: ResizeObserver | null = null;

  constructor(plugin: AiWebDockPlugin, onClosed: () => void) {
    this.plugin = plugin;
    this.onClosed = onClosed;
    this.fraction = sanitizeSplitRatio(plugin.settings.mobileSplitRatio);
    this.rootEl = document.body.createDiv({ cls: "aiwd-mobile-split" });
    this.panelEl = this.rootEl.createEl("section", {
      cls: "aiwd-mobile-panel",
      attr: { "aria-label": "AI 与网页分屏面板" },
    });
    this.handleEl = this.panelEl.createDiv({
      cls: "aiwd-mobile-handle",
      attr: {
        role: "separator",
        "aria-orientation": "horizontal",
        "aria-label": "调整笔记与 AI 面板的分屏比例，双击恢复 50:50",
        "aria-valuemin": "18",
        "aria-valuemax": "70",
      },
    });
    const noteFocusButton = this.createHandleButton(
      "chevrons-up",
      "收起面板，专注笔记",
    );
    noteFocusButton.addEventListener("click", (event) => {
      event.stopPropagation();
      this.minimize();
    });
    const grip = this.handleEl.createDiv({ cls: "aiwd-handle-grip" });
    grip.createSpan();
    const dockFocusButton = this.createHandleButton(
      "chevrons-down",
      "放大 AI / 网页面板",
    );
    dockFocusButton.addEventListener("click", (event) => {
      event.stopPropagation();
      this.setFraction(0.18, true);
    });
    const dockHost = this.panelEl.createDiv({ cls: "aiwd-mobile-dock-host" });
    this.dockPanel = new DockPanel(plugin, dockHost, {
      mobileOverlay: true,
      onClose: () => this.destroy(),
    });

    this.restoreEl = this.rootEl.createEl("button", {
      cls: "aiwd-mobile-restore",
      attr: {
        type: "button",
        "aria-label": "恢复 AI 与网页分屏",
      },
    });
    const restoreIcon = this.restoreEl.createSpan({
      cls: "aiwd-btn-icon",
    });
    setIcon(restoreIcon, "sparkles");
    this.restoreEl.createSpan({ text: "AI / 网页" });
    this.restoreEl.addEventListener("click", (event) => {
      event.stopPropagation();
      this.restore();
    });
    if (typeof ResizeObserver !== "undefined") {
      this.compactObserver = new ResizeObserver((entries) => {
        const entry = entries[0];
        if (entry) {
          this.panelEl.toggleClass("is-compact", entry.contentRect.height < 280);
        }
      });
      this.compactObserver.observe(this.panelEl);
    }

    this.handleEl.addEventListener("pointerdown", this.handlePointerDown);
    this.handleEl.addEventListener("pointermove", this.handlePointerMove);
    this.handleEl.addEventListener("pointerup", this.handlePointerUp);
    this.handleEl.addEventListener("pointercancel", this.handlePointerUp);
    this.handleEl.addEventListener("dblclick", this.handleDoubleClick);
    document.addEventListener("click", this.handleDocumentClick, true);
    window.addEventListener("resize", this.syncViewport);
    window.visualViewport?.addEventListener("resize", this.syncViewport);
    window.visualViewport?.addEventListener("scroll", this.syncViewport);
    this.setFraction(this.fraction, false);
    this.syncViewport();
  }

  open(): void {
    if (this.destroyed) return;
    this.rootEl.removeClass("is-hidden");
    this.restore();
  }

  resetToHalf(): void {
    if (this.destroyed) return;
    this.restore();
    this.setFraction(0.5, false);
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    document.removeEventListener("click", this.handleDocumentClick, true);
    window.removeEventListener("resize", this.syncViewport);
    window.visualViewport?.removeEventListener("resize", this.syncViewport);
    window.visualViewport?.removeEventListener("scroll", this.syncViewport);
    this.handleEl.removeEventListener("pointerdown", this.handlePointerDown);
    this.handleEl.removeEventListener("pointermove", this.handlePointerMove);
    this.handleEl.removeEventListener("pointerup", this.handlePointerUp);
    this.handleEl.removeEventListener("pointercancel", this.handlePointerUp);
    this.handleEl.removeEventListener("dblclick", this.handleDoubleClick);
    this.dockPanel.destroy();
    this.compactObserver?.disconnect();
    this.compactObserver = null;
    this.rootEl.remove();
    this.onClosed();
  }

  private createHandleButton(
    iconName: string,
    label: string,
  ): HTMLButtonElement {
    const button = this.handleEl.createEl("button", {
      cls: "aiwd-handle-btn",
      attr: { type: "button", "aria-label": label, title: label },
    });
    setIcon(button, iconName);
    return button;
  }

  private setFraction(value: number, persist: boolean): void {
    this.fraction = clampRatio(value);
    this.rootEl.style.setProperty(
      "--aiwd-panel-top",
      `${(this.fraction * 100).toFixed(2)}%`,
    );
    const topPercent = Math.round(this.fraction * 100);
    this.handleEl.setAttribute("aria-valuenow", String(topPercent));
    this.handleEl.setAttribute(
      "aria-valuetext",
      `笔记 ${topPercent}%，AI 与网页 ${100 - topPercent}%`,
    );
    if (persist) {
      this.plugin.settings.mobileSplitRatio = this.fraction;
      void this.plugin.saveSettings();
    }
  }

  private minimize(): void {
    this.minimized = true;
    this.rootEl.addClass("is-note-focus");
    this.panelEl.setAttribute("aria-hidden", "true");
  }

  private restore(): void {
    this.minimized = false;
    this.rootEl.removeClass("is-note-focus");
    this.panelEl.removeAttribute("aria-hidden");
    this.setFraction(this.fraction, false);
  }

  private syncViewport = (): void => {
    const viewport = window.visualViewport;
    const height = viewport?.height ?? window.innerHeight;
    const top = viewport?.offsetTop ?? 0;
    this.rootEl.style.height = `${Math.round(height)}px`;
    this.rootEl.style.top = `${Math.round(top)}px`;
  };

  private handlePointerDown = (event: PointerEvent): void => {
    const target = event.target as Element | null;
    if (target?.closest("button")) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    this.dragging = true;
    this.dragPointerId = event.pointerId;
    try {
      this.handleEl.setPointerCapture(event.pointerId);
    } catch {
      // Synthetic or already-released pointers have no active capture target.
    }
    this.panelEl.addClass("is-dragging");
  };

  private handlePointerMove = (event: PointerEvent): void => {
    if (!this.dragging || event.pointerId !== this.dragPointerId) return;
    const rect = this.rootEl.getBoundingClientRect();
    if (rect.height <= 0) return;
    this.setFraction((event.clientY - rect.top) / rect.height, false);
  };

  private handlePointerUp = (event: PointerEvent): void => {
    if (!this.dragging || event.pointerId !== this.dragPointerId) return;
    this.dragging = false;
    this.dragPointerId = null;
    this.panelEl.removeClass("is-dragging");
    if (this.handleEl.hasPointerCapture(event.pointerId)) {
      this.handleEl.releasePointerCapture(event.pointerId);
    }
    this.setFraction(this.fraction, true);
  };

  private handleDoubleClick = (event: MouseEvent): void => {
    const target = event.target as Element | null;
    if (target?.closest("button")) return;
    event.preventDefault();
    this.setFraction(0.5, true);
  };

  private handleDocumentClick = (event: MouseEvent): void => {
    const target = event.target as Element | null;
    if (!target || this.minimized || this.destroyed) return;
    if (target.closest(".aiwd-mobile-split")) return;
    if (
      target.closest(
        ".modal-container, .menu, .suggestion-container, .notice-container",
      )
    ) {
      return;
    }
    if (target.closest(".workspace")) {
      this.minimize();
    }
  };
}
