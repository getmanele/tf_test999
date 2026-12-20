import { fetchJson, fetchPublicText } from "./http.js";
import { assertPublicHttpUrl, extractUrl, isVideoUrl } from "./safe-url.js";
import { analyzePostVideo } from "./video-analysis.js";

function youtubeId(url) {
  try {
    const parsed = new URL(url);
    if (parsed.hostname.includes("youtu.be")) return parsed.pathname.slice(1);
    return parsed.searchParams.get("v");
  } catch {
    return null;
  }
}

function replaceKeepCase(text, pattern, replacement) {
  return text.replace(pattern, (match) => {
    if (match[0] === match[0].toLocaleUpperCase("uk-UA")) {
      return replacement[0].toLocaleUpperCase("uk-UA") + replacement.slice(1);
    }
    return replacement;
  });
}

export function correctHeadline(value) {
  return replaceKeepCase(
    replaceKeepCase(
      replaceKeepCase(String(value || ""), /ченгар/gi, "чонгар"),
      /чангар/gi,
      "чонгар",
    ),
    /changar/gi,
    "chongar",
  )
    .replace(/\s+/g, " ")
    .trim();
}

export function searchQueryFromHeadline(headline) {
  const corrected = correctHeadline(headline).replace(/[.!?…]+$/g, "").trim();
  const subject = corrected.replace(/^(стан|состояние|situation)\s+/i, "").trim() || corrected;
  if (/чонгар/i.test(subject) && /(міст|мост|bridge)/i.test(subject)) {
    return "Чонгарский мост";
  }
  return subject;
}

export function headlineFromPost(text) {
  const clean = String(text || "")
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean) return "";
  const sentence = clean.split(/(?<=[.!?…])\s+/)[0] || clean;
  return sentence.trim();
}

function telegramPost(url) {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./, "").toLowerCase();
    if (host !== "t.me" && host !== "telegram.me") return null;
    const match = parsed.pathname.match(/^\/(?:s\/)?([A-Za-z0-9_]{4,})\/(\d+)\/?$/);
    if (!match) return null;
    return { channel: match[1], id: match[2], url: `https://t.me/${match[1]}/${match[2]}` };
  } catch {
    return null;
  }
}

async function readTelegramPost(post) {
  const html = await fetchPublicText(post.url, { timeoutMs: 10000 });
  const description =
    (html.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)/i) ||
      html.match(/<meta[^>]+name=["']twitter:description["'][^>]+content=["']([^"']+)/i) ||
      [])[1] || "";
  const title =
    (html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)/i) || [])[1] || "";
  const text = decodeBasic(description)
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  const hasVideo = /og:video|tgme_widget_message_video/i.test(html);
  return {
    text,
    author: decodeBasic(title),
    hasVideo,
  };
}

function xStatus(url) {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./, "").toLowerCase();
    if (!["x.com", "twitter.com", "mobile.twitter.com", "mobile.x.com"].includes(host)) {
      return null;
    }
    const match = parsed.pathname.match(/\/status\/(\d{5,25})/);
    if (!match) return null;
    return { id: match[1], url: `https://x.com/i/status/${match[1]}` };
  } catch {
    return null;
  }
}

function decodeBasic(value) {
  return String(value || "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

function stripTags(value) {
  return decodeBasic(String(value || "").replace(/<[^>]+>/g, " "));
}

function textFromOembed(html) {
  const paragraph = String(html || "").match(/<p\b[^>]*>([\s\S]*?)<\/p>/i);
  return stripTags(paragraph?.[1] || "");
}

async function readXPost(status) {
  const attempts = [];
  try {
    const data = await fetchJson(`https://api.fxtwitter.com/i/status/${status.id}`, {
      timeoutMs: 10000,
    });
    const tweet = data?.tweet;
    const text = String(tweet?.text || "").trim();
    if (text) {
      const video = tweet?.media?.videos?.[0] || null;
      attempts.push({
        text,
        author: tweet?.author?.name || "",
        video: video
          ? {
              url: video.formats?.find((item) => item.container === "mp4" && item.bitrate && item.bitrate <= 700000)?.url || video.url,
              thumbnail: video.thumbnail_url || "",
              duration: video.duration,
              width: video.width,
              height: video.height,
            }
          : null,
      });
    }
  } catch {
    // Try the official embed next.
  }
  try {
    const data = await fetchJson(
      `https://publish.twitter.com/oembed?omit_script=1&url=${encodeURIComponent(status.url)}`,
      { timeoutMs: 10000 },
    );
    const text = textFromOembed(data?.html);
    if (text) {
      attempts.push({
        text,
        author: data?.author_name || "",
        video: /pic\.(twitter|x)\.com|video/i.test(String(data?.html || "")) ? { url: "", thumbnail: "" } : null,
      });
    }
  } catch {
    // Page metadata is the last source.
  }
  return attempts.find((item) => usefulTopic(headlineFromPost(item.text))) || attempts[0] || null;
}

async function pageTitle(url) {
  const html = await fetchPublicText(url, { timeoutMs: 8000 });
  const title =
    (html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)/i) ||
      html.match(/<meta[^>]+name=["']twitter:title["'][^>]+content=["']([^"']+)/i) ||
      html.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)/i) ||
      html.match(/<title>([^<]+)<\/title>/i) ||
      [])[1] || "";
  return decodeBasic(title);
}

function claimFromPost({ text, headline, url, kind, videoAnalysis, author }) {
  const cleanHeadline = correctHeadline(headline);
  const searchQuery = searchQueryFromHeadline(cleanHeadline);
  return {
    query: searchQuery,
    headline: cleanHeadline,
    postText: text,
    videoAnalysis: videoAnalysis || "",
    kind,
    url,
    title: cleanHeadline,
    author: author || "",
  };
}

export async function resolveClaim(raw) {
  const text = String(raw || "").trim();
  const url = extractUrl(text);
  if (!url) {
    const headline = headlineFromPost(text) || text;
    return claimFromPost({
      text,
      headline,
      url: null,
      kind: "news",
      videoAnalysis: "",
    });
  }
  await assertPublicHttpUrl(url);
  const caption = text.replace(url, "").trim();

  const telegram = telegramPost(url);
  if (telegram) {
    try {
      const post = await readTelegramPost(telegram);
      const postText = [post.text, caption].filter(Boolean).join("\n").trim();
      const headline = headlineFromPost(post.text) || headlineFromPost(caption);
      if (usefulTopic(headline)) {
        return claimFromPost({
          text: postText || headline,
          headline,
          url,
          kind: post.hasVideo ? "video" : "news",
          videoAnalysis: post.hasVideo ? "Video attached." : "",
          author: post.author || "",
        });
      }
    } catch {
      // Fall through to the short-label check.
    }
  }

  if (isVideoUrl(url)) {
    const id = youtubeId(url);
    if (id) {
      try {
        const data = await fetchJson(
          `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}&format=json`,
        );
        const title = data.title || caption || text;
        return claimFromPost({
          text: title,
          headline: headlineFromPost(title) || title,
          url,
          kind: "video",
          videoAnalysis: data.author_name ? `YouTube: ${data.author_name}` : "",
          author: data.author_name || "",
        });
      } catch {
        const fallback = caption || text;
        return claimFromPost({
          text: fallback,
          headline: headlineFromPost(fallback) || fallback,
          url,
          kind: "video",
        });
      }
    }
    const fallback = caption || text.replace(url, "").trim() || url;
    return claimFromPost({
      text: fallback,
      headline: headlineFromPost(caption) || fallback,
      url,
      kind: "video",
    });
  }

  const status = xStatus(url);
  if (status) {
    const post = await readXPost(status);
    const postText = [post?.text, caption].filter(Boolean).join("\n").trim();
    const headline = headlineFromPost(post?.text) || headlineFromPost(caption);
    if (usefulTopic(headline)) {
      const videoAnalysis = post?.video?.url || post?.video?.thumbnail
        ? await analyzePostVideo({
            url: post.video.url,
            thumbnail: post.video.thumbnail,
            duration: post.video.duration,
            width: post.video.width,
            height: post.video.height,
          })
        : post?.video
          ? "Video attached."
          : "";
      return claimFromPost({
        text: postText || headline,
        headline,
        url,
        kind: post?.video ? "video" : "news",
        videoAnalysis,
        author: post?.author || "",
      });
    }
  }

  try {
    const decoded = await pageTitle(url);
    const headline = usefulTopic(caption)
      ? headlineFromPost(caption)
      : usefulTopic(decoded)
        ? headlineFromPost(decoded)
        : "";
    if (!usefulTopic(headline)) {
      return claimFromPost({
        text: caption || decoded || text,
        headline: headline || decoded || caption || text,
        url,
        kind: "news",
      });
    }
    return claimFromPost({
      text: caption || decoded,
      headline,
      url,
      kind: "news",
    });
  } catch {
    const headline = headlineFromPost(caption);
    return claimFromPost({
      text: caption || text,
      headline: headline || caption || text,
      url,
      kind: "news",
    });
  }
}

export function usefulTopic(value) {
  const text = String(value || "")
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (text.length < 8) return false;
  if (/^(x|twitter|telegram|youtube|x\.com)$/i.test(text)) return false;
  if (/^(x|twitter)(\s*\(formerly twitter\))?$/i.test(text)) return false;
  if (/^(x|twitter)\s*[|/·:—-]/i.test(text)) return false;
  if (/on x$/i.test(text) && text.length < 80) return false;
  return true;
}
