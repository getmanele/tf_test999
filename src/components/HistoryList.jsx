"use client";

import { Badge } from "@/components/ui/badge";
import { t } from "@/i18n";

export function HistoryList({ locale, items, onOpen }) {
  if (!items.length) {
    return <p className="text-sm text-muted-foreground">{t(locale, "historyEmpty")}</p>;
  }
  return (
    <ul className="space-y-2">
      {items.map((item) => (
        <li key={item.id}>
          <button
            type="button"
            onClick={() => onOpen(item.id)}
            className="flex w-full items-start justify-between gap-3 rounded-lg border border-border/70 px-3 py-2 text-left hover:bg-muted/60"
          >
            <span className="text-sm">{item.query}</span>
            <Badge variant="outline">
              {item.true_pct}/{item.false_pct}
            </Badge>
          </button>
        </li>
      ))}
    </ul>
  );
}
