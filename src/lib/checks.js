import { sql } from "./db.js";
import { resolveClaim, usefulTopic } from "./video.js";
import { searchAiSignals, searchCoverage } from "./search.js";
import {
  applyModelVerdicts,
  classifyWithModel,
  compareClaimToSources,
  scoreClassified,
  scoreResults,
} from "./classify.js";
import { nextCheckAt, settledStatus } from "./schedule.js";
import { detectLocale } from "../i18n/index.js";

const rateBuckets = globalThis;

function rateLimit(key, limit = 12, windowMs = 60 * 60 * 1000) {
  rateBuckets.checkRates ??= new Map();
  const now = Date.now();
  const bucket = rateBuckets.checkRates.get(key) || [];
  const fresh = bucket.filter((stamp) => now - stamp < windowMs);
  if (fresh.length >= limit) return false;
  fresh.push(now);
  rateBuckets.checkRates.set(key, fresh);
  return true;
}

function allowCheck(rateKey) {
  if (!rateLimit("global:all", 40)) return false;
  return rateLimit(rateKey || "web");
}

export async function upsertUser({ telegramId, username, firstName, language, lockLanguage }) {
  if (!telegramId) return null;
  const locale = detectLocale(language);
  const rows = await sql(
    `insert into bot_users (telegram_id, username, first_name, language, language_locked)
     values ($1, $2, $3, $4, $5)
     on conflict (telegram_id) do update set
       username = excluded.username,
       first_name = excluded.first_name,
       language = case when bot_users.language_locked and not $5 then bot_users.language else excluded.language end,
       language_locked = bot_users.language_locked or excluded.language_locked,
       updated_at = now()
     returning *`,
    [String(telegramId), username || null, firstName || null, locale, Boolean(lockLanguage)],
  );
  return rows[0];
}

export async function getUserByTelegram(telegramId) {
  const rows = await sql(`select * from bot_users where telegram_id = $1`, [String(telegramId)]);
  return rows[0] || null;
}

export async function allowTelegramOwner(telegramId, { claim = false } = {}) {
  const id = String(telegramId || "");
  if (!id) return false;
  const configured = process.env.TELEGRAM_OWNER_ID?.trim() ?? "";
  if (configured) return configured === id;
  if (claim) {
    await sql(
      `insert into bot_settings (key, value) values ('owner_telegram_id', $1)
       on conflict (key) do nothing`,
      [id],
    );
  }
  const rows = await sql(`select value from bot_settings where key = 'owner_telegram_id'`);
  return rows[0]?.value === id;
}

async function runSearch(query, locale, kind, claimText = query) {
  const coverage = await searchCoverage(query, locale, claimText);
  const aiItems = kind === "video" ? await searchAiSignals(query) : [];
  const compared = compareClaimToSources(claimText || query, coverage.items);
  const heuristic = scoreResults(coverage.items, aiItems);
  const model = await classifyWithModel(query, compared);
  const items = applyModelVerdicts(compared, model);
  const scored = scoreClassified(items, heuristic.aiPct);
  return {
    ...scored,
    items,
    platforms: coverage.platforms,
  };
}

function summaryFor(result) {
  if (!result.resultCount) {
    return "No matching coverage found yet.";
  }
  return `${result.truePct}% True / ${result.falsePct}% False from ${result.resultCount} results.`;
}

async function saveRun(checkId, result) {
  const runs = await sql(
    `insert into check_runs (check_id, true_pct, false_pct, result_count, ai_pct, summary)
     values ($1, $2, $3, $4, $5, $6)
     returning *`,
    [
      checkId,
      result.truePct,
      result.falsePct,
      result.resultCount,
      result.aiPct,
      summaryFor(result),
    ],
  );
  const run = runs[0];
  for (const item of result.items.slice(0, 100)) {
    await sql(
      `insert into check_sources (run_id, url, title, outlet, verdict, snippet)
       values ($1, $2, $3, $4, $5, $6)`,
      [run.id, item.url, item.title, item.outlet || item.platform, item.verdict, item.snippet || ""],
    );
  }
  return run;
}

export async function createCheck({
  query,
  language,
  telegramId,
  username,
  firstName,
  source = "web",
  rateKey,
}) {
  const trimmed = String(query || "").trim();
  if (trimmed.length < 3) {
    const error = new Error("Query is too short");
    error.status = 400;
    throw error;
  }
  if (trimmed.length > 4000) {
    const error = new Error("Query is too long");
    error.status = 400;
    throw error;
  }
  if (!allowCheck(rateKey || telegramId || "web")) {
    const error = new Error("Too many checks, try later");
    error.status = 429;
    throw error;
  }

  const locale = detectLocale(language);
  const user = telegramId
    ? await upsertUser({ telegramId, username, firstName, language: locale })
    : null;
  const claim = await resolveClaim(trimmed);
  if (!usefulTopic(claim.query) || !usefulTopic(claim.headline)) {
    const error = new Error("Need the headline or topic, not just a short label");
    error.status = 400;
    throw error;
  }
  const result = await runSearch(claim.query, locale, claim.kind, claim.postText || claim.headline);
  const status = settledStatus(result.truePct, result.falsePct);
  const created = await sql(
    `insert into checks (
       user_id, telegram_id, source, query, kind, language, status,
       true_pct, false_pct, result_count, ai_pct, summary, next_check_at, settled_at,
       headline, post_text, video_analysis, source_url
     ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)
     returning *`,
    [
      user?.id || null,
      telegramId ? String(telegramId) : null,
      source,
      claim.query,
      claim.kind,
      locale,
      status,
      result.truePct,
      result.falsePct,
      result.resultCount,
      result.aiPct,
      summaryFor(result),
      nextCheckAt(new Date()),
      status === "watching" ? null : new Date().toISOString(),
      claim.headline,
      claim.postText || "",
      claim.videoAnalysis || "",
      claim.url || null,
    ],
  );
  const check = created[0];
  await saveRun(check.id, result);
  return getCheck(check.id);
}

export async function recheckOne(check) {
  const result = await runSearch(check.query, check.language, check.kind, check.post_text || check.headline || check.query);
  const status = settledStatus(result.truePct, result.falsePct);
  await saveRun(check.id, result);
  const rows = await sql(
    `update checks set
       true_pct = $2,
       false_pct = $3,
       result_count = $4,
       ai_pct = $5,
       summary = $6,
       status = $7,
       updated_at = now(),
       recheck_count = recheck_count + 1,
       next_check_at = $8,
       settled_at = $9
     where id = $1
     returning *`,
    [
      check.id,
      result.truePct,
      result.falsePct,
      result.resultCount,
      result.aiPct,
      summaryFor(result),
      status,
      nextCheckAt(check.created_at),
      status === "watching" ? null : new Date().toISOString(),
    ],
  );
  return rows[0];
}

export async function runDueRechecks() {
  const due = await sql(
    `select * from checks
     where status = 'watching' and next_check_at <= now()
     order by next_check_at asc
     limit 5`,
  );
  const updated = [];
  for (const check of due) {
    try {
      updated.push(await recheckOne(check));
    } catch (error) {
      console.error("recheck failed", check.id, error.message);
    }
  }
  return updated;
}

export async function listChecks(limit = 30) {
  return sql(
    `select id, source, query, headline, kind, language, status, true_pct, false_pct,
            result_count, ai_pct, summary, created_at, updated_at, next_check_at, settled_at, recheck_count
     from checks
     order by created_at desc
     limit $1`,
    [limit],
  );
}

export async function getCheck(id) {
  const rows = await sql(`select * from checks where id = $1`, [id]);
  const check = rows[0];
  if (!check) return null;
  const runs = await sql(
    `select * from check_runs where check_id = $1 order by ran_at desc`,
    [id],
  );
  const latest = runs[0];
  const sources = latest
    ? await sql(
        `select url, title, outlet, verdict, snippet from check_sources where run_id = $1 order by id asc`,
        [latest.id],
      )
    : [];
  return { ...check, runs, sources };
}
