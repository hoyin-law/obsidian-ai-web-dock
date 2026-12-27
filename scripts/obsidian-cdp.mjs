// Tiny zero-dependency Chrome DevTools Protocol helper used during manual QA
// of the isolated test instance. It never targets the user's normal profile.
import { writeFileSync } from "node:fs";

const PORT = Number(process.env.AIWD_CDP_PORT ?? 9333);
const args = process.argv.slice(2);
const command = args[0] ?? "tabs";

async function getPages() {
  const response = await fetch(`http://127.0.0.1:${PORT}/json`);
  return response.json();
}

function pickPage(pages) {
  const wanted = process.env.AIWD_CDP_PAGE;
  const pagesOnly = pages.filter((page) => page.type === "page");
  if (wanted) {
    return (
      pagesOnly.find((page) => page.title.includes(wanted)) ??
      pagesOnly.find((page) => page.url.includes(wanted)) ??
      pagesOnly[0]
    );
  }
  return (
    pagesOnly.find((page) => page.url.startsWith("app://obsidian.md/index.html")) ??
    pagesOnly.find((page) => page.url.includes("app://obsidian.md")) ??
    pagesOnly[0]
  );
}

class Cdp {
  constructor(url) {
    this.url = url;
    this.nextId = 1;
    this.pending = new Map();
  }

  async connect() {
    this.socket = new WebSocket(this.url);
    await new Promise((resolve, reject) => {
      this.socket.addEventListener("open", resolve, { once: true });
      this.socket.addEventListener("error", reject, { once: true });
    });
    this.socket.addEventListener("message", (event) => {
      const message = JSON.parse(event.data);
      if (message.id && this.pending.has(message.id)) {
        const { resolve, reject } = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (message.error) reject(new Error(JSON.stringify(message.error)));
        else resolve(message.result);
      }
    });
  }

  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  close() {
    this.socket?.close();
  }
}

async function evaluate(cdp, expression) {
  const result = await cdp.send("Runtime.evaluate", {
    expression,
    awaitPromise: true,
    returnByValue: true,
    userGesture: true,
  });
  if (result.exceptionDetails) {
    const detail =
      result.exceptionDetails.exception?.description ??
      result.exceptionDetails.text;
    throw new Error(detail);
  }
  return result.result?.value;
}

const pages = await getPages();
if (command === "tabs") {
  for (const page of pages) {
    console.log(page.id, page.type, page.title, page.url);
  }
  process.exit(0);
}

const page = pickPage(pages);
if (!page) throw new Error("No Obsidian page found.");
const cdp = new Cdp(page.webSocketDebuggerUrl);
await cdp.connect();

try {
  if (command === "eval") {
    const expression = args.slice(1).join(" ");
    const value = await evaluate(cdp, expression);
    if (typeof value === "string") console.log(value);
    else console.log(JSON.stringify(value, null, 2));
  } else if (command === "eval-file") {
    const source = await import("node:fs").then((fs) =>
      fs.readFileSync(args[1], "utf8"),
    );
    const value = await evaluate(cdp, source);
    if (typeof value === "string") console.log(value);
    else console.log(JSON.stringify(value, null, 2));
  } else if (command === "screenshot") {
    const target = args[1] ?? "/tmp/aiwd-obsidian.png";
    const result = await cdp.send("Page.captureScreenshot", {
      format: "png",
      captureBeyondViewport: false,
    });
    writeFileSync(target, Buffer.from(result.data, "base64"));
    console.log(target);
  } else if (command === "capture") {
    // JSON with optional clip: { path, x, y, width, height, scale }
    const options = JSON.parse(args[1] ?? "{}");
    const params = { format: "png", captureBeyondViewport: false };
    if (options.clip) params.clip = { ...options.clip, scale: 1 };
    if (options.quality) params.quality = options.quality;
    const result = await cdp.send("Page.captureScreenshot", params);
    writeFileSync(options.path ?? "/tmp/aiwd-obsidian.png", Buffer.from(result.data, "base64"));
    console.log(options.path ?? "/tmp/aiwd-obsidian.png");
  } else if (command === "emulate-phone") {
    const width = Number(args[1] ?? 390);
    const height = Number(args[2] ?? 844);
    await cdp.send("Page.enable").catch(() => undefined);
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width,
      height,
      deviceScaleFactor: 2,
      mobile: true,
      screenWidth: width,
      screenHeight: height,
    });
    await cdp.send("Emulation.setTouchEmulationEnabled", {
      enabled: true,
      maxTouchPoints: 5,
    });
    console.log(`emulated ${width}x${height}`);
  } else if (command === "emulate-reset") {
    await cdp.send("Emulation.clearDeviceMetricsOverride");
    await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: false });
    console.log("emulation reset");
  } else if (command === "resize-window") {
    const width = Number(args[1] ?? 420);
    const height = Number(args[2] ?? 900);
    const windowInfo = await cdp.send("Browser.getWindowForTarget", {
      targetId: page.id,
    });
    await cdp.send("Browser.setWindowBounds", {
      windowId: windowInfo.windowId,
      bounds: { windowState: "normal" },
    });
    await cdp.send("Browser.setWindowBounds", {
      windowId: windowInfo.windowId,
      bounds: { left: 40, top: 40, width, height },
    });
    console.log(`window ${width}x${height}`);
  } else if (command === "window-bounds") {
    const info = await cdp.send("Browser.getWindowForTarget", {
      targetId: page.id,
    });
    console.log(JSON.stringify(info, null, 2));
  } else if (command === "mouse-drag") {
    // { x1, y1, x2, y2, steps }
    const options = JSON.parse(args[1] ?? "{}");
    const steps = Math.max(1, Number(options.steps ?? 8));
    await cdp.send("Input.dispatchMouseEvent", {
      type: "mouseMoved",
      x: options.x1,
      y: options.y1,
    });
    await cdp.send("Input.dispatchMouseEvent", {
      type: "mousePressed",
      x: options.x1,
      y: options.y1,
      button: "left",
      buttons: 1,
      clickCount: 1,
    });
    for (let step = 1; step <= steps; step += 1) {
      const x = options.x1 + ((options.x2 - options.x1) * step) / steps;
      const y = options.y1 + ((options.y2 - options.y1) * step) / steps;
      await cdp.send("Input.dispatchMouseEvent", {
        type: "mouseMoved",
        x,
        y,
        button: "left",
        buttons: 1,
      });
    }
    await cdp.send("Input.dispatchMouseEvent", {
      type: "mouseReleased",
      x: options.x2,
      y: options.y2,
      button: "left",
      buttons: 0,
      clickCount: 1,
    });
    console.log("drag dispatched");
  } else if (command === "mouse-click") {
    const options = JSON.parse(args[1] ?? "{}");
    await cdp.send("Input.dispatchMouseEvent", {
      type: "mousePressed",
      x: options.x,
      y: options.y,
      button: "left",
      buttons: 1,
      clickCount: 1,
    });
    await cdp.send("Input.dispatchMouseEvent", {
      type: "mouseReleased",
      x: options.x,
      y: options.y,
      button: "left",
      buttons: 0,
      clickCount: 1,
    });
    console.log("click dispatched");
  } else if (command === "mouse-move") {
    const options = JSON.parse(args[1] ?? "{}");
    await cdp.send("Input.dispatchMouseEvent", {
      type: "mouseMoved",
      x: options.x,
      y: options.y,
      buttons: 0,
    });
    console.log("move dispatched");
  } else {
    throw new Error(`Unknown command: ${command}`);
  }
} finally {
  cdp.close();
}
