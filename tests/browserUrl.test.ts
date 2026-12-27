import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { resolveBrowserInput } from "../src/browserUrl";
import { sanitizeSplitRatio } from "../src/settings";

describe("resolveBrowserInput", () => {
  it("keeps explicit http(s) URLs", () => {
    assert.equal(
      resolveBrowserInput(" https://example.com/a "),
      "https://example.com/a",
    );
    assert.equal(
      resolveBrowserInput("http://localhost:3000"),
      "http://localhost:3000",
    );
  });

  it("adds a scheme to bare domains and local addresses", () => {
    assert.equal(
      resolveBrowserInput("example.com/docs"),
      "https://example.com/docs",
    );
    assert.equal(resolveBrowserInput("localhost:5173"), "http://localhost:5173");
    assert.equal(
      resolveBrowserInput("127.0.0.1:8080/test"),
      "http://127.0.0.1:8080/test",
    );
  });

  it("turns anything else into a Bing query", () => {
    assert.equal(
      resolveBrowserInput("Obsidian 插件 开发"),
      "https://www.bing.com/search?q=Obsidian%20%E6%8F%92%E4%BB%B6%20%E5%BC%80%E5%8F%91",
    );
    assert.equal(resolveBrowserInput(""), null);
  });
});

describe("sanitizeSplitRatio", () => {
  it("defaults invalid values to half and clamps extremes", () => {
    assert.equal(sanitizeSplitRatio(undefined), 0.5);
    assert.equal(sanitizeSplitRatio("oops"), 0.5);
    assert.equal(sanitizeSplitRatio(0.01), 0.18);
    assert.equal(sanitizeSplitRatio(0.99), 0.7);
    assert.equal(sanitizeSplitRatio(0.6), 0.6);
  });
});
