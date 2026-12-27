import type { ChatMessage, OpenAiMessage, PluginSettings } from "../types";

/**
 * Splits a stream of text chunks into the payloads of SSE `data:` lines.
 * It deliberately only cares about `data:` because OpenAI-compatible
 * endpoints use one JSON object per data line.
 */
export class SseLineParser {
  private buffer = "";

  feed(chunk: string): string[] {
    this.buffer += chunk;
    const payloads: string[] = [];
    let newline = this.buffer.indexOf("\n");
    while (newline !== -1) {
      const line = this.buffer.slice(0, newline).replace(/\r$/, "");
      this.buffer = this.buffer.slice(newline + 1);
      if (line.startsWith("data:")) {
        const payload = line.slice(5).trim();
        if (payload) payloads.push(payload);
      }
      newline = this.buffer.indexOf("\n");
    }
    return payloads;
  }

  flush(): string[] {
    const remainder = this.buffer.replace(/\r$/, "").trim();
    this.buffer = "";
    if (remainder.startsWith("data:")) {
      const payload = remainder.slice(5).trim();
      if (payload) return [payload];
    }
    return [];
  }
}

function contentToText(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((part) => {
      if (typeof part === "string") return part;
      if (part && typeof part === "object") {
        const candidate = part as { text?: unknown; content?: unknown };
        if (typeof candidate.text === "string") return candidate.text;
        if (typeof candidate.content === "string") return candidate.content;
      }
      return "";
    })
    .join("");
}

/** Extracts the text from either a streaming delta or a complete message. */
export function extractChunkText(payload: unknown): string {
  if (!payload || typeof payload !== "object") return "";
  const choices = (payload as { choices?: unknown }).choices;
  if (!Array.isArray(choices) || choices.length === 0) return "";
  const first = choices[0] as {
    delta?: { content?: unknown };
    message?: { content?: unknown };
  };
  return contentToText(first.delta?.content ?? first.message?.content);
}

export function buildApiMessages(
  settings: Pick<PluginSettings, "systemPrompt">,
  messages: ChatMessage[],
): OpenAiMessage[] {
  const result: OpenAiMessage[] = [];
  if (settings.systemPrompt.trim()) {
    result.push({ role: "system", content: settings.systemPrompt.trim() });
  }
  const usable = messages
    .filter((message) => !message.incomplete && message.content.trim().length > 0)
    .slice(-60);
  for (const message of usable) {
    result.push({
      role: message.role,
      content: message.apiContent ?? message.content,
    });
  }
  return result;
}

export function chatCompletionsUrl(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, "");
  if (!trimmed) return "";
  if (/\/chat\/completions$/i.test(trimmed)) return trimmed;
  return `${trimmed}/chat/completions`;
}

export function noteContextMessage(
  question: string,
  notePath: string,
  noteText: string,
  maxCharacters = 16000,
): string {
  let text = noteText.trim();
  if (text.length > maxCharacters) {
    text = `${text.slice(0, maxCharacters)}\n\n[笔记内容过长，以上为截断后的内容]`;
  }
  return [
    `以下是当前打开的 Obsidian 笔记，路径为「${notePath}」。`,
    "<note>",
    text || "（笔记当前为空）",
    "</note>",
    "",
    "我的问题：",
    question,
  ].join("\n");
}
