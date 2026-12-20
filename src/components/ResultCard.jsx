import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PercentBars } from "@/components/PercentBars";
import { RecheckStatus } from "@/components/RecheckStatus";
import { SourceList } from "@/components/SourceList";
import { t } from "@/i18n";

export function ResultCard({ locale, check }) {
  if (!check) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg leading-snug">{check.headline || check.query}</CardTitle>
        <p className="text-sm text-muted-foreground">
          {t(locale, "searchLabel")}: {check.query}
        </p>
        {check.post_text ? (
          <p className="text-sm text-muted-foreground">
            {t(locale, "postLabel")}: {check.post_text}
          </p>
        ) : null}
        {check.video_analysis ? (
          <p className="text-sm text-muted-foreground">
            {t(locale, "videoLabel")}: {check.video_analysis}
          </p>
        ) : null}
        <p className="text-sm text-muted-foreground">
          {check.kind === "video" ? t(locale, "kindVideo") : t(locale, "kindNews")} · {check.summary}
        </p>
      </CardHeader>
      <CardContent className="space-y-5">
        <PercentBars
          locale={locale}
          truePct={check.true_pct}
          falsePct={check.false_pct}
          aiPct={check.ai_pct}
        />
        <RecheckStatus locale={locale} check={check} />
        <div>
          <h3 className="mb-2 text-sm font-medium">{t(locale, "sources")}</h3>
          <SourceList locale={locale} sources={check.sources} />
        </div>
      </CardContent>
    </Card>
  );
}
