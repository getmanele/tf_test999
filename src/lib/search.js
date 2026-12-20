import { fetchJson, fetchText } from "./http.js";
import { searchTelegramChannels } from "./telegram-channels.js";
import { outletFromTitle } from "./trusted.js";

const LANG_FEEDS = {
  en: { hl: "en-US", gl: "US", ceid: "US:en" },
  uk: { hl: "uk", gl: "UA", ceid: "UA:uk" },
  pl: { hl: "pl", gl: "PL", ceid: "PL:pl" },
  ru: { hl: "ru", gl: "RU", ceid: "RU:ru" },
};

function decodeXml(value) {
  return String(value || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#171;/g, "«")
    .replace(/&#187;/g, "»")
    .replace(/&nbsp;/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function parseRssItems(xml, platform) {
  const items = [];
  const blocks = String(xml).match(/<item>([\s\S]*?)<\/item>/g) || [];
  for (const block of blocks) {
    const title = decodeXml((block.match(/<title>([\s\S]*?)<\/title>/) || [])[1]);
    const link = decodeXml((block.match(/<link>([\s\S]*?)<\/link>/) || [])[1]);
    const description = decodeXml(
      (block.match(/<description>([\s\S]*?)<\/description>/) || [])[1],
    );
    const publishedAt = decodeXml(
      (block.match(/<pubDate>([\s\S]*?)<\/pubDate>/) || [])[1],
    );
    if (!title || !link) continue;
    items.push({
      title,
      url: link,
      snippet: description.slice(0, 400),
      outlet: outletFromTitle(title),
      platform,
      publishedAt,
    });
  }
  return items;
}

async function googleNews(query, locale, platform = "Google News") {
  const feed = LANG_FEEDS[locale] || LANG_FEEDS.en;
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=${feed.hl}&gl=${feed.gl}&ceid=${feed.ceid}`;
  const xml = await fetchText(url, { timeoutMs: 12000 });
  return parseRssItems(xml, platform);
}

function decodeHref(value) {
  return String(value || "")
    .replace(/&amp;/g, "&")
    .replace(/\\u003d/g, "=")
    .replace(/\\u0026/g, "&");
}

async function googleWeb(query, platform = "Google") {
  const url = `https://www.google.com/search?q=${encodeURIComponent(query)}&hl=ru&num=10&gbv=1`;
  const html = await fetchText(url, { timeoutMs: 12000 });
  if (/captcha|enablejs|unusual traffic|подозрительный трафик/i.test(html)) return [];
  const items = [];
  const blocks = html.match(/<a [^>]*href="\/url\?q=[^"]+"[\s\S]*?<\/a>/g) || [];
  for (const block of blocks) {
    const href = decodeURIComponent(decodeHref((block.match(/href="\/url\?q=([^"&]+)/) || [])[1] || ""));
    const title = decodeXml(block);
    if (!href.startsWith("http") || !title) continue;
    let host = "";
    try {
      host = new URL(href).hostname;
    } catch {
      continue;
    }
    items.push({
      title: title.slice(0, 180),
      url: href,
      snippet: title.slice(0, 400),
      outlet: outletFromTitle(title) || host,
      platform,
      publishedAt: new Date().toISOString(),
    });
  }
  return items;
}

function extraQueries(query, claimText) {
  const text = `${query} ${claimText}`.toLowerCase();
  const queries = [];
  if (/роствертол|rostvertol/.test(text)) {
    queries.push("Роствертол", "Ростов-на-Дону Роствертол", "вертолетный завод Ростов удар");
  } else if (/ростов|rostov/.test(text)) {
    queries.push("Ростов-на-Дону");
  }
  return [...new Set(queries)];
}

async function searchOpenVk(query) {
  const url = `https://vk.com/search/statuses?c%5Bq%5D=${encodeURIComponent(query)}`;
  const html = await fetchText(url, { timeoutMs: 12000 });
  const items = [];
  const blocks = String(html).split(/wall-?\d+_\d+/).slice(1);
  const ids = String(html).match(/wall-?\d+_\d+/g) || [];
  ids.forEach((id, index) => {
    const text = decodeXml(blocks[index] || "").slice(0, 400);
    if (!text) return;
    items.push({
      title: text.slice(0, 180),
      url: `https://vk.com/${id}`,
      snippet: text,
      outlet: "VK",
      platform: "VK",
      publishedAt: new Date().toISOString(),
    });
  });
  return items;
}

const STOP_WORDS = new Set([
  "стан",
  "після",
  "после",
  "новини",
  "новости",
  "відео",
  "видео",
  "канал",
  "сьогодні",
  "сегодня",
  "this",
  "that",
  "with",
  "from",
  "news",
]);

export function normalizeTopic(query) {
  return String(query || "")
    .toLowerCase()
    .replace(/ченгар/g, "чонгар")
    .replace(/чангар/g, "чонгар")
    .replace(/changar|chongar/g, "чонгар")
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function topicTokens(query) {
  return normalizeTopic(query)
    .replace(/мост[а-яіїєґ]*/g, "міст")
    .replace(/міст[а-яіїєґ]*/g, "міст")
    .split(/[^a-zа-яіїєґ0-9]+/i)
    .map((token) => token.trim())
    .filter((token) => token.length >= 4 && !STOP_WORDS.has(token));
}

function tokenHits(haystack, token) {
  if (haystack.includes(token)) return true;
  const stem = token.slice(0, Math.min(6, Math.max(5, token.length - 3)));
  return stem.length >= 5 && haystack.includes(stem);
}

export function isRelevantSource(item, query) {
  const tokens = topicTokens(query);
  if (!tokens.length) return false;
  const haystack = normalizeTopic(`${item.title || ""} ${item.snippet || ""}`)
    .replace(/мост[а-яіїєґ]*/g, "міст")
    .replace(/міст[а-яіїєґ]*/g, "міст");
  const hits = tokens.filter((token) => tokenHits(haystack, token));
  const distinctive = tokens.filter((token) => token.length >= 6);
  if (distinctive.length) {
    return distinctive.some((token) => tokenHits(haystack, token)) && hits.length >= 1;
  }
  return hits.length >= Math.min(2, tokens.length);
}

export function filterRelevantSources(items, query) {
  return items.filter((item) => isRelevantSource(item, query));
}

function mentionsPlant(item) {
  const haystack = normalizeTopic(`${item.title || ""} ${item.snippet || ""}`);
  if (/роствертол|rostvertol|вертолетн|вертол[её]тн|авиазавод|гелікоптер|вертолет/.test(haystack)) return true;
  return /ростов|rostov/.test(haystack) && /вертолет|завод/.test(haystack);
}

function mentionsClaim(item, topic) {
  const haystack = normalizeTopic(`${item.title || ""} ${item.snippet || ""}`);
  if (/роствертол|rostvertol/.test(topic)) {
    if (mentionsPlant(item)) return true;
    const local = haystack.replace(/это ростов|подпишись|прислать новость/g, " ");
    const folded = local.replace(/[a]/g, "а").replace(/[e]/g, "е").replace(/[o]/g, "о").replace(/[p]/g, "р").replace(/[c]/g, "с").replace(/[x]/g, "х").replace(/[y]/g, "у").replace(/[k]/g, "к").replace(/[m]/g, "м").replace(/[t]/g, "т");
    if (/крымск\w*\s+мост|запорож|крымский мост/.test(folded)) return false;
    return /ростов|rostov/.test(folded) && /атак|удар|дрон|беспилот|пораж|ураз|режим чс/.test(folded);
  }
  if (/ростов|rostov/.test(topic)) return /ростов|rostov/.test(haystack);
  return false;
}

async function bingNews(query) {
  const url = `https://www.bing.com/news/search?q=${encodeURIComponent(query)}&format=rss`;
  const xml = await fetchText(url, { timeoutMs: 12000 });
  return parseRssItems(xml, "Bing News");
}

async function wikipedia(query, locale) {
  const lang = locale === "uk" || locale === "pl" || locale === "ru" ? locale : "en";
  const url = `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&utf8=&format=json&srlimit=8`;
  const data = await fetchJson(url, { timeoutMs: 10000 });
  return (data?.query?.search || []).map((row) => ({
    title: row.title,
    url: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(row.title.replace(/ /g, "_"))}`,
    snippet: decodeXml(row.snippet),
    outlet: "Wikipedia",
    platform: "Wikipedia",
  }));
}

function uniqueByUrl(items) {
  const seen = new Set();
  const out = [];
  for (const item of items) {
    const key = `${item.title}|${item.outlet}`.toLowerCase();
    if (seen.has(key) || seen.has(item.url)) continue;
    seen.add(key);
    seen.add(item.url);
    out.push(item);
  }
  return out;
}

function searchPhrase(query) {
  return normalizeTopic(query)
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export async function searchCoverage(query, locale = "en", claimText = query) {
  const topic = normalizeTopic(`${query} ${claimText || ""}`);
  const searchTopic = searchPhrase(query) || topic;
  const queries = [searchTopic, ...extraQueries(query, claimText)];
  const tasks = [];
  for (const item of queries) {
    tasks.push(googleWeb(item));
    tasks.push(googleNews(item, locale === "ru" ? "ru" : locale));
    tasks.push(googleNews(`${item} when:2d`, "ru"));
    tasks.push(googleNews(item, "uk"));
    tasks.push(googleWeb(`${item} site:vk.com`, "VK"));
    tasks.push(googleWeb(`${item} site:facebook.com`, "Facebook"));
    tasks.push(googleNews(`${item} site:vk.com`, "ru", "VK"));
    tasks.push(googleNews(`${item} site:facebook.com`, "ru", "Facebook"));
    tasks.push(searchOpenVk(item));
  }
  const settled = await Promise.allSettled(tasks);
  const collected = [];
  const platforms = [];
  for (const result of settled) {
    if (result.status !== "fulfilled") continue;
    collected.push(...result.value);
    for (const item of result.value) {
      if (!platforms.includes(item.platform)) platforms.push(item.platform);
    }
  }
  const telegramItems = await searchTelegramChannels(`${query} ${claimText || ""}`).catch(() => []);
  if (telegramItems.length && !platforms.includes("Telegram")) platforms.push("Telegram");
  const plantTopic = /роствертол|rostvertol/.test(topic);
  const recentNews = uniqueByUrl(collected)
    .filter((item) => (plantTopic ? mentionsPlant(item) : isRelevantSource(item, topic) || mentionsClaim(item, topic)))
    .filter((item) => item.platform === "Google" || isRecent(item.publishedAt, 72));
  const telegramTokens = topicTokens(searchTopic);
  const recentTelegram = uniqueByUrl(telegramItems)
    .filter((item) => isRelevantSource(item, searchTopic) || mentionsClaim(item, topic))
    .filter((item) => {
      const haystack = normalizeTopic(`${item.title || ""} ${item.snippet || ""}`)
        .replace(/мост[а-яіїєґ]*/g, "міст")
        .replace(/міст[а-яіїєґ]*/g, "міст");
      if (mentionsClaim(item, topic)) return true;
      const tokensMatch = telegramTokens.every(
        (token) => haystack.includes(token) || haystack.includes(token.slice(0, 6)),
      );
      if (!tokensMatch) return false;
      if (!/(мост|міст|bridge)/i.test(topic)) return true;
      return /чонгар[а-яіїєґ]*\s+(мост|міст)|(мост|міст)[а-яіїєґ]*\s+(?:біля\s+|возле\s+|у\s+|в\s+районе\s+|в\s+районі\s+)?чонгар|chongar\s+bridge|bridge.{0,24}chongar/i.test(
        `${item.title || ""} ${item.snippet || ""}`,
      );
    })
    .filter((item) => isRecent(item.publishedAt, /роствертол|rostvertol|ростов|rostov/.test(topic) ? 72 : 24 * 30));
  return {
    items: uniqueByUrl([
      ...recentNews.slice(0, 80),
      ...recentTelegram.slice(0, 20),
      ...recentNews.slice(80),
      ...recentTelegram.slice(20),
    ]).slice(0, 100),
    platforms,
  };
}

function isRecent(publishedAt, hours) {
  const stamp = Date.parse(publishedAt || "");
  if (!Number.isFinite(stamp)) return false;
  return Date.now() - stamp <= hours * 60 * 60 * 1000;
}

export async function searchAiSignals(query) {
  const aiQuery = `${query} (deepfake OR "AI generated" OR "generated by AI" OR нейросеть OR діпфейк OR "sztuczna inteligencja")`;
  try {
    const items = await googleNews(aiQuery, "en");
    return items.slice(0, 20);
  } catch {
    return [];
  }
}
