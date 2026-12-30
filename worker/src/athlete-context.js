import { classifySensitivity, selectRelevantContext, applyPrivacyPolicy } from "./context-engine.js";

const SOURCE_REF = "main";
const CATEGORY_BY_SOURCE = {
  "athlete_profile.md": "stable",
  "director/02_CURRENT_STATE.md": "operational",
  "director/04_SEASON_PLAN_2027.md": "plan",
  "director/01_PLAYBOOK.md": "methodology"
};

function leafSections(markdown) {
  const lines = String(markdown || "").replace(/\r\n/g, "\n").split("\n");
  const headings = [];
  for (let i = 0; i < lines.length; i++) {
    const match = lines[i].match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (match) headings.push({ index: i, level: match[1].length, heading: match[2].trim() });
  }
  return headings.filter((item, index) =>
    !headings.slice(index + 1).some(next => next.level > item.level &&
      !headings.slice(index + 1, headings.indexOf(next)).some(mid => mid.level <= item.level))
  ).map(item => {
    const next = headings.find(next => next.index > item.index && next.level <= item.level);
    return { heading: item.heading, content: lines.slice(item.index, next?.index ?? lines.length).join("\n").trim() };
  }).filter(section => section.content.length > 0);
}

function categoryFor(path) {
  if (path.startsWith("Activities/")) return "activity";
  if (path.startsWith("recovery/")) return "recovery";
  return CATEGORY_BY_SOURCE[path] || "operational";
}

function dateFromPath(path) {
  const match = path.match(/(?:^|\/)(20\d{2})(\d{2})(\d{2})[_-]/) ||
    path.match(/(?:^|\/)(20\d{2})-(\d{2})-(\d{2})/);
  return match ? `${match[1]}-${match[2]}-${match[3]}` : null;
}

function priorityFor(category) {
  return ({ activity: 100, operational: 85, decision: 80, stable: 65, methodology: 60, plan: 45, recovery: 20 })[category] ?? 30;
}

async function digest(value) {
  const bytes = new TextEncoder().encode(value);
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(hash)].map(x => x.toString(16).padStart(2, "0")).join("");
}

/**
 * Convert actual AthleteProfile Markdown files into section-level fragments.
 * No content is transmitted here; policy is applied by the caller.
 */
export async function buildAthleteFragments(records, options = {}) {
  if (!Array.isArray(records)) throw new Error("INVALID_ATHLETE_RECORDS");
  const fragments = [];
  for (const record of records) {
    if (!record || typeof record.path !== "string" || typeof record.sha !== "string" ||
        typeof record.content !== "string") throw new Error("INVALID_ATHLETE_RECORD");
    const category = categoryFor(record.path);
    const sections = leafSections(record.content);
    for (const section of sections) {
      const classification = classifySensitivity(section.content);
      const recordDate = dateFromPath(record.path);
      const fragment = {
        source_path: record.path,
        source_sha: record.sha,
        source_ref: options.source_ref || SOURCE_REF,
        section: section.heading,
        category,
        sport: options.sport || null,
        record_date: recordDate,
        status: category === "plan" ? "provisional" : category === "activity" || category === "recovery" ? "historical" : "current",
        priority: priorityFor(category),
        relevance_reason: "Sección extraída de AthleteProfile; pendiente de selección contextual.",
        sensitivity: classification.sensitivity,
        transmission_policy: classification.transmission_policy,
        content_hash: await digest(section.content),
        content: section.content
      };
      fragments.push(fragment);
    }
  }
  return fragments;
}

export function selectAndProtectAthleteContext(fragments, options = {}) {
  const selection = selectRelevantContext(fragments, options);
  if (selection.status !== "selected") {
    return { status: selection.status, context: [], selected_count: 0, excluded_count: fragments.length };
  }
  const privacy = applyPrivacyPolicy(selection.selected, {
    purpose: "sports_analysis",
    authorization: options.authorization || {}
  });
  return {
    status: "selected",
    context: privacy.allowed.map(fragment => ({
      source_path: fragment.source_path,
      section: fragment.section,
      category: fragment.category,
      sport: fragment.sport,
      record_date: fragment.record_date,
      status: fragment.status,
      content: fragment.content
    })),
    selected_count: privacy.allowed.length,
    excluded_count: fragments.length - privacy.allowed.length,
    privacy_decisions: privacy.decisions
  };
}
