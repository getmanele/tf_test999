import { Badge } from "@/components/ui/badge";
import { t } from "@/i18n";

export function SourceList({ locale, sources }) {
  if (!sources?.length) {
    return <p className="text-sm text-muted-foreground">{t(locale, "noResults")}</p>;
  }
  return (
    <ul className="space-y-3">
      {sources.slice(0, 20).map((source) => (
        <li key={`${source.url}-${source.title}`} className="rounded-lg border border-border/70 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline">{t(locale, `verdict${capitalize(source.verdict)}`)}</Badge>
            <span className="text-xs text-muted-foreground">{source.outlet || "source"}</span>
          </div>
          <a
            href={safeHref(source.url)}
            target="_blank"
            rel="noreferrer"
            className="mt-1 block text-sm font-medium hover:underline"
          >
            {source.title}
          </a>
        </li>
      ))}
    </ul>
  );
}

function capitalize(value) {
  const text = String(value || "unclear");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function safeHref(url) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") return parsed.toString();
  } catch {
    return "#";
  }
  return "#";
}
