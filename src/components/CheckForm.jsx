"use client";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { t } from "@/i18n";

export function CheckForm({ locale, query, loading, onQuery, onSubmit }) {
  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <Label htmlFor="claim">{t(locale, "queryLabel")}</Label>
      <Textarea
        id="claim"
        value={query}
        onChange={(event) => onQuery(event.target.value)}
        placeholder={t(locale, "queryPlaceholder")}
        rows={4}
      />
      <Button type="submit" disabled={loading}>
        {loading ? t(locale, "checking") : t(locale, "check")}
      </Button>
    </form>
  );
}
