export type ChatRole = "user" | "assistant";

export interface PluginSettings {
  apiBaseUrl: string;
  apiKey: string;
  model: string;
  systemPrompt: string;
  temperature: number;
  maxTokens: number;
  stream: boolean;
  mobileSplitRatio: number;
}

export interface ChatMessage {
  id: string;
  role: ChatRole;
  /** The text shown in the conversation. */
  content: string;
  /**
   * The text sent to the model. For user messages with a note attached this
   * contains the note context as well as the visible question.
   */
  apiContent?: string;
  notePath?: string;
  createdAt: number;
  /** A partial answer that was interrupted should not be sent back as history. */
  incomplete?: boolean;
}

export interface OpenAiMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface PluginData {
  settings?: Partial<PluginSettings>;
  chatHistory?: ChatMessage[];
}
