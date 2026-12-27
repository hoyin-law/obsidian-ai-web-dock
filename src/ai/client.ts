import { requestUrl } from "obsidian";
import type {
  ChatCallbacks,
  ChatOutcome,
  ChatTransport,
  RawHttpResponse,
} from "./core";
import { requestChatWithTransport } from "./core";
import type { OpenAiMessage, PluginSettings } from "../types";

export {
  AiAbortError,
  AiRequestError,
  requestChatWithTransport,
} from "./core";
export type {
  ChatCallbacks,
  ChatOutcome,
  ChatTransport,
  RawHttpRequest,
  RawHttpResponse,
  RawPost,
} from "./core";

type ChatSettings = Pick<
  PluginSettings,
  | "apiBaseUrl"
  | "apiKey"
  | "model"
  | "temperature"
  | "maxTokens"
  | "stream"
>;

const obsidianTransport: ChatTransport = {
  fetchImpl: (...args) => window.fetch(...args),
  rawPost: async ({ url, headers, body }): Promise<RawHttpResponse> => {
    const response = await requestUrl({
      url,
      method: "POST",
      contentType: "application/json",
      headers,
      body,
      throw: false,
    });
    let json: unknown;
    try {
      json = response.json;
    } catch {
      json = undefined;
    }
    return { status: response.status, text: response.text, json };
  },
};

export function requestChat(
  settings: ChatSettings,
  messages: OpenAiMessage[],
  callbacks: ChatCallbacks = {},
): Promise<ChatOutcome> {
  return requestChatWithTransport(
    settings,
    messages,
    callbacks,
    obsidianTransport,
  );
}
