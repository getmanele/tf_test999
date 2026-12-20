import { detectLocale, t } from "../i18n/index.js";
import { allowTelegramOwner, createCheck, getUserByTelegram, upsertUser } from "./checks.js";
import { saveOwnerChatMessage } from "./owner-chat.js";
import {
  answerCallback,
  getUpdates,
  sendMessage,
  setMyCommands,
  telegramConfigured,
} from "./telegram-api.js";

const state = globalThis;

function languageKeyboard() {
  return {
    inline_keyboard: [
      [
        { text: "English", callback_data: "lang:en" },
        { text: "Українська", callback_data: "lang:uk" },
      ],
      [
        { text: "Polski", callback_data: "lang:pl" },
        { text: "Русский", callback_data: "lang:ru" },
      ],
    ],
  };
}

function formatResult(locale, check) {
  const lines = [
    `${t(locale, "headlineLabel")}: ${check.headline || check.query}`,
    `${t(locale, "searchLabel")}: ${check.query}`,
    check.post_text ? `${t(locale, "postLabel")}: ${check.post_text}` : "",
    check.video_analysis ? `${t(locale, "videoLabel")}: ${check.video_analysis}` : "",
    `${t(locale, "trueLabel")}: ${check.true_pct}%`,
    `${t(locale, "falseLabel")}: ${check.false_pct}%`,
    `${t(locale, "aiLabel")}: ${check.ai_pct}%`,
    `${t(locale, "resultsFound")}: ${check.result_count}`,
    check.summary,
    t(locale, "weekPlan"),
  ];
  const top = (check.sources || []).slice(0, 5);
  if (top.length) {
    lines.push("", t(locale, "sources"));
    for (const source of top) {
      lines.push(`• ${source.outlet || ""} — ${source.title}`);
    }
  }
  return lines.filter(Boolean).join("\n");
}

async function localeFor(from) {
  const stored = await getUserByTelegram(from.id);
  if (stored?.language_locked) return stored.language;
  return detectLocale(stored?.language, from.language_code);
}

async function rejectIfNotOwner(from, chatId, locale, claim = false) {
  const allowed = await allowTelegramOwner(from.id, { claim });
  if (allowed) return false;
  if (chatId) await sendMessage(chatId, t(locale, "ownerOnly"));
  return true;
}

export async function handleTelegramUpdate(update) {
  if (update.callback_query) {
    const query = update.callback_query;
    const from = query.from;
    const locale = detectLocale(from.language_code);
    if (await rejectIfNotOwner(from, query.message?.chat?.id, locale)) {
      await answerCallback(query.id);
      return;
    }
    const data = String(query.data || "");
    if (data.startsWith("lang:")) {
      const language = data.slice(5);
      await upsertUser({
        telegramId: from.id,
        username: from.username,
        firstName: from.first_name,
        language,
        lockLanguage: true,
      });
      await answerCallback(query.id);
      await sendMessage(query.message.chat.id, t(language, "languageSaved"));
    }
    return;
  }

  const message = update.message;
  if (!message?.from) return;
  const chatId = message.chat.id;
  const from = message.from;
  const text = messageTopic(message);
  const locale = await localeFor(from);
  await saveOwnerChatMessage({
    telegramId: from.id,
    direction: "in",
    text: text || (message.video || message.video_note || message.document ? "[video]" : ""),
  });
  const claim = text === "/start" || text.startsWith("/start ");
  if (await rejectIfNotOwner(from, chatId, locale, claim)) return;

  await upsertUser({
    telegramId: from.id,
    username: from.username,
    firstName: from.first_name,
    language: locale,
    lockLanguage: false,
  });

  if (!text) {
    if (message.video || message.video_note || message.document) {
      const reply = t(locale, "startHint");
      await sendMessage(chatId, reply);
      await saveOwnerChatMessage({ telegramId: from.id, direction: "out", text: reply });
    }
    return;
  }

  if (text === "/start" || text.startsWith("/start ")) {
    await sendMessage(
      chatId,
      `${t(locale, "appName")}\n\n${t(locale, "startHint")}\n${t(locale, "openaiNote")}\n\n${t(locale, "chooseLanguage")}`,
      { reply_markup: languageKeyboard() },
    );
    return;
  }
  if (text === "/language" || text === "/lang") {
    await sendMessage(chatId, t(locale, "chooseLanguage"), {
      reply_markup: languageKeyboard(),
    });
    return;
  }
  if (text === "/help") {
    await sendMessage(
      chatId,
      `${t(locale, "startHint")}\n${t(locale, "openaiNote")}\n${t(locale, "weekPlan")}`,
    );
    return;
  }

  await sendMessage(chatId, t(locale, "checking"));
  try {
    const check = await createCheck({
      query: text,
      language: locale,
      telegramId: from.id,
      username: from.username,
      firstName: from.first_name,
      source: "telegram",
      rateKey: `tg:${from.id}`,
    });
    const reply = formatResult(locale, check);
    await sendMessage(chatId, reply);
    await saveOwnerChatMessage({ telegramId: from.id, direction: "out", text: reply });
  } catch (error) {
    const reply = error.message || t(locale, "errorGeneric");
    await sendMessage(chatId, reply);
    await saveOwnerChatMessage({ telegramId: from.id, direction: "out", text: reply });
  }
}

function messageTopic(message) {
  const parts = [message.text, message.caption];
  const entities = [...(message.entities || []), ...(message.caption_entities || [])];
  for (const entity of entities) {
    if (entity?.url) parts.push(entity.url);
  }
  return parts.filter(Boolean).join("\n").trim();
}

export async function startTelegramPolling() {
  if (!telegramConfigured()) {
    console.log("telegram: token missing, polling skipped");
    return;
  }
  if (state.telegramPolling) return;
  state.telegramPolling = true;
  try {
    await setMyCommands();
  } catch (error) {
    console.error("telegram commands", error.message);
  }
  let offset = 0;
  console.log("telegram: polling started");
  while (state.telegramPolling) {
    try {
      const updates = await getUpdates(offset);
      for (const update of updates) {
        offset = update.update_id + 1;
        await handleTelegramUpdate(update);
      }
    } catch (error) {
      console.error("telegram poll", error.message);
      await new Promise((resolve) => setTimeout(resolve, 3000));
    }
  }
}

export function telegramStatus() {
  return {
    configured: telegramConfigured(),
    polling: Boolean(state.telegramPolling),
  };
}
