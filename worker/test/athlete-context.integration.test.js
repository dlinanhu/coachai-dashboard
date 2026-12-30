import test from "node:test";
import assert from "node:assert/strict";
import { buildAthleteFragments, selectAndProtectAthleteContext } from "../src/athlete-context.js";

const actualActivityRecord = {
  path: "Activities/bicicleta/20261230_bicicleta_rodillo_z2.md",
  sha: "3010200981520d2c7631ef94defde074d0c13034",
  content: `# Rodillo Z2 — 30/12/2026

## Identificación
- Garmin activity ID: 25556397614.
- AthleteData UUID: e1852493-feb5-42e4-a842-838fa6cb41b3.
- Deporte: ciclismo indoor / rodillo.

## Resumen objetivo
- Duración: 1h00m01s.
- Potencia media / NP: 88 / 91 W.
- FC media: 115 ppm.
- Cadencia media: 82 rpm.
- IF: 0.679 con FTP operativo de 134 W.

## Calidad de datos y límites
- El desacoplamiento figura como not_comparable; no reportar deriva aeróbica.
- No se dispone de temperatura, hidratación/ingesta ni síntomas musculoesqueléticos asociados. No inferirlos.

## Interpretación
Sesión de rodillo con potencia estable y FC media de 115 ppm.

## Trazabilidad
- Garmin activity ID: 25556397614.
- AthleteData UUID: e1852493-feb5-42e4-a842-838fa6cb41b3.
`
};

test("integration: real AthleteProfile activity structure yields complete section metadata and excludes identifiers", async () => {
  const fragments = await buildAthleteFragments([actualActivityRecord], { sport: "cycling", source_ref: "main" });
  assert.ok(fragments.length >= 4);
  for (const fragment of fragments) {
    for (const field of ["source_path", "source_sha", "source_ref", "section", "category", "status", "priority", "relevance_reason", "sensitivity", "transmission_policy", "content_hash", "content"]) {
      assert.ok(fragment[field] !== undefined && fragment[field] !== null, "missing " + field);
    }
    assert.equal(fragment.category, "activity");
    assert.equal(fragment.sport, "cycling");
    assert.equal(fragment.record_date, "2026-12-30");
  }

  const protectedResult = selectAndProtectAthleteContext(fragments, {
    analysis_type: "general",
    sport: "cycling",
    cohort_dates: ["2026-12-30"]
  });
  assert.equal(protectedResult.status, "selected");
  assert.ok(protectedResult.context.some(x => x.section === "Resumen objetivo"));
  assert.ok(!protectedResult.context.some(x => x.content.includes("25556397614")));
  assert.ok(!protectedResult.context.some(x => x.content.includes("e1852493-feb5-42e4-a842-838fa6cb41b3")));
  assert.ok(protectedResult.excluded_count >= 2);
});

test("integration: health-sensitive sections remain excluded without explicit rule approval", async () => {
  const record = {
    path: "director/02_CURRENT_STATE.md",
    sha: "current-sha",
    content: "# Current State\n\n## 3. Estado de running / CACOS\nLesión tibial y dolor; mantener restricciones clínicas.\n\n## 8. Prioridad operativa\nConsolidar la tolerancia y sostener capacidad deportiva."
  };
  const fragments = await buildAthleteFragments([record], { sport: "running" });
  const protectedResult = selectAndProtectAthleteContext(fragments, {
    analysis_type: "general",
    sport: "running",
    cohort_dates: ["2026-12-30"]
  });
  assert.ok(!protectedResult.context.some(x => x.section === "3. Estado de running / CACOS"));
  assert.ok(!protectedResult.context.some(x => x.section === "8. Prioridad operativa"));
});

test("integration: biometric sections fail closed unless server authorization is explicitly enabled", async () => {
  const record = {
    path: "recovery/2026-12-30_daily_recovery.md",
    sha: "recovery-sha",
    content: "# Recovery\n\n## Sueño y VFC\nSueño 6h; HRV 33 ms; FC en reposo 62 ppm."
  };
  const fragments = await buildAthleteFragments([record], { sport: "cycling" });
  const denied = selectAndProtectAthleteContext(fragments, {
    analysis_type: "general", sport: "cycling", cohort_dates: ["2026-12-30"]
  });
  assert.equal(denied.context.length, 0);
  const allowed = selectAndProtectAthleteContext(fragments, {
    analysis_type: "general", sport: "cycling", cohort_dates: ["2026-12-30"],
    authorization: { biometric: { granted: true, permanent: true, scope: "sports_analysis", revoked: false } }
  });
  assert.equal(allowed.context.length, 1);
  assert.equal(allowed.context[0].sensitivity, "biometric");
});
