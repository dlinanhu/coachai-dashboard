import test from "node:test";
import assert from "node:assert/strict";
import {
  resolveSportFolder,
  extractMarkdownSections,
  findActivityCandidate,
  createFragment,
  validateContextForTransmission,
  applyPrivacyPolicy,
  classifySensitivity,
  estimateInputTokens,
  calculateTokenBudget,
  reduceSecondaryContext,
  selectRelevantContext,
  selectComparableSessions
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


test("token estimator uses a conservative half-byte heuristic and returns a positive integer", () => {
  const estimate = estimateInputTokens([{ role: "user", content: "Potencia media: 90 W" }]);
  assert.ok(Number.isInteger(estimate));
  assert.ok(estimate > 0);
  const serializedBytes = new TextEncoder().encode(JSON.stringify([{ role: "user", content: "Potencia media: 90 W" }])).length;
  assert.equal(estimate, Math.ceil(serializedBytes / 2) + 8);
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
  const messages = [{ role: "user", content: "x".repeat(12000) }];
  const budget = calculateTokenBudget(messages, {
    tpmLimit: 8000,
    safetyMargin: 1000,
    maxOutputTokens: 1200,
    requestLimit: 7000
  });
  assert.equal(budget.usable_budget, 7000);
  assert.equal(budget.fits, false);
});


const selectionFragment = (overrides = {}) => ({
  source_path: "director/context.md",
  source_sha: "source-sha",
  source_ref: "main",
  section: "Contexto",
  category: "stable",
  sport: null,
  record_date: null,
  status: "current",
  priority: 10,
  relevance_reason: "fixture",
  sensitivity: "personal",
  transmission_policy: "allow",
  content_hash: "content-sha",
  content: "contexto",
  ...overrides
});

test("dynamic context selection prioritizes the latest cohort activity for latest-session analysis", () => {
  const fragments = [
    selectionFragment({ source_path: "old.md", category: "activity", sport: "cycling", record_date: "2026-12-20" }),
    selectionFragment({ source_path: "latest.md", category: "activity", sport: "cycling", record_date: "2026-12-29" }),
    selectionFragment({ source_path: "outside.md", category: "activity", sport: "cycling", record_date: "2026-12-30" }),
    selectionFragment({ source_path: "running.md", category: "activity", sport: "running", record_date: "2026-12-29" }),
    selectionFragment({ source_path: "current.md", category: "operational" })
  ];

  const result = selectRelevantContext(fragments, {
    analysis_type: "latest_session",
    sport: "cycling",
    cohort_dates: ["2026-12-20", "2026-12-29"]
  });

  assert.equal(result.selected_count, 2);
  assert.deepEqual(result.selected.map(item => item.source_path), ["latest.md", "current.md"]);
  assert.equal(result.selected[0].selection_reason, "Actividad en la fecha más reciente de la cohorte");
});

test("dynamic context selection keeps cohort activities for trends and excludes superseded context", () => {
  const fragments = [
    selectionFragment({ source_path: "older.md", category: "activity", sport: "cycling", record_date: "2026-12-20" }),
    selectionFragment({ source_path: "newer.md", category: "activity", sport: "cycling", record_date: "2026-12-29" }),
    selectionFragment({ source_path: "outside.md", category: "activity", sport: "cycling", record_date: "2026-12-30" }),
    selectionFragment({ source_path: "superseded.md", category: "operational", status: "superseded" })
  ];

  const result = selectRelevantContext(fragments, {
    analysis_type: "trends",
    sport: "cycling",
    cohort_dates: ["2026-12-20", "2026-12-29"]
  });

  assert.deepEqual(result.selected.map(item => item.source_path), ["newer.md", "older.md"]);
});

test("dynamic context selection validates analysis type and fragment cap", () => {
  assert.throws(() => selectRelevantContext([], { analysis_type: "unknown" }), /UNSUPPORTED_ANALYSIS_TYPE/);
  assert.throws(() => selectRelevantContext([], { max_fragments: 0 }), /INVALID_CONTEXT_SELECTION_LIMIT/);
});


test("latest-session context retains multiple activities on the latest cohort date without failing", () => {
  const fragments = [
    selectionFragment({ source_path: "bike.md", category: "activity", sport: "cycling", record_date: "2026-12-29" }),
    selectionFragment({ source_path: "trainer.md", category: "activity", sport: "cycling", record_date: "2026-12-29" }),
    selectionFragment({ source_path: "state.md", category: "operational" })
  ];
  const result = selectRelevantContext(fragments, {
    analysis_type: "latest_session",
    sport: "cycling",
    cohort_dates: ["2026-12-29"]
  });
  assert.equal(result.status, "selected");
  assert.deepEqual(result.selected.map(item => item.source_path), ["bike.md", "trainer.md", "state.md"]);
});

test("dynamic selection excludes context outside its validity interval and validates cohort dates", () => {
  const fragments = [
    selectionFragment({ source_path: "expired.md", category: "plan", valid_to: "2026-12-01" }),
    selectionFragment({ source_path: "active.md", category: "plan", valid_from: "2026-12-01", valid_to: "2027-01-31" })
  ];
  const result = selectRelevantContext(fragments, {
    analysis_type: "general",
    cohort_dates: ["2026-12-29"]
  });
  assert.deepEqual(result.selected.map(item => item.source_path), ["active.md"]);
  assert.throws(() => selectRelevantContext([], { cohort_dates: "2026-12-29" }), /INVALID_COHORT_DATES/);
  assert.throws(() => selectRelevantContext([], { cohort_dates: ["29-12-2026"] }), /INVALID_COHORT_DATES/);
});

test("dynamic selection returns explicit status and accurate selected counts", () => {
  const result = selectRelevantContext([
    selectionFragment({ source_path: "current.md", category: "operational" }),
    selectionFragment({ source_path: "unknown.md", category: "operational", status: "unknown" })
  ], { analysis_type: "general" });
  assert.equal(result.status, "selected");
  assert.equal(result.selected_count, 1);
  assert.equal(result.excluded_count, 1);
});

test("privacy classifier identifies identifier, health, biometric, sport and unknown content", () => {
  assert.equal(classifySensitivity("Garmin activity ID: 123").sensitivity, "identifier");
  assert.equal(classifySensitivity("Diagnóstico y dolor tibial").sensitivity, "health_sensitive");
  assert.equal(classifySensitivity("HRV nocturna 33 ms").sensitivity, "biometric");
  assert.equal(classifySensitivity("Potencia media 90 W").sensitivity, "public_sport_context");
  assert.equal(classifySensitivity("texto sin clasificar").sensitivity, "unknown");
});

test("privacy policy allows public sport context and permanently authorized biometrics", () => {
  const sport = selectionFragment({ content: "Potencia media 90 W", sensitivity: "public_sport_context", transmission_policy: "allow" });
  const bio = selectionFragment({ content: "HRV 33 ms", sensitivity: "biometric", transmission_policy: "allow" });
  const result = applyPrivacyPolicy([sport, bio], { authorization: { biometric: { granted: true, permanent: true, scope: "sports_analysis" } } });
  assert.equal(result.allowed.length, 2);
  assert.equal(result.decisions[1].reason, "PERMANENT_BIOMETRIC_AUTHORIZATION");
});

test("privacy policy excludes identifiers, clinical text and unknown content", () => {
  const fragments = [
    selectionFragment({ content: "Garmin activity ID: 123" }),
    selectionFragment({ content: "Dolor tibial y tratamiento" }),
    selectionFragment({ content: "texto sin clasificar" })
  ];
  const result = applyPrivacyPolicy(fragments);
  assert.equal(result.allowed.length, 0);
  assert.equal(result.excluded_count, 3);
});

test("personal data requires verified minimization", () => {
  const fragment = selectionFragment({ content: "Preferencia: entrenar por la mañana", sensitivity: "personal", transmission_policy: "minimize", minimization_verified: true, minimized_content: "Entrenamiento running por la mañana" });
  const result = applyPrivacyPolicy([fragment]);
  assert.equal(result.allowed[0].content, "Entrenamiento running por la mañana");
  assert.equal(result.allowed[0].privacy_action, "minimized");
});

test("health rule requires exact purpose-bound approval and minimal representation", () => {
  const fragment = selectionFragment({ source_path: "director/current.md", content: "Restricción clínica vigente", sensitivity: "health_sensitive", transmission_policy: "requires_explicit_approval", content_hash: "health-hash", minimal_operational_rule: true, minimized_content: "Entrenamiento running: no recomendar progresión de impacto sin confirmar autorización vigente." });
  assert.equal(applyPrivacyPolicy([fragment]).allowed.length, 0);
  const result = applyPrivacyPolicy([fragment], { authorization: { health_rule: { approved: true, valid: true, purpose: "sports_analysis", source_path: "director/current.md", content_hash: "health-hash" } } });
  assert.equal(result.allowed.length, 1);
  assert.equal(result.allowed[0].privacy_action, "minimized");
});

test("transmission validation fails closed for unauthorized biometric fragments", () => {
  const fragment = selectionFragment({ content: "HRV 33 ms", sensitivity: "biometric", transmission_policy: "allow" });
  assert.throws(() => validateContextForTransmission([fragment]), /CONTEXT_TRANSMISSION_BLOCKED/);
});

test("fragment-array budget reduction removes the final oversized secondary fragment", () => {
  const context = {
    stable_and_operational: [
      { category: "stable", priority: 1, content: "A".repeat(300) }
    ],
    recent_activity_records: [
      { category: "activity", priority: 100, content: "B".repeat(300) }
    ],
    recent_recovery_records: [
      { category: "recovery", priority: 5, content: "C".repeat(300) }
    ]
  };
  const reduced = reduceSecondaryContext(context, 40);
  assert.equal(reduced.fits, true);
  assert.ok(reduced.removed.length >= 2);
  assert.equal(reduced.context.recent_recovery_records, undefined);
  assert.equal(reduced.context.recent_activity_records, undefined);
  assert.equal(reduced.context.stable_and_operational, undefined);
  assert.equal(context.stable_and_operational.length, 1);
});

test("fragment-array budget reduction preserves higher-priority fragments when they fit", () => {
  const context = {
    stable_and_operational: [
      { category: "stable", priority: 1, content: "L".repeat(300) },
      { category: "decision", priority: 80, content: "high" }
    ]
  };
  const reduced = reduceSecondaryContext(context, 120);
  assert.equal(reduced.fits, true);
  assert.equal(reduced.context.stable_and_operational.length, 1);
  assert.equal(reduced.context.stable_and_operational[0].priority, 80);
});


test("latest-session comparison selects at most two comparable prior sessions within 30 days", () => {
  const sessions = [
    { date: "2026-11-20", sport: "cycling", session_type: "z2", duration_minutes: 120, avg_power_w: 90 },
    { date: "2026-12-10", sport: "cycling", session_type: "z2", duration_minutes: 125, avg_power_w: 92 },
    { date: "2026-12-18", sport: "cycling", session_type: "z2", duration_minutes: 118, avg_power_w: 95 },
    { date: "2026-12-20", sport: "cycling", session_type: "intervals", duration_minutes: 120, avg_power_w: 110 },
    { date: "2026-12-29", sport: "cycling", session_type: "z2", duration_minutes: 120, avg_power_w: 88 }
  ];
  const result = selectComparableSessions(sessions);
  assert.deepEqual(result.sessions.map(x => x.date), ["2026-12-18", "2026-12-10"]);
  assert.equal(result.window_days, 30);
  assert.equal(result.sessions.length, 2);
});

test("latest-session comparison excludes sessions older than 30 days and mismatched duration", () => {
  const sessions = [
    { date: "2026-11-01", sport: "cycling", session_type: "z2", duration_minutes: 120 },
    { date: "2026-12-20", sport: "cycling", session_type: "z2", duration_minutes: 60 },
    { date: "2026-12-29", sport: "cycling", session_type: "z2", duration_minutes: 120 }
  ];
  const result = selectComparableSessions(sessions);
  assert.deepEqual(result.sessions, []);
  assert.equal(result.within_window_count, 1);
});

test("latest-session comparison never uses selected outcome metric as a comparability gate", () => {
  const result = selectComparableSessions([
    { date: "2026-12-20", session_type: "z2", avg_power_w: 50 },
    { date: "2026-12-29", session_type: "z2", avg_power_w: 120 }
  ]);
  assert.equal(result.sessions.length, 1);
});
