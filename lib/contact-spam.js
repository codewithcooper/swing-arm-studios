"use strict";

// Best-effort, per-warm-instance throttling. Not shared across Vercel instances.
const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 8;
const MAX_CLIENTS = 1024;
const attempts = new Map();

// Count explicit URLs and ordinary bare domains, but not email addresses.
const LINK = /\b(?:https?:\/\/|www\.)[^\s<>"'()]+|\b[a-z0-9][a-z0-9-]*(?:\.[a-z0-9-]+)*\.(?:com|net|org|io|co|app|dev|site|biz|info|edu)(?:\/[^\s<>"'()]*)?/gi;
const SALES_PITCHES = [
  /\b(?:i|we|our (?:team|agency|company)|my (?:team|agency|company))\s+(?:can\s+)?(?:offer|provide|sell|deliver|supply)\s+(?:(?:you|your|high[- ]quality|affordable|professional|custom|premium|white[- ]label)\s+){0,6}(?:seo|search engine optimization|digital marketing|online marketing|marketing services?|backlinks?|link[- ]building|guest[- ]posts?|guest posting)\b/i,
  /\b(?:our|my)\s+(?:(?:affordable|professional|premium|custom)\s+)?(?:seo|search engine optimization|digital marketing|online marketing|backlink|link[- ]building|guest[- ]post)\s+(?:services?|packages?|offers?|placements?)\b/i,
  /\b(?:i|we|our (?:team|agency|company))\s+(?:can|will|would love to|want to)\s+(?:help you\s+)?(?:boost|improve|increase)\s+(?:your\s+)?(?:seo|search rankings?|google rankings?|website traffic|organic traffic)\b/i,
  /\b(?:seo|backlinks?|guest[- ]posts?|link[- ]building|digital marketing)\s+(?:placements?\s+)?(?:for sale|available for purchase|at discounted rates)\b/i
];

function filled(value) {
  return typeof value === "string" ? value.trim().length > 0 : value !== undefined && value !== null && value !== false && value !== 0;
}

function tooFast(startedAt, now) {
  const start = Number(startedAt);
  // Missing, invalid, zero, negative and future times cannot prove automation.
  return Number.isFinite(start) && start > 0 && start <= now && now - start < 3000;
}

function rateExceeded(headers, now) {
  const forwarded = headers["x-vercel-forwarded-for"] || headers["x-forwarded-for"] || headers["x-real-ip"];
  const raw = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  const ip = typeof raw === "string" ? raw.split(",")[0].trim() : "";
  if (!ip || ip.length > 128) return false; // Never group unrelated anonymous visitors.
  const entry = attempts.get(ip);
  if (!entry || now - entry.since >= WINDOW_MS || now < entry.since) {
    if (attempts.size >= MAX_CLIENTS) {
      for (const [key, record] of attempts) {
        if (now < record.since || now - record.since >= WINDOW_MS) attempts.delete(key);
      }
      if (attempts.size >= MAX_CLIENTS) attempts.delete(attempts.keys().next().value);
    }
    attempts.set(ip, { since: now, count: 1 });
    return false;
  }
  entry.count += 1;
  return entry.count > MAX_ATTEMPTS;
}

const EMAIL_ADDR = /[^\s@]+@[^\s@]+\.[^\s@]+/g;

function contentText(body) {
  return ["name", "phone", "description", "church", "message"]
    .map(field => typeof body[field] === "string" ? body[field] : "")
    .join("\n");
}

function linkCount(body) {
  const text = contentText(body).replace(EMAIL_ADDR, " ");
  return (text.match(LINK) || []).length;
}

function adContent(body) {
  return SALES_PITCHES.some(pattern => pattern.test(contentText(body)));
}

function shouldSilentlyDrop(body, headers, now = Date.now()) {
  // Count attempts even if an earlier heuristic would have caught the payload.
  const throttled = rateExceeded(headers || {}, now);
  return throttled || filled(body.officeExtensionNote) || filled(body.website) ||
    tooFast(body.startedAt, now) || adContent(body);
}

module.exports = { shouldSilentlyDrop, linkCount };
