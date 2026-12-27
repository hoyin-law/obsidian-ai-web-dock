/**
 * Turns what a user typed in the address bar into either an http(s) URL or a
 * web search URL. Everything that is not an explicit URL is treated as a
 * search query, which matches the behaviour people expect from a browser.
 */
export function resolveBrowserInput(raw: string): string | null {
  const input = raw.trim();
  if (!input) return null;
  if (/^https?:\/\//i.test(input)) return input;
  if (
    /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:[/?#].*)?$/i.test(input)
  ) {
    return `http://${input}`;
  }
  if (
    !/\s/.test(input) &&
    /^(?:www\.)?[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+(?:[/:?#].*)?$/i.test(
      input,
    )
  ) {
    return `https://${input}`;
  }
  return `https://www.bing.com/search?q=${encodeURIComponent(input)}`;
}
