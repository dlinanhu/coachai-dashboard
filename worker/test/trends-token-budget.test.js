import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { calculateTokenBudget, extractTrendMethodology } from "../src/context-engine.js";

const worker = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
const budgetOptions = {
  tpmLimit: 8000,
  safetyMargin: 1000,
  maxOutputTokens: 1200,
  requestLimit: 7000
};

const standardFixture = [
  "# Standard",
  "## 1. Principio de comunicación",
  "Duplicated communication rules.",
  "## 2. Comparabilidad antes de calcular",
  "Duplicated cohort rules.",
  "## 3. Estadística descriptiva mínima",
  "Duplicated descriptive rules.",
  "## 4. Tendencia matemática",
  "Use OLS with real elapsed time. Preserve slope, estimated change, R-squared and observation count.",
  "## 5. Niveles de evidencia y lenguaje",
  "Do not claim causality.",
  "## 9. Calidad de datos y ausencia de información",
  "Do not impute missing values."
].join("\n");

test("trend methodology includes the OLS section without repeating prompt-covered sections", () => {
  const methodology = extractTrendMethodology(standardFixture);
  assert.match(methodology, /Tendencia matemática/);
  assert.match(methodology, /R-squared/);
  assert.doesNotMatch(methodology, /Duplicated communication rules/);
  assert.doesNotMatch(methodology, /Duplicated cohort rules/);
  assert.doesNotMatch(methodology, /Duplicated descriptive rules/);
  assert.doesNotMatch(methodology, /Do not impute missing values/);
});

test("trend methodology fails closed when the OLS section is missing", () => {
  assert.throws(
    () => extractTrendMethodology("## 1. Principio de comunicación\nTexto"),
    /TREND_METHODOLOGY_SECTION_MISSING/
  );
});

test("active trends builder uses the focused methodology extractor", () => {
  const activeSystemStart = worker.lastIndexOf("const system = [");
  const helperCall = worker.lastIndexOf("extractTrendMethodology(prompts.standard)");
  assert.ok(activeSystemStart >= 0 && helperCall > activeSystemStart);
});

test("analysis cache key is versioned to invalidate stale generated responses", () => {
  assert.match(worker, /response_engine_version:\s*responseEngineVersion/);
  assert.match(worker, /const responseEngineVersion = "2027-01-01-trends-output-v2"/);
});

test("trends response requests complete Markdown without HTML line-break tags", () => {
  assert.match(worker, /no dejes frases, listas ni apartados abiertos/);
  assert.match(worker, /No uses etiquetas HTML \(incluido <br>\)/);
  assert.match(worker, /Math\.min\(parsePositiveInteger\(env\.AI_MAX_TOKENS, 1200\), 1200\)/);
  assert.match(worker, /provider_completion:/);
  assert.match(worker, /finish_reason:/);
});

test("longitudinal prompt excludes duplicated contract and metadata sections", () => {
  assert.match(worker, /const trendPrompt = analysisType === "trends"/);
  assert.match(worker, /"Procedimiento obligatorio"/);
  assert.match(worker, /"Reglas de disponibilidad de datos"/);
  assert.match(worker, /"Formato de salida"/);
  assert.match(worker, /trendPrompt,/);
  assert.doesNotMatch(worker.slice(worker.indexOf("const system = analysisType"), worker.indexOf("const sortedSessions")), /selectedPrompt,/);
});

test("longitudinal request fits a production-sized payload without dropping analytical fields", () => {
  const methodology = extractTrendMethodology(standardFixture);
  // Approximate the observed production envelope while preserving all
  // analytical sections. The Worker compacts its wrapper and reserves 1200
  // output tokens for trends; the latest-session budget remains unchanged.
  const system = "S".repeat(7389 - methodology.length) + methodology;
  const user = JSON.stringify({
    dataset_version: "2026-12-31",
    filters: { sport: "cycling", session_type: "rodillo_z2", metric: "avg_w", ftp_w: 134 },
    cohort: { session_count: 10, session_dates: Array.from({ length: 10 }, (_, i) => "2026-12-" + String(i + 1).padStart(2, "0")) },
    sessions: Array.from({ length: 10 }, (_, i) => ({
      date: "2026-12-" + String(i + 1).padStart(2, "0"),
      duration_seconds: 7200, avg_w: 88 + i, np_w: 90 + i,
      cadence: 86, session_type: "rodillo_z2"
    })),
    statistics: { n_total: 10, n_valid: 10, mean: 91, median: 91, min: 88, max: 100, standard_deviation: 3.2, ols: { slope_per_week: 0.5, estimated_change: 2, r_squared: 0.4, n: 10 } },
    data_quality: { missing_selected_metric: 0, missing_cadence: 0 },
    athlete_context: {}
  });
  const messages = [
    { role: "system", content: system },
    { role: "user", content: user }
  ];
  const budget = calculateTokenBudget(messages, { ...budgetOptions, maxOutputTokens: 1200 });
  assert.equal(budget.fits, true, JSON.stringify(budget));
  assert.equal(budget.reserved_output_tokens, 1200);
  assert.ok(budget.estimated_input_tokens + budget.reserved_output_tokens <= budget.usable_budget);
  const userPayload = JSON.parse(messages[1].content);
  assert.equal(userPayload.sessions.length, 10);
  assert.equal(userPayload.statistics.n_total, 10);
  assert.equal(userPayload.data_quality.missing_selected_metric, 0);
});
