import { t } from "@/i18n";

export function PercentBars({ locale, truePct, falsePct, aiPct }) {
  return (
    <div className="space-y-3">
      <Bar label={t(locale, "trueLabel")} value={truePct} tone="bg-emerald-600" />
      <Bar label={t(locale, "falseLabel")} value={falsePct} tone="bg-rose-600" />
      <Bar label={t(locale, "aiLabel")} value={aiPct} tone="bg-amber-500" />
    </div>
  );
}

function Bar({ label, value, tone }) {
  const width = Math.max(0, Math.min(100, Number(value) || 0));
  return (
    <div>
      <div className="mb-1 flex items-center justify-between text-sm">
        <span>{label}</span>
        <span className="font-medium tabular-nums">{width}%</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-muted">
        <div className={`h-full ${tone}`} style={{ width: `${width}%` }} />
      </div>
    </div>
  );
}
