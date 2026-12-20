import en from "./messages/en.js";
import uk from "./messages/uk.js";
import pl from "./messages/pl.js";
import ru from "./messages/ru.js";

export const LOCALES = ["en", "uk", "pl", "ru"];

const catalogs = { en, uk, pl, ru };

export function normalizeLocale(value) {
  const raw = String(value || "")
    .trim()
    .toLowerCase()
    .replace("_", "-");
  if (!raw || raw === "auto") return null;
  const short = raw.slice(0, 2);
  if (short === "ua") return "uk";
  if (LOCALES.includes(short)) return short;
  return null;
}

export function detectLocale(...candidates) {
  for (const candidate of candidates) {
    const locale = normalizeLocale(candidate);
    if (locale) return locale;
  }
  return "en";
}

export function t(locale, key) {
  const catalog = catalogs[normalizeLocale(locale) || "en"] || en;
  return catalog[key] ?? en[key] ?? key;
}

export function messages(locale) {
  return catalogs[normalizeLocale(locale) || "en"] || en;
}
