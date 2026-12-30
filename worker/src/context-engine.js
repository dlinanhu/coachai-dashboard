/**
 * CoachAI Context Engine — Phase 2 foundation.
 * Pure selection, classification and validation helpers.
 * This module deliberately fails closed: unknown content is never transmitted.
 */

export const CONTEXT_ENGINE_VERSION = "2.0.0";

const SENSITIVITY = new Set([
  "public_sport_context", "personal", "biometric", "health_sensitive", "identifier", "unknown"
]);
const POLICY = new Set(["allow", "minimize", "requires_explicit_approval", "exclude"]);
const STATUS = new Set(["current", "historical", "superseded", "provisional", "unverified", "unknown"]);
const CATEGORIES = new Set([
  "stable", "operational", "decision", "plan", "activity", "recovery", "methodology"
]);

export function resolveSportFolder(sport) {
  const map = {
    cycling: "Activities/bicicleta",
    running: "Activities/running",
    swimming: "Activities/natacion",
    strength: "Activities/fuerza",
    walking: "Activities/walking"
  };
  const key = String(sport || "").trim().toLowerCase();
  if (key === "multisport" || key === "general") return null;
  if (!Object.hasOwn(map, key)) throw new Error("UNSUPPORTED_SPORT");
  return map[key];
}

/**
 * Extract complete Markdown sections at any heading depth. Repeated headings
 * are preserved; a section ends only at the next heading of equal/higher level.
 */
export function extractMarkdownSections(markdown, predicate) {
  const lines = String(markdown || "").replace(/\r\n/g, "\n").split("\n");
  const sections = [];
  let current = null;

  for (const line of lines) {
    const match = line.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (match) {
      const level = match[1].length;
      if (current && level <= current.level) {
        sections.push(current);
        current = null;
      }
      if (!current) current = { level, heading: match[2].trim(), content: line };
      else current.content += "\n" + line;
    } else if (current) {
      current.content += "\n" + line;
    }
  }
  if (current) sections.push(current);
  return typeof predicate === "function" ? sections.filter(predicate) : sections;
}

export function findActivityCandidate(files, date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ""))) {
    return { status: "invalid_date", file: null };
  }
  const prefix = date.replace(/-/g, "") + "_";
  const candidates = (Array.isArray(files) ? files : [])
    .filter(file => file && file.type === "file" && typeof file.path === "string" &&
      typeof file.name === "string" && file.name.startsWith(prefix) && file.name.endsWith(".md"));
  if (candidates.length === 0) return { status: "not_found", file: null };
  if (candidates.length > 1) return { status: "ambiguous", file: null, candidate_count: candidates.length };
  return { status: "selected", file: candidates[0] };
}

export function classifySensitivity(value) {
  const text = String(value || "");
  if (/\b(garmin|athletedata)?[_ -]?(id|uuid|token|credential|email|phone|latitude|longitude|coordinate)\b/i.test(text)) {
    return { sensitivity: "identifier", transmission_policy: "exclude" };
  }
  if (/diagnos|lesi[oó]n|s[ií]ntoma|tratamiento|medicaci[oó]n|cl[ií]nic|dolor|fractura|estr[eé]s tibial/i.test(text)) {
    return { sensitivity: "health_sensitive", transmission_policy: "exclude" };
  }
  if (/\b(HRV|VFC|Body Battery|readiness|resting heart rate|FC en reposo|sueño|sleep)\b/i.test(text)) {
    return { sensitivity: "biometric", transmission_policy: "allow" };
  }
  return { sensitivity: "unknown", transmission_policy: "exclude" };
}

export function createFragment(input) {
  const fragment = {
    source_path: input.source_path,
    source_sha: input.source_sha,
    source_ref: input.source_ref,
    section: input.section,
    category: input.category,
    sport: input.sport ?? null,
    record_date: input.record_date ?? null,
    valid_from: input.valid_from ?? null,
    valid_to: input.valid_to ?? null,
    status: input.status,
    priority: input.priority,
    relevance_reason: input.relevance_reason,
    sensitivity: input.sensitivity,
    transmission_policy: input.transmission_policy,
    content_hash: input.content_hash,
    content: input.content
  };

  if (!fragment.source_path || !fragment.source_sha || !fragment.source_ref ||
      !fragment.section || !CATEGORIES.has(fragment.category) ||
      !STATUS.has(fragment.status) || !Number.isFinite(fragment.priority) ||
      !fragment.relevance_reason || !SENSITIVITY.has(fragment.sensitivity) ||
      !POLICY.has(fragment.transmission_policy) || !fragment.content_hash ||
      typeof fragment.content !== "string") {
    throw new Error("INVALID_CONTEXT_FRAGMENT");
  }
  if (fragment.sensitivity === "unknown" || fragment.transmission_policy === "exclude") {
    throw new Error("CONTEXT_FRAGMENT_NOT_TRANSMISSIBLE");
  }
  if (fragment.sensitivity === "health_sensitive" ||
      fragment.transmission_policy === "requires_explicit_approval") {
    throw new Error("CONTEXT_APPROVAL_REQUIRED");
  }
  return fragment;
}

export function validateContextForTransmission(fragments) {
  if (!Array.isArray(fragments)) throw new Error("INVALID_CONTEXT_ARRAY");
  for (const fragment of fragments) {
    if (!fragment || !SENSITIVITY.has(fragment.sensitivity) ||
        !POLICY.has(fragment.transmission_policy)) throw new Error("INVALID_CONTEXT_POLICY");
    if (fragment.sensitivity === "unknown" || fragment.sensitivity === "identifier" ||
        fragment.sensitivity === "health_sensitive" ||
        fragment.transmission_policy !== "allow") {
      throw new Error("CONTEXT_TRANSMISSION_BLOCKED");
    }
  }
  return true;
}

/**
 * Conservative preflight budget for providers enforcing tokens-per-minute.
 * UTF-8 bytes / 3 intentionally overestimates typical tokenization for mixed
 * Spanish/JSON content. This is a guardrail, not an exact tokenizer.
 */
export function estimateInputTokens(messages) {
  if (!Array.isArray(messages)) throw new Error("INVALID_MESSAGES");
  const serialized = JSON.stringify(messages);
  const bytes = new TextEncoder().encode(serialized).length;
  return Math.ceil(bytes / 3);
}

export function calculateTokenBudget(messages, options = {}) {
  const tpmLimit = Number(options.tpmLimit ?? 8000);
  const safetyMargin = Number(options.safetyMargin ?? 1000);
  const maxOutputTokens = Number(options.maxOutputTokens ?? 1200);

  if (![tpmLimit, safetyMargin, maxOutputTokens].every(Number.isFinite) ||
      tpmLimit <= 0 || safetyMargin < 0 || maxOutputTokens <= 0 ||
      safetyMargin >= tpmLimit || maxOutputTokens >= tpmLimit) {
    throw new Error("INVALID_TOKEN_BUDGET_CONFIG");
  }

  const estimatedInputTokens = estimateInputTokens(messages);
  const usableTpmBudget = tpmLimit - safetyMargin;
  const estimatedTotalTokens = estimatedInputTokens + maxOutputTokens;

  return {
    estimated_input_tokens: estimatedInputTokens,
    reserved_output_tokens: maxOutputTokens,
    estimated_total_tokens: estimatedTotalTokens,
    tpm_limit: tpmLimit,
    safety_margin: safetyMargin,
    usable_budget: usableTpmBudget,
    fits: estimatedTotalTokens <= usableTpmBudget
  };
}

