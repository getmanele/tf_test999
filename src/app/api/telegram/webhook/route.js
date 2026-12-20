import { handleTelegramUpdate } from "@/lib/telegram-bot";

export async function POST(request) {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim() ?? "";
  if (!secret) {
    return Response.json({ error: "Webhook is disabled" }, { status: 403 });
  }
  const header = request.headers.get("x-telegram-bot-api-secret-token") || "";
  if (header !== secret) {
    return Response.json({ error: "Forbidden" }, { status: 403 });
  }
  const update = await request.json();
  await handleTelegramUpdate(update);
  return Response.json({ ok: true });
}
