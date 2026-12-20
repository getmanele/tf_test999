import { requireIdentity } from "../../../../../cursor/identity.js";
import { getCheck } from "@/lib/checks";

export async function GET(request, { params }) {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;
  const { id } = await params;
  const check = await getCheck(Number(id));
  if (!check) return Response.json({ error: "Not found" }, { status: 404 });
  const { telegram_id: _telegramId, user_id: _userId, ...safe } = check;
  return Response.json(safe, {
    headers: { "cache-control": "private, no-store" },
  });
}
