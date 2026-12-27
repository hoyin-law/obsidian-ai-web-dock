import type { OpenAiMessage, PluginSettings } from "../types";
import {
  chatCompletionsUrl,
  extractChunkText,
  SseLineParser,
} from "./sse";

export class AiRequestError extends Error {
  readonly status?: number;

  constructor(message: string, status?: number) {
    super(message);
    this.name = "AiRequestError";
    this.status = status;
  }
}

export class AiAbortError extends Error {
  constructor() {
    super("已停止生成");
    this.name = "AiAbortError";
  }
}

export interface ChatCallbacks {
  onDelta?: (text: string) => void;
  signal?: AbortSignal;
}

export interface ChatOutcome {
  content: string;
  streamed: boolean;
  usedFallback: boolean;
}

export interface RawHttpRequest {
  url: string;
  headers: Record<string, string>;
  body: string;
}

export interface RawHttpResponse {
  status: number;
  text: string;
  json?: unknown;
}

export type RawPost = (request: RawHttpRequest) => Promise<RawHttpResponse>;

export interface ChatTransport {
  fetchImpl: typeof fetch;
  rawPost: RawPost;
}

type ChatSettings = Pick<
  PluginSettings,
  | "apiBaseUrl"
  | "apiKey"
  | "model"
  | "temperature"
  | "maxTokens"
  | "stream"
>;

function assertAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new AiAbortError();
}

function headersFor(settings: ChatSettings, stream: boolean): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: stream ? "text/event-stream" : "application/json",
  };
  const key = settings.apiKey.trim();
  if (key) headers.Authorization = `Bearer ${key}`;
  return headers;
}

function payloadFor(
  settings: ChatSettings,
  messages: OpenAiMessage[],
  stream: boolean,
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    model: settings.model.trim(),
    messages,
    stream,
  };
  if (Number.isFinite(settings.temperature)) {
    payload.temperature = settings.temperature;
  }
  if (Number.isFinite(settings.maxTokens) && settings.maxTokens > 0) {
    payload.max_tokens = Math.round(settings.maxTokens);
  }
  return payload;
}

function validate(settings: ChatSettings): string {
  const url = chatCompletionsUrl(settings.apiBaseUrl);
  if (!url) throw new AiRequestError("请先在设置中填写 API Base URL。");
  if (!settings.model.trim()) {
    throw new AiRequestError("请先在设置中填写模型名称。");
  }
  return url;
}

function describeHttpError(status: number, body: string): AiRequestError {
  let detail = body.trim();
  try {
    const parsed = JSON.parse(body) as {
      error?: { message?: unknown } | string;
      message?: unknown;
      detail?: unknown;
    };
    if (parsed.error && typeof parsed.error === "object") {
      if (typeof parsed.error.message === "string") detail = parsed.error.message;
    } else if (typeof parsed.error === "string") {
      detail = parsed.error;
    } else if (typeof parsed.message === "string") {
      detail = parsed.message;
    } else if (typeof parsed.detail === "string") {
      detail = parsed.detail;
    }
  } catch {
    // Keep the raw body when it is not JSON.
  }
  detail = detail.replace(/\s+/g, " ").slice(0, 600);
  if ((status === 401 || status === 403) && !detail) {
    detail = "API Key 无效，或当前 Key 没有调用该模型的权限。";
  }
  return new AiRequestError(
    `请求失败（HTTP ${status}）${detail ? `：${detail}` : ""}`,
    status,
  );
}

function errorMessageFromEnvelope(parsed: unknown): string | null {
  if (!parsed || typeof parsed !== "object" || !("error" in parsed)) {
    return null;
  }
  const error = (parsed as { error?: unknown }).error;
  if (!error) return null;
  if (typeof error === "string") return error;
  if (typeof error === "object" && "message" in error) {
    const message = (error as { message?: unknown }).message;
    return typeof message === "string" ? message : "未知错误";
  }
  return "未知错误";
}

async function requestWithoutStreaming(
  settings: ChatSettings,
  url: string,
  messages: OpenAiMessage[],
  callbacks: ChatCallbacks,
  rawPost: RawPost,
): Promise<ChatOutcome> {
  assertAborted(callbacks.signal);
  const response = await rawPost({
    url,
    headers: headersFor(settings, false),
    body: JSON.stringify(payloadFor(settings, messages, false)),
  });
  assertAborted(callbacks.signal);
  if (response.status < 200 || response.status >= 300) {
    throw describeHttpError(response.status, response.text);
  }
  let parsed = response.json;
  if (parsed === undefined) {
    try {
      parsed = JSON.parse(response.text) as unknown;
    } catch {
      throw new AiRequestError("服务返回了无法解析的响应。");
    }
  }
  const envelopeError = errorMessageFromEnvelope(parsed);
  if (envelopeError) throw new AiRequestError(envelopeError);
  const content = extractChunkText(parsed);
  if (!content) throw new AiRequestError("模型没有返回文本内容。");
  callbacks.onDelta?.(content);
  return { content, streamed: false, usedFallback: false };
}

async function requestWithStreaming(
  settings: ChatSettings,
  url: string,
  messages: OpenAiMessage[],
  callbacks: ChatCallbacks,
  fetchImpl: typeof fetch,
): Promise<{ outcome: ChatOutcome; emitted: boolean }> {
  assertAborted(callbacks.signal);
  const response = await fetchImpl(url, {
    method: "POST",
    headers: headersFor(settings, true),
    body: JSON.stringify(payloadFor(settings, messages, true)),
    signal: callbacks.signal,
  });
  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw describeHttpError(response.status, body);
  }
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("text/event-stream") || !response.body) {
    const json = (await response.json().catch(() => null)) as unknown;
    const envelopeError = errorMessageFromEnvelope(json);
    if (envelopeError) throw new AiRequestError(envelopeError);
    const content = extractChunkText(json);
    if (!content) throw new AiRequestError("模型没有返回文本内容。");
    callbacks.onDelta?.(content);
    return {
      outcome: { content, streamed: false, usedFallback: false },
      emitted: true,
    };
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const parser = new SseLineParser();
  let content = "";
  let emitted = false;
  let done = false;

  const consume = (payload: string): void => {
    if (payload === "[DONE]") {
      done = true;
      return;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(payload) as unknown;
    } catch {
      return;
    }
    const envelopeError = errorMessageFromEnvelope(parsed);
    if (envelopeError) throw new AiRequestError(envelopeError);
    const text = extractChunkText(parsed);
    if (text) {
      content += text;
      emitted = true;
      callbacks.onDelta?.(text);
    }
  };

  while (!done) {
    const { value, done: readerDone } = await reader.read();
    if (readerDone) break;
    const chunk = decoder.decode(value, { stream: true });
    for (const payload of parser.feed(chunk)) consume(payload);
  }
  if (!done) {
    for (const payload of parser.flush()) consume(payload);
  }
  if (!content) throw new AiRequestError("模型没有返回文本内容。");
  return {
    outcome: { content, streamed: true, usedFallback: false },
    emitted,
  };
}

/**
 * Calls an OpenAI-compatible chat completions endpoint.
 *
 * Streaming uses fetch so the UI can update as tokens arrive. The injected
 * rawPost is used for normal requests, and as a no-CORS fallback when a
 * streaming request fails before producing anything.
 */
export async function requestChatWithTransport(
  settings: ChatSettings,
  messages: OpenAiMessage[],
  callbacks: ChatCallbacks,
  transport: ChatTransport,
): Promise<ChatOutcome> {
  const url = validate(settings);
  if (!settings.stream) {
    return requestWithoutStreaming(
      settings,
      url,
      messages,
      callbacks,
      transport.rawPost,
    );
  }

  let emitted = false;
  const guardedCallbacks: ChatCallbacks = {
    signal: callbacks.signal,
    onDelta: (text) => {
      emitted = true;
      callbacks.onDelta?.(text);
    },
  };

  try {
    const { outcome } = await requestWithStreaming(
      settings,
      url,
      messages,
      guardedCallbacks,
      transport.fetchImpl,
    );
    return outcome;
  } catch (error) {
    if (callbacks.signal?.aborted) throw new AiAbortError();
    if (emitted || error instanceof AiRequestError) throw error;
    // A CORS or transport failure in fetch often does not affect requestUrl.
    const fallback = await requestWithoutStreaming(
      settings,
      url,
      messages,
      callbacks,
      transport.rawPost,
    );
    return { ...fallback, usedFallback: true };
  }
}
