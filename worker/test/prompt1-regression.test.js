import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { calculateTokenBudget, selectComparableSessions } from "../src/context-engine.js";

const worker = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
const contextEngine = await readFile(new URL("../src/context-engine.js", import.meta.url), "utf8");

const budgetOptions = {
  tpmLimit: 8000,
  safetyMargin: 1000,
  maxOutputTokens: 1200,
  requestLimit: 7000
};

function latestSessionFixture(extraSystemChars = 0) {
  const latest = {
    date: "2026-12-30",
    duration_min: 60,
    avg_w: 88,
    np_w: 91,
    cadence_rpm: 82
  };
  const comparable = [
    { date: "2026-12-20", duration_min: 150, avg_w: 79, np_w: 82, cadence_rpm: 86 },
    { date: "2026-12-13", duration_min: 150, avg_w: 90, np_w: 92, cadence_rpm: 86 }
  ];
  const system = [
    "Eres CoachAI, Analytics Translator deportivo.",
    "Analiza la última sesión; no alteres la cohorte ni inventes métricas.",
    "PROMPT 1 BASELINE FIXTURE",
    "P".repeat(7176),
    "IF = NP / filters.ftp_w; nunca potencia media / FTP.",
    "Duraciones mayores de una hora: horas y minutos."
  ].join("\n") + "X".repeat(extraSystemChars);
  const user = JSON.stringify({
    filters: { sport: "cycling", modality: "indoor", ftp_w: 134 },
    cohort: { count: 10, dates: ["2026-11-25", "2026-12-30"] },
    latest_session: latest,
    previous_comparable_sessions: comparable,
    statistics: { mean: 91, min: 88, max: 100, n: 10 },
    data_quality: { missing: [] },
    athlete_context: {}
  });
  return [
    { role: "system", content: system },
    { role: "user", content: user }
  ];
}

test("Prompt 1 baseline request fits the configured safe input budget", () => {
  const budget = calculateTokenBudget(latestSessionFixture(), budgetOptions);
  assert.equal(budget.fits, true, JSON.stringify(budget));
  assert.ok(budget.estimated_input_tokens <= budget.usable_budget);
});

test("Prompt 1 regression guard rejects an oversized system prompt", () => {
  const budget = calculateTokenBudget(latestSessionFixture(4000), budgetOptions);
  assert.equal(budget.fits, false);
  assert.ok(budget.estimated_total_tokens > budget.usable_budget);
});

test("latest-session builder retains the latest session, up to two comparables, statistics and data quality", () => {
  assert.match(worker, /latest_session:\s*sortedSessions\[sortedSessions\.length - 1\]\s*\|\|\s*null/);
  assert.match(worker, /previous_comparable_sessions:\s*selectComparableSessions\(sortedSessions\)\.sessions/);
  assert.match(worker, /statistics:\s*payload\.statistics/);
  assert.match(worker, /data_quality:\s*payload\.data_quality/);
  assert.match(worker, /sessions:\s*sortedSessions/);
});

test("latest-session instructions preserve IF and duration rules", () => {
  assert.match(worker, /IF = NP \/ filters\.ftp_w/);
  assert.match(worker, /nunca potencia media \/ FTP/);
  assert.match(worker, /Duraciones mayores de una hora: horas y minutos/);
});

test("comparable-session selection is capped at two and bounded to 30 days", () => {
  const sessions = [
    { date: "2026-12-30", sport: "cycling", type: "indoor", objective: "Z2", structure: "steady", modality: "trainer", duration_min: 60, avg_w: 88 },
    { date: "2026-12-20", sport: "cycling", type: "indoor", objective: "Z2", structure: "steady", modality: "trainer", duration_min: 60, avg_w: 79 },
    { date: "2026-12-13", sport: "cycling", type: "indoor", objective: "Z2", structure: "steady", modality: "trainer", duration_min: 60, avg_w: 90 },
    { date: "2026-11-20", sport: "cycling", type: "indoor", objective: "Z2", structure: "steady", modality: "trainer", duration_min: 60, avg_w: 95 }
  ];
  const result = selectComparableSessions(sessions);
  assert.equal(result.sessions.length, 2);
  assert.deepEqual(result.sessions.map(item => item.date), ["2026-12-20", "2026-12-13"]);
});

test("latest-session system instructions remain separate from the trend OLS methodology", () => {
  const start = worker.indexOf("const system = analysisType === \"latest_session\"", worker.indexOf("const analysisType = payload.analysis_type"));
  const end = worker.indexOf("const sortedSessions", start);
  assert.ok(start >= 0 && end > start, "active analysis-type system builder must exist");
  const activeSystemBuilder = worker.slice(start, end);
  const latestBranch = activeSystemBuilder.split(": [")[0];
  assert.match(latestBranch, /REGLAS OPERATIVAS/);
  assert.doesNotMatch(latestBranch, /extractTrendMethodology|MÉTODO OLS/);
  assert.match(activeSystemBuilder, /extractTrendMethodology\(prompts\.standard\)/);
});


function assertPrompt1SourceGuards(source) {
  assert.ok(source.includes("latest_session: sortedSessions[sortedSessions.length - 1] || null"));
  assert.ok(source.includes("previous_comparable_sessions: selectComparableSessions(sortedSessions).sessions"));
  assert.ok(source.includes("statistics: payload.statistics"));
  assert.ok(source.includes("data_quality: payload.data_quality"));
  assert.ok(source.includes("IF = NP / filters.ftp_w"));
  assert.ok(source.includes("nunca potencia media / FTP"));
  assert.ok(source.includes("fits: estimatedTotalTokens <= Math.min(usableTpmBudget, requestLimit)"));
}

test("mutation check: detects removal of comparable sessions from the request", () => {
  const mutated = worker.replace(
    "previous_comparable_sessions: selectComparableSessions(sortedSessions).sessions,",
    "previous_comparable_sessions: [],"
  );
  assert.notEqual(mutated, worker, "mutation fixture must change the source");
  assert.throws(() => assertPrompt1SourceGuards(mutated));
});

test("mutation check: detects removal of statistics from the request", () => {
  const mutated = worker.replaceAll("statistics: payload.statistics,", "statistics: {},");
  assert.notEqual(mutated, worker, "mutation fixture must change the source");
  assert.throws(() => assertPrompt1SourceGuards(mutated));
});

test("mutation check: detects regression from NP/FTP to average-power/FTP", () => {
  const mutated = worker.replaceAll("IF = NP / filters.ftp_w", "IF = potencia media / filters.ftp_w");
  assert.notEqual(mutated, worker, "mutation fixture must change the source");
  assert.throws(() => assertPrompt1SourceGuards(mutated));
});

test("mutation check: detects removal of the input budget rejection", () => {
  const mutated = contextEngine.replace(
    "fits: estimatedTotalTokens <= Math.min(usableTpmBudget, requestLimit)",
    "fits: true"
  );
  assert.notEqual(mutated, contextEngine, "mutation fixture must change the source");
  assert.throws(() => assertPrompt1SourceGuards(mutated));
});
