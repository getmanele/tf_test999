import { Badge } from "@/components/ui/badge";
import { t } from "@/i18n";

export function RecheckStatus({ locale, check }) {
  const statusKey =
    check.status === "settled_true"
      ? "settledTrue"
      : check.status === "settled_false"
        ? "settledFalse"
        : "watching";
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
      <Badge>{t(locale, statusKey)}</Badge>
      <span>
        {t(locale, "resultsFound")}: {check.result_count}
      </span>
      <span>
        {t(locale, "rechecks")}: {check.recheck_count}
      </span>
      {check.next_check_at ? (
        <span>
          {t(locale, "nextRecheck")}: {formatWhen(check.next_check_at)}
        </span>
      ) : null}
    </div>
  );
}

function formatWhen(value) {
  try {
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(value));
  } catch {
    return String(value);
  }
}
