"use client";

import { Button } from "@/components/ui/button";
import { LOCALES, t } from "@/i18n";

const LABELS = {
  auto: null,
  en: "English",
  uk: "Українська",
  pl: "Polski",
  ru: "Русский",
};

export function LanguagePicker({ locale, preference, onChange }) {
  const options = ["auto", ...LOCALES];
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-xs uppercase tracking-[0.18em] text-muted-foreground">
        {t(locale, "language")}
      </span>
      {options.map((option) => (
        <Button
          key={option}
          type="button"
          size="sm"
          variant={preference === option ? "default" : "outline"}
          onClick={() => onChange(option)}
        >
          {option === "auto" ? t(locale, "autoLanguage") : LABELS[option]}
        </Button>
      ))}
    </div>
  );
}
