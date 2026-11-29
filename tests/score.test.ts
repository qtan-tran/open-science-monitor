// Relevance-scoring regression tests. The W47/W48 review found that the old
// `priority: core` bypass let every item from broad funder news feeds through
// (15 generic UKRI items in W47); these cases pin the intended gate behavior.

import assert from "node:assert/strict";
import { test } from "node:test";

import { scoreCandidate } from "../scripts/pipeline/score.ts";

test("generic funder/science news scores 0 and stays out of the issue", () => {
  const noise: [string, string][] = [
    ["STFC software reveals how spinal discs respond to pressure", "Software has helped researchers turn complex 3D X-ray images into precise measurements of spinal discs."],
    ["Charging towards the battery electric future", "The Battery Innovation Programme has awarded £28.6m to 27 projects to strengthen the UK battery sector."],
    ["UKRI invests £14m to help young people into education", "New programme aims to widen participation in STEM subjects across the UK."],
    ["Podcast: Tiny robots could revolutionize medicine", "Researchers discuss micro-robots and their potential medical applications."],
    ["Construction begins on giant underground neutrino experiment", "UK technology is playing a critical role in a particle physics experiment."],
  ];
  for (const [title, summary] of noise) {
    const scored = scoreCandidate(title, summary);
    assert.equal(scored.score, 0, `expected no topical match: ${title}`);
  }
});

test("OA/OS items with plain wording still score above the gate", () => {
  const signal: [string, string][] = [
    ["SPARC Unveils Subscribe to Open (S2O) Offer Registry", "A central listing of Subscribe to Open offers with details of OA eligibility, benefits and costs."],
    ["COAR launches Retractions Task Force", "Recommended practices for managing retractions in open access repositories."],
    ["EIFL renews agreement with De Gruyter Brill", "Agreement covers free and discounted reading access and discounted open access publishing for partner countries."],
    ["Research data management training at the National University of Kyiv-Mohyla Academy", "A research data management training for researchers building open data capacity."],
    ["Interim Progress Report on a \"Glossary of Researcher Assessment\" Action Group", "The action group reviews research assessment reform frameworks and terminology."],
    ["Ministry opens consultation on research data policy", "A public consultation on research data management is open for input."],
  ];
  for (const [title, summary] of signal) {
    const scored = scoreCandidate(title, summary);
    assert.ok(scored.score > 0, `expected a topical match: ${title}`);
  }
});

test("new lexicon patterns map to the right topics", () => {
  assert.ok(scoreCandidate("Subscribe to Open offer", "").topics.includes("business-models"));
  assert.ok(scoreCandidate("S2O participation grows", "").topics.includes("business-models"));
  assert.ok(scoreCandidate("Open access in 2027", "").topics.includes("oa-policy"));
  assert.ok(scoreCandidate("Peer review recognition", "").topics.includes("research-assessment"));
  assert.ok(scoreCandidate("Preprint servers grow", "").topics.includes("research-assessment"));
  assert.ok(scoreCandidate("Open data mandate announced", "").topics.includes("research-data"));
});
