import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildApiMessages,
  chatCompletionsUrl,
  extractChunkText,
  noteContextMessage,
  SseLineParser,
} from "../src/ai/sse";
import type { ChatMessage } from "../src/types";

describe("SseLineParser", () => {
  it("handles lines split across chunks and CRLF endings", () => {
    const parser = new SseLineParser();
    assert.deepEqual(parser.feed('data: {"a":'), []);
    assert.deepEqual(parser.feed("1}\r\n\r\n"), ['{"a":1}']);
    assert.deepEqual(parser.feed("event: done\ndata: [DONE]\n"), ["[DONE]"]);
  });

  it("flushes a final data line without a newline", () => {
    const parser = new SseLineParser();
    assert.deepEqual(parser.feed("data: tail"), []);
    assert.deepEqual(parser.flush(), ["tail"]);
  });
});

describe("extractChunkText", () => {
  it("reads string deltas and complete messages", () => {
    assert.equal(
      extractChunkText({ choices: [{ delta: { content: "你好" } }] }),
      "你好",
    );
    assert.equal(
      extractChunkText({ choices: [{ message: { content: "完整回答" } }] }),
      "完整回答",
    );
  });

  it("supports content part arrays and ignores malformed values", () => {
    assert.equal(
      extractChunkText({
        choices: [{ delta: { content: [{ text: "A" }, { text: "B" }] } }],
      }),
      "AB",
    );
    assert.equal(extractChunkText(null), "");
    assert.equal(extractChunkText({ choices: [] }), "");
  });
});

describe("chat request helpers", () => {
  it("normalizes a base URL into a chat completions URL", () => {
    assert.equal(
      chatCompletionsUrl("https://api.example.com/v1/"),
      "https://api.example.com/v1/chat/completions",
    );
    assert.equal(
      chatCompletionsUrl("https://api.example.com/v1/chat/completions"),
      "https://api.example.com/v1/chat/completions",
    );
    assert.equal(chatCompletionsUrl("  "), "");
  });

  it("builds messages, skipping incomplete answers", () => {
    const messages: ChatMessage[] = [
      { id: "1", role: "user", content: "问题", createdAt: 1 },
      {
        id: "2",
        role: "assistant",
        content: "残缺",
        incomplete: true,
        createdAt: 2,
      },
      { id: "3", role: "assistant", content: "回答", createdAt: 3 },
    ];
    assert.deepEqual(buildApiMessages({ systemPrompt: "S" }, messages), [
      { role: "system", content: "S" },
      { role: "user", content: "问题" },
      { role: "assistant", content: "回答" },
    ]);
  });

  it("prefers apiContent for messages with note context", () => {
    const messages: ChatMessage[] = [
      {
        id: "1",
        role: "user",
        content: "问题",
        apiContent: "笔记 + 问题",
        createdAt: 1,
      },
    ];
    assert.deepEqual(buildApiMessages({ systemPrompt: "" }, messages), [
      { role: "user", content: "笔记 + 问题" },
    ]);
  });

  it("wraps note context and truncates very long notes", () => {
    const wrapped = noteContextMessage("问题", "a.md", "内容");
    assert.ok(wrapped.includes("a.md"));
    assert.ok(wrapped.includes("<note>"));
    assert.ok(wrapped.includes("我的问题："));
    const truncated = noteContextMessage("问题", "a.md", "x".repeat(30), 10);
    assert.ok(truncated.includes("笔记内容过长"));
    assert.ok(!truncated.includes("x".repeat(11)));
  });
});
