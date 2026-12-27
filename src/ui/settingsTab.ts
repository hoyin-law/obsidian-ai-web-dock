import {
  App,
  ButtonComponent,
  Notice,
  PluginSettingTab,
  Setting,
} from "obsidian";
import type AiWebDockPlugin from "../main";
import { PROVIDER_PRESETS } from "../settings";

export class AiWebDockSettingTab extends PluginSettingTab {
  private readonly plugin: AiWebDockPlugin;
  private saveTimer: number | null = null;

  constructor(app: App, plugin: AiWebDockPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display(): void {
    const { containerEl } = this;
    const settings = this.plugin.settings;
    containerEl.empty();
    containerEl.createEl("p", {
      cls: "aiwd-setting-note",
      text: "通过 OpenAI 兼容的 Chat Completions API 接入模型。所有设置只保存在当前仓库的插件数据文件中。",
    });

    new Setting(containerEl)
      .setName("快速填入")
      .setDesc("填入常见服务的接口地址和一个示例模型；不会修改 API Key，也不会自动验证账号是否可用。")
      .addDropdown((dropdown) => {
        dropdown.addOption("", "选择常见服务…");
        for (const preset of PROVIDER_PRESETS) {
          dropdown.addOption(preset.label, preset.label);
        }
        dropdown.onChange(async (value) => {
          const preset = PROVIDER_PRESETS.find((item) => item.label === value);
          if (!preset) return;
          this.plugin.settings.apiBaseUrl = preset.baseUrl;
          this.plugin.settings.model = preset.model;
          await this.plugin.saveSettings();
          this.display();
          new Notice(`已填入 ${preset.label} 的接口地址与示例模型。`);
        });
      });

    new Setting(containerEl)
      .setName("API Base URL")
      .setDesc("例如 https://api.deepseek.com/v1 或 https://api.openai.com/v1。程序会自动追加 /chat/completions。")
      .addText((text) => {
        text
          .setPlaceholder("https://api.example.com/v1")
          .setValue(settings.apiBaseUrl)
          .onChange((value) => {
            this.plugin.settings.apiBaseUrl = value.trim();
            this.queueSave();
          });
        text.inputEl.addClass("aiwd-setting-wide");
      });

    new Setting(containerEl)
      .setName("API Key")
      .setDesc("只保存在本机插件数据中（明文）。如果是 Ollama 等本地服务，可以留空。")
      .addText((text) => {
        text.inputEl.type = "password";
        text.inputEl.autocomplete = "off";
        text
          .setPlaceholder("sk-…")
          .setValue(settings.apiKey)
          .onChange((value) => {
            this.plugin.settings.apiKey = value;
            this.queueSave();
          });
        text.inputEl.addClass("aiwd-setting-wide");
      });

    new Setting(containerEl)
      .setName("模型")
      .setDesc("填写该服务实际可用的模型 ID，例如 deepseek-chat、gpt-4.1-mini。")
      .addText((text) => {
        text
          .setPlaceholder("模型 ID")
          .setValue(settings.model)
          .onChange((value) => {
            this.plugin.settings.model = value.trim();
            this.queueSave();
          });
        text.inputEl.addClass("aiwd-setting-wide");
      });

    let testButton: ButtonComponent | null = null;
    new Setting(containerEl)
      .setName("连接测试")
      .setDesc("使用当前设置发送一条很短的请求，确认地址、Key 和模型是否可用。")
      .addButton((button) => {
        testButton = button;
        button.setButtonText("测试连接").onClick(async () => {
          if (!testButton) return;
          testButton.setDisabled(true);
          testButton.setButtonText("测试中…");
          await this.plugin.saveSettings();
          try {
            const reply = await this.plugin.testConnection();
            new Notice(`连接成功${reply ? `：${reply}` : "。"}`, 5000);
          } catch (error) {
            new Notice(
              `连接失败：${
                error instanceof Error ? error.message : String(error)
              }`,
              9000,
            );
          } finally {
            testButton?.setDisabled(false);
            testButton?.setButtonText("测试连接");
          }
        });
      });

    new Setting(containerEl)
      .setName("系统提示词")
      .setDesc("每次新请求都会作为 system 消息发送，用来固定回答风格。")
      .setClass("aiwd-setting-block")
      .addTextArea((text) => {
        text
          .setPlaceholder("你希望 AI 如何回答？")
          .setValue(settings.systemPrompt)
          .onChange((value) => {
            this.plugin.settings.systemPrompt = value;
            this.queueSave();
          });
        text.inputEl.rows = 5;
        text.inputEl.addClass("aiwd-setting-textarea");
      });

    new Setting(containerEl)
      .setName("温度")
      .setDesc("越低越稳定，越高越发散。常用范围 0.2–0.8。")
      .addSlider((slider) => {
        slider
          .setLimits(0, 2, 0.1)
          .setValue(settings.temperature)
          .onChange((value) => {
            this.plugin.settings.temperature = value;
            this.queueSave();
          });
      });

    new Setting(containerEl)
      .setName("最大输出 token")
      .setDesc("限制单次回答的长度，避免费用或等待时间失控。")
      .addText((text) => {
        text.inputEl.type = "number";
        text.inputEl.min = "1";
        text.inputEl.max = "32768";
        text.inputEl.addClass("aiwd-setting-number");
        text
          .setValue(String(settings.maxTokens))
          .onChange((value) => {
            const parsed = Number(value);
            if (!Number.isFinite(parsed)) return;
            this.plugin.settings.maxTokens = Math.round(
              Math.min(32768, Math.max(1, parsed)),
            );
            this.queueSave();
          });
      });

    new Setting(containerEl)
      .setName("流式输出")
      .setDesc("回答逐字出现，体验更好。若当前服务或平台不允许流式请求，会自动回退为普通请求。")
      .addToggle((toggle) => {
        toggle.setValue(settings.stream).onChange((value) => {
          this.plugin.settings.stream = value;
          this.queueSave();
        });
      });

    new Setting(containerEl)
      .setName("手机分屏比例")
      .setDesc("默认是笔记 50% / 面板 50%。拖动面板顶部的手柄可以调整，并会记住上次比例。")
      .addButton((button) => {
        button.setButtonText("重置为 50:50").onClick(async () => {
          this.plugin.resetMobileSplit();
          await this.plugin.saveSettings();
          new Notice("手机分屏已恢复为 50:50。");
        });
      });

    containerEl.createEl("p", {
      cls: "aiwd-setting-warning",
      text: `隐私提醒：API Key 以明文保存在仓库的 ${this.app.vault.configDir}/plugins/ai-web-dock/data.json。不要把包含该文件的仓库或 data.json 公开分享；对话记录也会保存在同一个文件中。`,
    });
  }

  hide(): void {
    if (this.saveTimer !== null) {
      window.clearTimeout(this.saveTimer);
      this.saveTimer = null;
      void this.plugin.saveSettings();
    }
  }

  private queueSave(): void {
    if (this.saveTimer !== null) window.clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => {
      this.saveTimer = null;
      void this.plugin.saveSettings();
    }, 350);
  }
}
