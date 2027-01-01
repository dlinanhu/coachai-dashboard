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
  assert.match(worker, /extractTrendMethodology\\(prompts\\.standard\\)/);
  const activeSystemStart = worker.lastIndexOf("const system = [");
  const activeSystemEnd = worker.indexOf("].join(\\"\\n\\");", activeSystemStart);
  const activeSystem = worker.slice(activeSystemStart, activeSystemEnd);
  assert.ok(activeSystemStart >= 0 && activeSystemEnd > activeSystemStart);
  assert.match(activeSystem, /extractTrendMethodology\\(prompts\\.standard\\)/);
  assert.doesNotMatch(activeSystem, /"1\\. Principio de comunicación"/);
});

test("longitudinal request keeps cohort, statistics and data quality within the safe budget after de-duplication", () => {
  const methodology = extractTrendMethodology(standardFixture);
  const system = [
    "Eres CoachAI, Analytics Translator deportivo.",
    "Sigue el prompt específico de análisis longitudinal.",
    "P".repeat(6319),
    methodology
  ].join("\n");
  const user = JSON.stringify({
    dataset_version: "2026-12-31",
    filters: { sport: "cycling", session_type: "fondo_201_230", metric: "avg_w", ftp_w: 134 },
    cohort: { session_count: 7, session_dates: ["2026-10-31", "2026-11-08", "2026-11-15", "2026-11-22", "2026-11-29", "2026-12-13", "2026-12-20"] },
    sessions: Array.from({ length: 7 }, (_, i) => ({
      date: "2026-12-" + String(20 - i).padStart(2, "0"),
      minutes: 145,
      avg_w: 80 + i,
      np_w: 84 + i,
      cadence: 85,
      category: "Fondo largo"
    })),
    statistics: { n_total: 7, n_valid: 7, mean: 83, median: 83, min: 80, max: 86, standard_deviation: 2.16, coefficient_of_variation_pct: 2.6, ols: { slope_per_week: 1.1, estimated_change: 6, r_squared: 0.8, n: 7, period_days: 50 } },
    data_quality: { missing_selected_metric: 0, missing_cadence: 0 }
  });
  const budget = calculateTokenBudget([
    { role: "system", content: system },
    { role: "user", content: user }
  ], budgetOptions);
  assert.equal(budget.fits, true, JSON.stringify(budget));
  assert.equal(budget.reserved_output_tokens, 1200);
  assert.ok(budget.estimated_input_tokens + budget.reserved_output_tokens <= budget.usable_budget);
});
