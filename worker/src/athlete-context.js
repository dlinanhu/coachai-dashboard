import { classifySensitivity, selectRelevantContext, applyPrivacyPolicy } from "./context-engine.js";

const SOURCE_REF = "main";
const CATEGORY_BY_SOURCE = {
  "athlete_profile.md": "stable",
  "director/02_CURRENT_STATE.md": "operational",
  "director/01_PLAYBOOK.md": "methodology",
  "director/03_DECISION_LOG.md": "decision"
};

function leafSections(markdown) {
  const lines = String(markdown || "").replace(/\r\n/g, "\n").split("\n");
  const sections = [];
  let current = null;
  const preamble = [];
  for (const line of lines) {
    const match = line.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (match) {
      if (current) {
        current.content = current.lines.join("\n").trim();
        if (current.content) sections.push(current);
      } else if (preamble.length && preamble.join("\n").trim()) {
        sections.push({ heading: "Document preamble", content: preamble.join("\n").trim(), level: 0 });
      }
      current = { heading: match[2].trim(), level: match[1].length, lines: [line] };
    } else if (current) {
      current.lines.push(line);
    } else {
      preamble.push(line);
    }
  }
  if (current) {
    current.content = current.lines.join("\n").trim();
    if (current.content) sections.push(current);
  } else if (preamble.length && preamble.join("\n").trim()) {
    sections.push({ heading: "Document preamble", content: preamble.join("\n").trim(), level: 0 });
  }
  return sections.map(({ heading, content, level }) => ({ heading, content, level }));
}

function categoryFor(path) {
  if (path.startsWith("director/") && /(?:season|temporada).*plan|plan.*(?:season|temporada)/i.test(path)) return "plan";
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
        section_level: section.level,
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
    context: privacy.allowed.map(fragment => ({ ...fragment })),
    selected_count: privacy.allowed.length,
    excluded_count: fragments.length - privacy.allowed.length,
    privacy_decisions: privacy.decisions
  };
}
