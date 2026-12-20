import { Agent } from "undici";
import { assertPublicHttpUrl } from "./safe-url.js";

const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36";

export async function fetchText(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 12000);
  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        "User-Agent": UA,
        Accept: options.accept || "*/*",
        ...(options.headers || {}),
      },
      redirect: "follow",
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} for ${url}`);
    }
    return await response.text();
  } finally {
    clearTimeout(timer);
  }
}

async function readLimited(response, maxBytes = 512_000) {
  const reader = response.body?.getReader();
  if (!reader) return "";
  const chunks = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      throw new Error("Response too large");
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(chunks.map((chunk) => Buffer.from(chunk))));
}

export async function fetchPublicText(url, options = {}) {
  let current = String(url);
  for (let hop = 0; hop < 5; hop += 1) {
    const target = await assertPublicHttpUrl(current);
    const pinnedHost = target.parsed.hostname.toLowerCase();
    const dispatcher = new Agent({
      connect: {
        lookup(hostname, opts, callback) {
          if (String(hostname).toLowerCase() !== pinnedHost) {
            callback(new Error("Unexpected host"));
            return;
          }
          if (opts?.all) {
            callback(null, [{ address: target.address, family: target.family }]);
            return;
          }
          callback(null, target.address, target.family);
        },
      },
    });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 12000);
    try {
      const response = await fetch(current, {
        signal: controller.signal,
        dispatcher,
        headers: {
          "User-Agent": UA,
          Accept: options.accept || "*/*",
        },
        redirect: "manual",
      });
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        if (!location) throw new Error("Redirect without location");
        current = new URL(location, current).toString();
        continue;
      }
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      return await readLimited(response);
    } finally {
      clearTimeout(timer);
      await dispatcher.close().catch(() => undefined);
    }
  }
  throw new Error("Too many redirects");
}

export async function fetchJson(url, options = {}) {
  const text = await fetchText(url, { ...options, accept: "application/json" });
  return JSON.parse(text);
}

export function sameOriginWrite(request) {
  const site = request.headers.get("sec-fetch-site");
  if (!site) return true;
  return site === "same-origin" || site === "none";
}
