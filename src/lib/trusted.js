export const TRUSTED_OUTLETS = [
  "reuters",
  "associated press",
  "ap news",
  "apnews",
  "afp",
  "agence france-presse",
  "bbc",
  "dw",
  "deutsche welle",
  "npr",
  "the guardian",
  "financial times",
  "bloomberg",
  "cnn",
  "nbc",
  "cbs",
  "abc news",
  "sky news",
  "politico",
  "the new york times",
  "washington post",
  "wall street journal",
  "economist",
  "france 24",
  "euronews",
  "al jazeera",
  "ukrinform",
  "suspilne",
  "hromadske",
  "liga.net",
  "pravda.com.ua",
  "ukrainska pravda",
  "kyiv independent",
  "pap",
  "polskie radio",
  "tvn24",
  "onet",
  "gazeta wyborcza",
  "rzeczpospolita",
  "interfax-ukraine",
  "unian",
  "radio free europe",
  "rfe/rl",
  "current time",
  "meduza",
  "snopes",
  "politifact",
  "factcheck.org",
  "full fact",
  "lead stories",
  "stopfake",
  "voxukraine",
  "voxcheck",
  "demagog",
  "afp fact check",
  "reuters fact check",
];

export const FACTCHECK_OUTLETS = [
  "snopes",
  "politifact",
  "factcheck",
  "full fact",
  "lead stories",
  "stopfake",
  "voxukraine",
  "voxcheck",
  "demagog",
  "fact check",
  "fact-check",
];

export function outletFromTitle(title) {
  const parts = String(title || "").split(" - ");
  return parts.length > 1 ? parts.at(-1).trim() : "";
}

export function isTrustedOutlet(name) {
  const value = String(name || "").toLowerCase();
  return TRUSTED_OUTLETS.some((outlet) => value.includes(outlet));
}

export function isFactcheckOutlet(name) {
  const value = String(name || "").toLowerCase();
  return FACTCHECK_OUTLETS.some((outlet) => value.includes(outlet));
}
