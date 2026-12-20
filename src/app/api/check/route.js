import { requireIdentity } from "../../../../cursor/identity.js";
import { createCheck } from "@/lib/checks";
import { sameOriginWrite } from "@/lib/http";
import { detectLocale } from "@/i18n";

export async function POST(request) {
  if (!sameOriginWrite(request)) {
    return Response.json({ error: "Forbidden" }, { status: 403 });
  }
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;
  try {
    const body = await request.json();
    const language = detectLocale(
      body.language,
      request.headers.get("accept-language"),
    );
    const check = await createCheck({
      query: body.query,
      language,
      source: "api",
      rateKey: `viewer:${identity.sub}`,
    });
    return Response.json(check, {
      headers: { "cache-control": "private, no-store" },
    });
  } catch (error) {
    return Response.json(
      { error: error.message || "Check failed" },
      { status: error.status || 500 },
    );
  }
}
