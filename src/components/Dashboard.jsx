"use client";

import { useEffect, useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CheckForm } from "@/components/CheckForm";
import { HistoryList } from "@/components/HistoryList";
import { LanguagePicker } from "@/components/LanguagePicker";
import { ResultCard } from "@/components/ResultCard";
import { detectLocale, t } from "@/i18n";

export function Dashboard() {
  const [preference, setPreference] = useState(() =>
    typeof window === "undefined"
      ? "auto"
      : window.localStorage.getItem("rostyshka-lang") || "auto",
  );
  const [browserLocale] = useState(() =>
    typeof navigator === "undefined" ? "en" : navigator.language || "en",
  );
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [current, setCurrent] = useState(null);
  const [history, setHistory] = useState([]);
  const [health, setHealth] = useState(null);

  const locale = useMemo(
    () => (preference === "auto" ? detectLocale(browserLocale) : preference),
    [preference, browserLocale],
  );

  useEffect(() => {
    refreshHistory();
    fetch("/api/health")
      .then((response) => response.json())
      .then(setHealth)
      .catch(() => setHealth({ telegram: { configured: false } }));
  }, []);

  async function refreshHistory() {
    const response = await fetch("/api/checks");
    const data = await response.json();
    setHistory(data.checks || []);
  }

  async function openCheck(id) {
    const response = await fetch(`/api/checks/${id}`);
    const data = await response.json();
    setCurrent(data);
  }

  async function submit() {
    if (!query.trim()) {
      setError(t(locale, "emptyQuery"));
      return;
    }
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query, language: locale }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || t(locale, "errorGeneric"));
      setCurrent(data);
      await refreshHistory();
    } catch (err) {
      setError(err.message || t(locale, "errorGeneric"));
    } finally {
      setLoading(false);
    }
  }

  function changeLanguage(next) {
    setPreference(next);
    window.localStorage.setItem("rostyshka-lang", next);
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-8 md:px-6">
      <header className="space-y-3">
        <p className="text-xs uppercase tracking-[0.22em] text-muted-foreground">t.me/tf_test999_bot</p>
        <h1 className="font-heading text-3xl tracking-tight md:text-4xl">{t(locale, "appName")}</h1>
        <p className="max-w-2xl text-muted-foreground">{t(locale, "tagline")}</p>
        <LanguagePicker locale={locale} preference={preference} onChange={changeLanguage} />
      </header>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)]">
        <Card>
          <CardHeader>
            <CardTitle>{t(locale, "check")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <CheckForm
              locale={locale}
              query={query}
              loading={loading}
              onQuery={setQuery}
              onSubmit={submit}
            />
            {error ? <p className="text-sm text-destructive">{error}</p> : null}
            <p className="text-xs text-muted-foreground">{t(locale, "sampleNote")}</p>
            <p className="text-xs text-muted-foreground">{t(locale, "openaiNote")}</p>
            <p className="text-xs text-muted-foreground">{t(locale, "weekPlan")}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t(locale, "history")}</CardTitle>
          </CardHeader>
          <CardContent>
            <HistoryList locale={locale} items={history} onOpen={openCheck} />
          </CardContent>
        </Card>
      </div>

      {current ? <ResultCard locale={locale} check={current} /> : null}

      <Card>
        <CardHeader>
          <CardTitle>{t(locale, "apiTitle")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm text-muted-foreground">
          <p>{t(locale, "apiHint")}</p>
          <p>
            {health?.telegram?.configured
              ? t(locale, "botOnline")
              : t(locale, "botOffline")}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
