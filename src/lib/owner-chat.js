import { sql } from "./db.js";

const OWNER_TELEGRAM_ID = "265815885";

export function isSavedChatUser(telegramId) {
  return String(telegramId || "") === OWNER_TELEGRAM_ID;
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
