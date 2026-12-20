const DAY_MS = 24 * 60 * 60 * 1000;

export function recheckIntervalMs(createdAt, now = new Date()) {
  const ageDays = Math.max(0, (now.getTime() - new Date(createdAt).getTime()) / DAY_MS);
  const weekIndex = Math.floor(ageDays / 7);
  const days = 2 ** weekIndex;
  return days * DAY_MS;
}

export function nextCheckAt(createdAt, from = new Date()) {
  return new Date(from.getTime() + recheckIntervalMs(createdAt, from));
}

export function isSettled(truePct, falsePct) {
  return Math.max(Number(truePct) || 0, Number(falsePct) || 0) >= 90;
}

export function settledStatus(truePct, falsePct) {
  if (!isSettled(truePct, falsePct)) return "watching";
  return Number(truePct) >= Number(falsePct) ? "settled_true" : "settled_false";
}
