import test from "node:test";
import assert from "node:assert/strict";
import {
  resolveSportFolder,
  extractMarkdownSections,
  findActivityCandidate,
  createFragment,
  validateContextForTransmission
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
