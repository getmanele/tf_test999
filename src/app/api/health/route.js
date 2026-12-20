import { connection } from "next/server";
import { telegramStatus } from "@/lib/telegram-bot";

export async function GET() {
  await connection();
  return Response.json({
    ok: true,
    telegram: telegramStatus(),
  });
}
