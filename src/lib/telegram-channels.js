import { fetchText } from "./http.js";

const GEO_CHANNELS = [
  {
    id: "crimea-kherson",
    match: /чонгар|крым|крим|crimea|херсон|kherson|геническ|генічеськ|джанкой|армянск|перекоп/i,
    channels: [
      { username: "crimeanwind", title: "Крымский ветер" },
      { username: "kherson_non_fake", title: "Херсон: Non Fake" },
      { username: "suspilnekherson", title: "Суспільне Херсон" },
      { username: "tavria_kherson", title: "Таврия Херсон" },
      { username: "kherson_inf", title: "Kherson INFO" },
    ],
  },
  {
    id: "rostov",
    match: /ростов|rostov|роствертол|rostvertol/i,
    channels: [
      { username: "etorostov", title: "Это Ростов новости" },
      { username: "privet_rostov_ru", title: "Privet-Rostov.ru" },
      { username: "rostovnews61", title: "Новости Ростова" },
      { username: "bloknot_rostov", title: "Блокнот Ростов" },
      { username: "rostov_news", title: "Ростов Новости" },
      { username: "rnd_my", title: "Новости Ростова-на-Дону" },
    ],
  },
  {
    id: "ukraine",
    match: /украин|україн|ukraine|киев|київ|kyiv|одесс|одес|харьк|харків|львов|львів|запорож|запоріж/i,
    channels: [
      { username: "suspilnenews", title: "Суспільне Новини" },
      { username: "uniannet", title: "УНИАН" },
      { username: "hromadske_ua", title: "hromadske" },
      { username: "truexanewsua", title: "Труха Украина" },
    ],
  },
];

function decodeHtml(value) {
  return String(value || "")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function channelsForQuery(query) {
  const text = String(query || "");
  const matched = GEO_CHANNELS.filter((region) => region.match.test(text));
  const channels = [];
  const seen = new Set();
  for (const region of matched) {
    for (const channel of region.channels) {
      if (seen.has(channel.username)) continue;
      seen.add(channel.username);
      channels.push(channel);
    }
  }
  return channels;
}

function searchTerm(query) {
  const text = String(query || "").toLowerCase();
  if (text.includes("чонгар")) return "чонгар";
  if (text.includes("роствертол") || text.includes("rostvertol")) return "Роствертол";
  if (text.includes("ростов") || text.includes("rostov")) return "Ростов";
  const token = text
    .split(/[^a-zа-яіїєґ0-9]+/i)
    .filter((part) => part.length >= 5)
    .sort((a, b) => b.length - a.length)[0];
  return token || text.trim();
}

function parseChannelPosts(html, channel) {
  const posts = [];
  const blocks = String(html || "").split("tgme_widget_message_wrap").slice(1);
  for (const block of blocks) {
    const publishedAt = (block.match(/datetime="([^"]+)"/) || [])[1] || "";
    const post = (block.match(/data-post="([^"]+)"/) || [])[1] || "";
    const text = decodeHtml((block.match(/tgme_widget_message_text[^>]*>([\s\S]*?)<\/div>/) || [])[1] || "");
    if (!text || !post) continue;
    posts.push({
      title: text.slice(0, 180),
      url: `https://t.me/${post}`,
      snippet: text.slice(0, 400),
      outlet: channel.title,
      platform: "Telegram",
      publishedAt,
    });
  }
  return posts;
}

async function readChannelPages(channel, startUrl, pages) {
  const items = [];
  let url = startUrl;
  for (let page = 0; page < pages; page += 1) {
    const html = await fetchText(url, { timeoutMs: 10000 });
    const posts = parseChannelPosts(html, channel);
    items.push(...posts);
    const ids = posts
      .map((post) => Number(String(post.url).split("/").pop()))
      .filter((id) => Number.isFinite(id));
    if (!ids.length) break;
    url = `https://t.me/s/${channel.username}?before=${Math.min(...ids)}`;
  }
  return items;
}

export async function searchTelegramChannels(query) {
  const channels = channelsForQuery(query);
  if (!channels.length) return [];
  const term = searchTerm(query);
  const rostov = /ростов|rostov|роствертол|rostvertol/i.test(String(query || ""));
  const settled = await Promise.allSettled(
    channels.map(async (channel) => {
      const found = await readChannelPages(
        channel,
        `https://t.me/s/${channel.username}?q=${encodeURIComponent(term)}`,
        1,
      );
      if (!rostov) return found;
      const recent = await readChannelPages(channel, `https://t.me/s/${channel.username}`, 3);
      const attack = await readChannelPages(
        channel,
        `https://t.me/s/${channel.username}?q=${encodeURIComponent("атака")}`,
        1,
      );
      return [...found, ...recent, ...attack];
    }),
  );
  const items = [];
  for (const result of settled) {
    if (result.status === "fulfilled") items.push(...result.value);
  }
  return items;
}
