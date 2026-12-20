function token() {
  return process.env.TELEGRAM_BOT_TOKEN?.trim() ?? "";
}

export function telegramConfigured() {
  return token() !== "";
}

async function call(method, payload) {
  const botToken = token();
  if (!botToken) throw new Error("TELEGRAM_BOT_TOKEN is not set");
  const response = await fetch(`https://api.telegram.org/bot${botToken}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await response.json();
  if (!data.ok) {
    throw new Error(data.description || `Telegram ${method} failed`);
  }
  return data.result;
}

export async function sendMessage(chatId, text, extra = {}) {
  return call("sendMessage", {
    chat_id: chatId,
    text,
    disable_web_page_preview: true,
    ...extra,
  });
}

export async function getUpdates(offset) {
  return call("getUpdates", {
    offset,
    timeout: 25,
    allowed_updates: ["message", "callback_query"],
  });
}

export async function answerCallback(id) {
  return call("answerCallbackQuery", { callback_query_id: id });
}

export async function setMyCommands() {
  return call("setMyCommands", {
    commands: [
      { command: "start", description: "Start Rostyshka Check" },
      { command: "language", description: "Choose language" },
      { command: "help", description: "How checking works" },
    ],
  });
}
