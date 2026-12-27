// Local mock server used for manual/plugin verification. It implements just
// enough of an OpenAI-compatible streaming API and serves a tiny test page.
import http from "node:http";
import { appendFileSync } from "node:fs";

const PORT = Number(process.env.AIWD_MOCK_PORT ?? 8765);
const LOG = process.env.AIWD_MOCK_LOG ?? "/tmp/aiwd-mock-requests.jsonl";

const page = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>AI Web Dock 本地测试页</title>
  <style>
    :root { color-scheme: light dark; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
    body { margin: 0; padding: 32px; background: #f5f3ff; color: #1f2340; }
    .card { max-width: 560px; margin: 0 auto; padding: 28px; border: 1px solid #ddd6fe; border-radius: 18px; background: #fff; box-shadow: 0 8px 30px #4c1d9520; }
    h1 { margin-top: 0; font-size: 24px; }
    code { padding: 2px 5px; border-radius: 5px; background: #ede9fe; }
  </style>
</head>
<body>
  <main class="card">
    <h1>内置网页加载成功</h1>
    <p>这是 <code>AI Web Dock</code> 的本地测试页面。</p>
    <p>如果你能看到这张卡片，说明嵌入浏览器可以加载普通网页。</p>
  </main>
</body>
</html>`;

function cors(response) {
  response.setHeader("Access-Control-Allow-Origin", "*");
  response.setHeader("Access-Control-Allow-Headers", "authorization,content-type");
  response.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
}

function replyContent(request) {
  const last = request.messages?.at(-1)?.content ?? "";
  const hasNote = last.includes("<note>");
  return [
    "你好！这是**流式回答**。",
    "",
    hasNote
      ? "我收到了当前笔记的内容，测试上下文附带成功。"
      : "我没有收到当前笔记的附加内容。",
    "",
    "- 第一条：界面应该逐字更新",
    "- 第二条：完成后应该渲染 Markdown",
    "",
    "```js",
    'console.log("AI Web Dock OK");',
    "```",
  ].join("\n");
}

const server = http.createServer(async (request, response) => {
  cors(response);
  if (request.method === "OPTIONS") {
    response.writeHead(204);
    response.end();
    return;
  }
  const url = new URL(request.url ?? "/", `http://${request.headers.host}`);
  if (request.method === "GET" && url.pathname === "/test-page") {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    response.end(page);
    return;
  }
  if (request.method === "GET" && url.pathname === "/favicon.ico") {
    response.writeHead(204);
    response.end();
    return;
  }
  if (url.pathname === "/__requests") {
    response.writeHead(200, { "content-type": "application/json" });
    response.end(
      JSON.stringify({
        log: LOG,
        hint: "Read the JSONL log from disk.",
      }),
    );
    return;
  }
  if (
    request.method !== "POST" ||
    !url.pathname.endsWith("/chat/completions")
  ) {
    response.writeHead(404, { "content-type": "application/json" });
    response.end(JSON.stringify({ error: { message: "not found" } }));
    return;
  }

  let raw = "";
  for await (const chunk of request) raw += chunk;
  let body = {};
  try {
    body = JSON.parse(raw);
  } catch {
    response.writeHead(400, { "content-type": "application/json" });
    response.end(JSON.stringify({ error: { message: "invalid json" } }));
    return;
  }
  appendFileSync(
    LOG,
    `${JSON.stringify({
      receivedAt: new Date().toISOString(),
      authorization: request.headers.authorization,
      stream: body.stream,
      model: body.model,
      messages: body.messages,
    })}\n`,
  );

  const content = replyContent(body);
  if (!body.stream) {
    response.writeHead(200, { "content-type": "application/json" });
    response.end(
      JSON.stringify({
        id: "mock-completion",
        model: body.model,
        choices: [{ message: { role: "assistant", content } }],
      }),
    );
    return;
  }

  response.writeHead(200, {
    "content-type": "text/event-stream; charset=utf-8",
    "cache-control": "no-cache",
    connection: "keep-alive",
  });
  const pieces = content.match(/[\s\S]{1,8}/g) ?? [content];
  for (const piece of pieces) {
    response.write(
      `data: ${JSON.stringify({
        choices: [{ delta: { content: piece } }],
      })}\n\n`,
    );
    await new Promise((resolve) => setTimeout(resolve, 55));
  }
  response.write("data: [DONE]\n\n");
  response.end();
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`AI Web Dock mock server: http://127.0.0.1:${PORT}`);
});
