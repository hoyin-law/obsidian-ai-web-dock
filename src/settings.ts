import type { PluginSettings } from "./types";

export const DEFAULT_SETTINGS: PluginSettings = {
  apiBaseUrl: "https://api.deepseek.com/v1",
  apiKey: "",
  model: "deepseek-chat",
  systemPrompt:
    "你是一个严谨、简洁的中文助手。回答优先给出结论和可执行的步骤；不确定时请明确说明。",
  temperature: 0.7,
  maxTokens: 2048,
  stream: true,
  mobileSplitRatio: 0.5,
};

export const PROVIDER_PRESETS: ReadonlyArray<{
  label: string;
  baseUrl: string;
  model: string;
}> = [
  {
    label: "DeepSeek",
    baseUrl: "https://api.deepseek.com/v1",
    model: "deepseek-chat",
  },
  {
    label: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
    model: "gpt-4.1-mini",
  },
  {
    label: "OpenRouter",
    baseUrl: "https://openrouter.ai/api/v1",
    model: "openai/gpt-4.1-mini",
  },
  {
    label: "Ollama 本地",
    baseUrl: "http://localhost:11434/v1",
    model: "qwen2.5:7b",
  },
];

export function sanitizeSplitRatio(value: unknown): number {
  const number = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(number)) return 0.5;
  return Math.min(0.7, Math.max(0.18, number));
}
