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
  const active = [];

  for (const line of lines) {
    const match = line.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (match) {
      const level = match[1].length;

      // A heading closes the previous section at the same or a higher level.
      while (active.length && active[active.length - 1].level >= level) {
        active.pop();
      }

      // Parent sections retain the complete content of their child sections.
      for (const section of active) section.content += "\n" + line;

      const section = {
        level,
        heading: match[2].trim(),
        content: line
      };
      sections.push(section);
      active.push(section);
    } else {
      for (const section of active) section.content += "\n" + line;
    }
  }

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
  return fragment;
}


export const PRIVACY_POLICY_VERSION = "1.0.0";
const SENSITIVITY_RANK = { public_sport_context: 0, personal: 1, biometric: 2, health_sensitive: 3, identifier: 4, unknown: 5 };

function detectContentSensitivity(value) {
  const text = String(value ?? "");
  if (/(?:\b(?:garmin|athletedata)[ _-]?(?:activity[ _-]?)?(?:id|uuid)\b|\buuid\b|\b(?:api[_ -]?key|access[_ -]?token|refresh[_ -]?token|password|credential)\b|\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b|\b(?:latitude|longitude|coordinates?|coordenadas?)\b)/i.test(text)) return "identifier";
  if (/diagn[oó]stic|lesi[oó]n|s[ií]ntoma|tratamiento|medicaci[oó]n|cl[ií]nic|dolor|fractura|estr[eé]s tibial|restricci[oó]n cl[ií]nica|fisioterapeut|traumat[oó]log/i.test(text)) return "health_sensitive";
  if (/\b(?:HRV|VFC|Body Battery|readiness|resting heart rate|FC en reposo|sueño|sleep score|sleep duration)\b/i.test(text)) return "biometric";
  if (/\b(?:preferencia|disponibilidad|h[aá]bito|alimentaci[oó]n|nutrici[oó]n|peso corporal|composici[oó]n corporal)\b/i.test(text)) return "personal";
  if (/\b(?:potencia|cadencia|ritmo|frecuencia cardiaca|heart rate|distancia|duraci[oó]n|ciclismo|running|nataci[oó]n|deporte|entrenamiento|FTP|VO2 ?max)\b/i.test(text)) return "public_sport_context";
  return "unknown";
}

export function classifySensitivity(value) {
  const sensitivity = detectContentSensitivity(value);
  const transmission_policy = ({ public_sport_context: "allow", personal: "minimize", biometric: "allow", health_sensitive: "exclude", identifier: "exclude", unknown: "exclude" })[sensitivity];
  return { sensitivity, transmission_policy };
}

function strongestSensitivity(a, b) {
  return (SENSITIVITY_RANK[b] ?? 5) > (SENSITIVITY_RANK[a] ?? 5) ? b : a;
}

// Authorizations are supplied by trusted server configuration, never by request payload.
export function applyPrivacyPolicy(fragments, options = {}) {
  if (!Array.isArray(fragments)) throw new Error("INVALID_CONTEXT_ARRAY");
  const purpose = options.purpose || "sports_analysis";
  const decisions = [];
  const allowed = [];
  for (const fragment of fragments) {
    const required = ["source_path","source_sha","source_ref","section","category","status","priority","relevance_reason","sensitivity","transmission_policy","content_hash","content"];
    if (!fragment || required.some(k => fragment[k] === undefined || fragment[k] === null) || typeof fragment.content !== "string" || !SENSITIVITY.has(fragment.sensitivity) || !POLICY.has(fragment.transmission_policy)) throw new Error("PRIVACY_FRAGMENT_INVALID");
    const sensitivity = strongestSensitivity(fragment.sensitivity, detectContentSensitivity(fragment.content));
    let action = "excluded", reason = "POLICY_EXCLUDE";
    if (sensitivity === "identifier") reason = "IDENTIFIER_ALWAYS_EXCLUDED";
    else if (sensitivity === "unknown") reason = "UNKNOWN_FAIL_CLOSED";
    else if (fragment.transmission_policy === "exclude") reason = "POLICY_EXCLUDE";
    else if (sensitivity === "health_sensitive") {
      const a = options.authorization?.health_rule;
      const approved = a?.approved === true && a?.valid === true && a?.purpose === purpose && a?.source_path === fragment.source_path && a?.content_hash === fragment.content_hash;
      const safe = typeof fragment.minimized_content === "string" && fragment.minimized_content.trim() && !["identifier","health_sensitive","unknown"].includes(detectContentSensitivity(fragment.minimized_content));
      if (fragment.minimal_operational_rule === true && approved && safe) {
        allowed.push({ ...fragment, content: fragment.minimized_content, sensitivity: "health_sensitive", transmission_policy: "requires_explicit_approval", privacy_action: "minimized" });
        action = "minimized"; reason = "APPROVED_MINIMAL_HEALTH_RULE";
      } else reason = "HEALTH_APPROVAL_MISSING_OR_INVALID";
    } else if (sensitivity === "biometric") {
      const a = options.authorization?.biometric;
      if (a?.granted === true && a?.permanent === true && a?.scope === "sports_analysis" && a?.revoked !== true && purpose === "sports_analysis" && fragment.transmission_policy === "allow") {
        allowed.push({ ...fragment, sensitivity, privacy_action: "allowed" }); action = "allowed"; reason = "PERMANENT_BIOMETRIC_AUTHORIZATION";
      } else reason = "BIOMETRIC_AUTHORIZATION_MISSING";
    } else if (sensitivity === "personal") {
      const safe = typeof fragment.minimized_content === "string" && fragment.minimized_content.trim() && detectContentSensitivity(fragment.minimized_content) === "public_sport_context";
      if (fragment.transmission_policy === "minimize" && fragment.minimization_verified === true && safe) {
        allowed.push({ ...fragment, content: fragment.minimized_content, privacy_action: "minimized" }); action = "minimized"; reason = "VERIFIED_MINIMIZATION";
      } else reason = "MINIMIZATION_NOT_VERIFIED";
    } else if (sensitivity === "public_sport_context" && fragment.transmission_policy === "allow") {
      allowed.push({ ...fragment, sensitivity, privacy_action: "allowed" }); action = "allowed"; reason = "PERTINENT_PUBLIC_SPORT_CONTEXT";
    }
    decisions.push({ source_hash: fragment.content_hash, action, reason, policy_version: PRIVACY_POLICY_VERSION });
  }
  return { policy_version: PRIVACY_POLICY_VERSION, allowed, decisions, excluded_count: decisions.filter(x => x.action === "excluded").length, minimized_count: decisions.filter(x => x.action === "minimized").length };
}

export function validateContextForTransmission(fragments, options = {}) {
  const result = applyPrivacyPolicy(fragments, options);
  if (result.allowed.length !== fragments.length) throw new Error("CONTEXT_TRANSMISSION_BLOCKED");
  return true;
}
/**
 * Preflight upper bound for serialized request size.
 * UTF-8 byte length is used as a hard upper bound on byte-oriented tokenizers;
 * add message framing overhead. It is intentionally stricter than a tokenizer
 * estimate and must not be described as an exact token count.
 */
export function estimateInputTokens(messages) {
  if (!Array.isArray(messages)) throw new Error("INVALID_MESSAGES");
  const serialized = JSON.stringify(messages);
  const bytes = new TextEncoder().encode(serialized).length;
  const messageOverhead = messages.length * 8;
  return bytes + messageOverhead;
}

/**
 * Reduce only secondary AthleteProfile context. The analytical cohort,
 * filters, statistics and methodological prompts are never modified.
 */
export function reduceSecondaryContext(context, maxBytes) {
  const clone = JSON.parse(JSON.stringify(context || {}));
  const measure = value => new TextEncoder().encode(JSON.stringify(value)).length;
  const removed = [];
  const drop = (path, getter, setter) => {
    if (getter()) { setter(); removed.push(path); }
  };

  const fits = () => measure(clone) <= maxBytes;
  if (fits()) return { context: clone, removed, fits: true };

  // New fragment-array representation: preserve metadata while reducing by category/priority.
  if (Array.isArray(clone.stable_and_operational)) {
    drop("recent_recovery_records", () => clone.recent_recovery_records,
      () => { delete clone.recent_recovery_records; });
    if (!fits()) drop("recent_activity_records[1+]", () => Array.isArray(clone.recent_activity_records) && clone.recent_activity_records.length > 1,
      () => { clone.recent_activity_records = clone.recent_activity_records.slice(0, 1); });
    if (!fits()) {
      const before = clone.stable_and_operational.length;
      clone.stable_and_operational.sort((a, b) => (a.priority ?? 0) - (b.priority ?? 0));
      while (!fits() && clone.stable_and_operational.length > 1) {
        clone.stable_and_operational.shift();
        removed.push("stable_and_operational.lowest_priority_fragment");
      }
      if (clone.stable_and_operational.length === before) clone.stable_and_operational = clone.stable_and_operational.slice();
    }
    if (!fits()) drop("recent_activity_records", () => clone.recent_activity_records,
      () => { delete clone.recent_activity_records; });
    return { context: clone, removed, fits: fits() };
  }

  // Legacy object representation retained for existing callers and tests.
  drop("recent_recovery_records", () => clone.recent_recovery_records,
    () => { delete clone.recent_recovery_records; });
  if (!fits()) drop("recent_activity_records[1+]", () => Array.isArray(clone.recent_activity_records) && clone.recent_activity_records.length > 1,
    () => { clone.recent_activity_records = clone.recent_activity_records.slice(0, 1); });
  if (!fits()) drop("stable_and_operational.coaching_principles", () => clone.stable_and_operational?.coaching_principles,
    () => { delete clone.stable_and_operational.coaching_principles; });
  if (!fits()) drop("stable_and_operational.season_plan", () => clone.stable_and_operational?.season_plan,
    () => { delete clone.stable_and_operational.season_plan; });
  if (!fits()) drop("stable_and_operational.athlete_profile", () => clone.stable_and_operational?.athlete_profile,
    () => { delete clone.stable_and_operational.athlete_profile; });
  if (!fits()) drop("stable_and_operational.current_state", () => clone.stable_and_operational?.current_state,
    () => { delete clone.stable_and_operational.current_state; });
  if (!fits()) drop("recent_activity_records", () => clone.recent_activity_records,
    () => { delete clone.recent_activity_records; });

  return { context: clone, removed, fits: fits() };
}

export function calculateTokenBudget(messages, options = {}) {
  const tpmLimit = Number(options.tpmLimit ?? 8000);
  const safetyMargin = Number(options.safetyMargin ?? 1000);
  const maxOutputTokens = Number(options.maxOutputTokens ?? 1200);
  const requestLimit = Number(options.requestLimit ?? 6000);

  if (![tpmLimit, safetyMargin, maxOutputTokens, requestLimit].every(Number.isFinite) ||
      tpmLimit <= 0 || safetyMargin < 0 || maxOutputTokens <= 0 ||
      safetyMargin >= tpmLimit || maxOutputTokens >= tpmLimit || requestLimit <= 0) {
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
    usable_budget: Math.min(usableTpmBudget, requestLimit),
    fits: estimatedTotalTokens <= Math.min(usableTpmBudget, requestLimit)
  };
}


/**
 * Selects context fragments relevant to one requested analysis.
 * This is a pure selection step: it does not authorize transmission or apply
 * privacy policy. Transmission validation remains a separate responsibility.
 *
 * options:
 * - analysis_type: "latest_session" | "trends" | "general"
 * - sport: canonical sport key or null
 * - cohort_dates: ISO dates represented by the primary analytical cohort
 * - max_fragments: optional positive integer cap
 */
export function selectRelevantContext(fragments, options = {}) {
  if (!Array.isArray(fragments)) throw new Error("INVALID_CONTEXT_ARRAY");

  const analysisType = options.analysis_type || "general";
  if (!["latest_session", "trends", "general"].includes(analysisType)) {
    throw new Error("UNSUPPORTED_ANALYSIS_TYPE");
  }

  const sport = options.sport ? String(options.sport).trim().toLowerCase() : null;
  const rawDates = options.cohort_dates ?? [];
  if (!Array.isArray(rawDates)) throw new Error("INVALID_COHORT_DATES");
  const dates = [...new Set(rawDates.map(String))];
  if (dates.some(date => !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      Number.isNaN(Date.parse(date + "T00:00:00Z")))) {
    throw new Error("INVALID_COHORT_DATES");
  }
  dates.sort();
  const dateSet = new Set(dates);
  const latestDate = dates.at(-1) || null;
  const maxFragments = options.max_fragments == null ? Infinity : Number(options.max_fragments);
  if (!(maxFragments === Infinity || (Number.isInteger(maxFragments) && maxFragments > 0))) {
    throw new Error("INVALID_CONTEXT_SELECTION_LIMIT");
  }

  const priorities = {
    latest_session: { activity: 100, operational: 85, decision: 80, stable: 65, methodology: 60, plan: 45, recovery: 20 },
    trends: { activity: 100, operational: 80, decision: 75, stable: 65, methodology: 60, plan: 50, recovery: 20 },
    general: { operational: 85, decision: 80, stable: 75, methodology: 65, plan: 55, activity: 45, recovery: 20 }
  }[analysisType];

  const eligible = fragments.flatMap((fragment, index) => {
    if (!fragment || !CATEGORIES.has(fragment.category)) return [];
    if (["superseded", "unknown"].includes(fragment.status)) return [];
    if (fragment.sport && (!sport || String(fragment.sport).trim().toLowerCase() !== sport)) return [];
    if (fragment.category === "activity") {
      if (!fragment.record_date || !dateSet.has(fragment.record_date)) return [];
      if (analysisType === "latest_session" && fragment.record_date !== latestDate) return [];
    }
    if (fragment.valid_from && latestDate && fragment.valid_from > latestDate) return [];
    if (fragment.valid_to && latestDate && fragment.valid_to < latestDate) return [];

    let score = priorities[fragment.category] ?? 0;
    if (fragment.category === "activity" && fragment.record_date && analysisType === "trends") {
      score += dates.indexOf(fragment.record_date);
    }
    if (fragment.status === "current") score += 8;
    if (fragment.status === "provisional") score -= 8;
    if (fragment.status === "unverified") score -= 20;

    const reason = fragment.category === "activity"
      ? (analysisType === "latest_session"
        ? "Actividad en la fecha más reciente de la cohorte"
        : "Actividad dentro del periodo de la cohorte")
      : ({
          operational: "Estado operativo vigente",
          decision: "Decisión deportiva relevante",
          stable: "Contexto estable del atleta",
          methodology: "Criterio metodológico del análisis",
          plan: "Plan deportivo aplicable al periodo",
          recovery: "Registro de recuperación contextual"
        }[fragment.category] || "Categoría pertinente para el análisis");

    return [{ fragment, index, score, reason }];
  });

  // A latest-session request must never silently choose between multiple
  // activities on the same date. The caller can resolve the ambiguity upstream.
  const latestActivities = eligible.filter(item =>
    item.fragment.category === "activity" && item.fragment.record_date === latestDate
  );
  if (analysisType === "latest_session" && latestActivities.length > 1) {
    return {
      analysis_type: analysisType,
      status: "ambiguous_latest_activity",
      ambiguous_activity_count: latestActivities.length,
      selected: eligible.filter(item => item.fragment.category !== "activity")
        .sort((a, b) => b.score - a.score || a.index - b.index)
        .slice(0, maxFragments)
        .map(item => ({ ...item.fragment, selection_score: item.score, selection_reason: item.reason })),
      selected_count: eligible.filter(item => item.fragment.category !== "activity").length,
      excluded_count: fragments.length - eligible.filter(item => item.fragment.category !== "activity").length
    };
  }

  eligible.sort((a, b) => b.score - a.score || a.index - b.index);
  const selectedItems = eligible.slice(0, maxFragments);
  const selected = selectedItems.map(item => ({
    ...item.fragment,
    selection_score: item.score,
    selection_reason: item.reason
  }));

  return {
    analysis_type: analysisType,
    status: "selected",
    selected,
    selected_count: selected.length,
    excluded_count: fragments.length - selected.length
  };
}
