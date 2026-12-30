import test from "node:test";
import assert from "node:assert/strict";
import {
  resolveSportFolder,
  extractMarkdownSections,
  findActivityCandidate,
  createFragment,
  validateContextForTransmission,
  estimateInputTokens,
  calculateTokenBudget,
  reduceSecondaryContext
} from "../src/context-engine.js";

test("sport mapping is explicit and rejects unknown sports", () => {
  assert.equal(resolveSportFolder("cycling"), "Activities/bicicleta");
  assert.equal(resolveSportFolder("walking"), "Activities/walking");
  assert.equal(resolveSportFolder("general"), null);
  assert.throws(() => resolveSportFolder("triathlon"), /UNSUPPORTED_SPORT/);
});

test("markdown extraction supports mixed heading levels and repeated headings", () => {
  const md = "# Root\nintro\n## Repeated\none\n### Child\ntwo\n## Repeated\nthree";
  const sections = extractMarkdownSections(md, s => s.heading === "Repeated");
  assert.equal(sections.length, 2);
  assert.match(sections[0].content, /### Child/);
  assert.match(sections[0].content, /two/);
  assert.doesNotMatch(sections[0].content, /three/);
});

test("activity selection refuses ambiguous same-date candidates", () => {
  const files = [
    { type: "file", name: "20261229_bike.md", path: "Activities/bicicleta/20261229_bike.md" },
    { type: "file", name: "20261229_rodillo.md", path: "Activities/bicicleta/20261229_rodillo.md" }
  ];
  assert.equal(findActivityCandidate(files, "2026-12-29").status, "ambiguous");
  assert.equal(findActivityCandidate(files.slice(0, 1), "2026-12-29").status, "selected");
});

test("fragment contract is complete and unknown/sensitive content fails closed", () => {
  const base = {
    source_path: "Activities/bicicleta/session.md",
    source_sha: "blob-sha",
    source_ref: "main",
    section: "Datos de sesión",
    category: "activity",
    sport: "cycling",
    record_date: "2026-12-29",
    status: "historical",
    priority: 10,
    relevance_reason: "Última sesión de la cohorte seleccionada",
    sensitivity: "public_sport_context",
    transmission_policy: "allow",
    content_hash: "content-sha",
    content: "Potencia media: 88 W"
  };
  const fragment = createFragment(base);
  assert.equal(validateContextForTransmission([fragment]), true);
  assert.throws(() => createFragment({ ...base, sensitivity: "health_sensitive", transmission_policy: "exclude" }));
  assert.throws(() => createFragment({ ...base, sensitivity: "unknown", transmission_policy: "exclude" }));
});


test("token estimator uses a byte upper bound and returns a positive integer", () => {
  const estimate = estimateInputTokens([{ role: "user", content: "Potencia media: 90 W" }]);
  assert.ok(Number.isInteger(estimate));
  assert.ok(estimate > 0);
});

test("token budget accepts requests within the usable TPM budget", () => {
  const budget = calculateTokenBudget([{ role: "user", content: "dato" }], {
    tpmLimit: 8000,
    safetyMargin: 1000,
    maxOutputTokens: 1200,
    requestLimit: 7000
  });
  assert.equal(budget.usable_budget, 7000);
  assert.equal(budget.reserved_output_tokens, 1200);
  assert.equal(budget.fits, true);
});

test("token budget blocks requests that exceed the usable TPM budget", () => {
  const messages = [{ role: "user", content: "x".repeat(18000) }];
  const budget = calculateTokenBudget(messages, {
    tpmLimit: 8000,
    safetyMargin: 1000,
    maxOutputTokens: 1200
  });
  assert.equal(budget.fits, false);
  assert.ok(budget.estimated_total_tokens > budget.usable_budget);
});

test("token budget rejects invalid provider configuration", () => {
  assert.throws(() => calculateTokenBudget([], {
    tpmLimit: 8000,
    safetyMargin: 8000,
    maxOutputTokens: 1200
  }), /INVALID_TOKEN_BUDGET_CONFIG/);
});

test("secondary context reduction removes optional context without touching analytical data", () => {
  const context = {
    source_of_truth: "AthleteProfile",
    stable_and_operational: {
      athlete_profile: "A".repeat(100),
      current_state: "B".repeat(100),
      season_plan: "C".repeat(100),
      coaching_principles: "D".repeat(100)
    },
    recent_activity_records: [{ path: "activity.md", content: "E".repeat(100) }],
    recent_recovery_records: [{ path: "recovery.md", content: "F".repeat(100) }]
  };
  const reduced = reduceSecondaryContext(context, 150);
  assert.ok(reduced.removed.length > 0);
  assert.equal(context.recent_activity_records.length, 1);
  assert.equal(context.stable_and_operational.current_state.length, 100);
  assert.equal(reduced.fits, true);
  assert.equal(reduced.context.recent_activity_records, undefined);
});

test("request budget applies a separate per-request ceiling", () => {
  const messages = [{ role: "user", content: "x".repeat(6000) }];
  const budget = calculateTokenBudget(messages, {
    tpmLimit: 8000,
    safetyMargin: 1000,
    maxOutputTokens: 1200,
    requestLimit: 7000
  });
  assert.equal(budget.usable_budget, 7000);
  assert.equal(budget.fits, false);
});
