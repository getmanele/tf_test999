import { requireIdentity } from "../../../../cursor/identity.js";
import { listChecks } from "@/lib/checks";

export async function GET(request) {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;
  const checks = await listChecks(40);
  return Response.json(
    { checks },
    { headers: { "cache-control": "private, no-store" } },
  );
}
