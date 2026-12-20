import { sql } from "./db.js";

export function isSavedChatUser(telegramId) {
  const ownerId = process.env.TELEGRAM_OWNER_ID?.trim() ?? "";
  return Boolean(ownerId) && String(telegramId || "") === ownerId;
}

export async function saveOwnerChatMessage({ telegramId, direction, text }) {
  if (!isSavedChatUser(telegramId)) return;
  const message = String(text || "").trim();
  if (!message) return;
  await sql(
    `insert into bot_chat_messages (telegram_id, direction, message_text)
     values ($1, $2, $3)`,
    [String(telegramId), direction, message.slice(0, 4000)],
  );
}
