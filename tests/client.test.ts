import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  AiRequestError,
  requestChatWithTransport,
  type ChatTransport,
  type RawHttpResponse,
} from "../src/ai/core";

const settings = {
  apiBaseUrl: "https://api.example.com/v1",
  apiKey: "test-key",
  model: "test-model",
  temperature: 0.2,
  maxTokens: 128,
  stream: true,
};

function sseResponse(chunks: string[]): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
  return new Response(stream, {
    status: 200,
    headers: { "content-type": "text/event-stream" },
  });
}

function jsonResponse(content: string): RawHttpResponse {
  const body = { choices: [{ message: { content } }] };
  return { status: 200, text: JSON.stringify(body), json: body };
}

function transport(
  fetchImpl: typeof fetch,
  rawPost: ChatTransport["rawPost"],
): ChatTransport {
  return { fetchImpl, rawPost };
}

describe("requestChatWithTransport", () => {
  it("streams SSE deltas in order", async () => {
    let calledUrl = "";
    const fetchImpl = (async (url: string | URL | Request) => {
      calledUrl = String(url);
      return sseResponse([
        'data: {"choices":[{"delta":{"content":"你"}}]}\n\n',
        'data: {"choices":[{"delta":{"content":"好"}}]}\n\n',
        "data: [DONE]\n\n",
      ]);
    }) as unknown as typeof fetch;
    const rawPost: ChatTransport["rawPost"] = async () => {
      throw new Error("rawPost should not be called");
    };
    const deltas: string[] = [];
    const outcome = await requestChatWithTransport(
      settings,
      [],
      { onDelta: (text) => deltas.push(text) },
      transport(fetchImpl, rawPost),
    );
    assert.deepEqual(outcome, {
      content: "你好",
      streamed: true,
      usedFallback: false,
    });
    assert.deepEqual(deltas, ["你", "好"]);
    assert.equal(calledUrl, "https://api.example.com/v1/chat/completions");
  });

  it("uses rawPost for non-streaming requests", async () => {
    let calls = 0;
    const rawPost: ChatTransport["rawPost"] = async () => {
      calls += 1;
      return jsonResponse("普通回答");
    };
    const outcome = await requestChatWithTransport(
      { ...settings, stream: false },
      [],
      {},
      transport(
        (async () => {
          throw new Error("fetch should not be called");
        }) as unknown as typeof fetch,
        rawPost,
      ),
    );
    assert.deepEqual(outcome, {
      content: "普通回答",
      streamed: false,
      usedFallback: false,
    });
    assert.equal(calls, 1);
  });

  it("falls back to rawPost when fetch fails before any delta", async () => {
    const rawPost: ChatTransport["rawPost"] = async () =>
      jsonResponse("回退成功");
    const outcome = await requestChatWithTransport(
      settings,
      [],
      {},
      transport(
        (async () => {
          throw new TypeError("Failed to fetch");
        }) as unknown as typeof fetch,
        rawPost,
      ),
    );
    assert.deepEqual(outcome, {
      content: "回退成功",
      streamed: false,
      usedFallback: true,
    });
  });

  it("surfaces HTTP errors without falling back", async () => {
    let fallbackCalls = 0;
    const rawPost: ChatTransport["rawPost"] = async () => {
      fallbackCalls += 1;
      return jsonResponse("unexpected");
    };
    const fetchImpl = (async () =>
      new Response(JSON.stringify({ error: { message: "Key 无效" } }), {
        status: 401,
        headers: { "content-type": "application/json" },
      })) as unknown as typeof fetch;
    await assert.rejects(
      requestChatWithTransport(
        settings,
        [],
        {},
        transport(fetchImpl, rawPost),
      ),
      (error: unknown) =>
        error instanceof AiRequestError && error.status === 401,
    );
    assert.equal(fallbackCalls, 0);
  });

  it("handles a JSON response even when streaming was requested", async () => {
    const fetchImpl = (async () =>
      new Response(
        JSON.stringify({ choices: [{ message: { content: "不是 SSE" } }] }),
        {
          status: 200,
          headers: { "content-type": "application/json" },
        },
      )) as unknown as typeof fetch;
    const rawPost: ChatTransport["rawPost"] = async () => {
      throw new Error("rawPost should not be called");
    };
    const outcome = await requestChatWithTransport(
      settings,
      [],
      {},
      transport(fetchImpl, rawPost),
    );
    assert.equal(outcome.content, "不是 SSE");
    assert.equal(outcome.streamed, false);
  });

  it("respects an already aborted signal", async () => {
    const controller = new AbortController();
    controller.abort();
    const rawPost: ChatTransport["rawPost"] = async () => {
      throw new Error("rawPost should not be called");
    };
    await assert.rejects(
      requestChatWithTransport(
        { ...settings, stream: false },
        [],
        { signal: controller.signal },
        transport(fetch, rawPost),
      ),
      { name: "AiAbortError" },
    );
  });
});
