// Cron guard for the weekly workflow.
//
// GitHub cron runs in UTC and does not switch for CET/CEST, so the workflow
// schedules two crons (07:30 and 06:30 UTC on Fridays) and this guard picks
// the one that is actually 08:30 Europe/Berlin. workflow_dispatch bypasses
// the guard entirely (see the `if:` conditions in the workflow).
//
// GitHub routinely delays scheduled runs by minutes to hours, so a run that
// fires late should still do its work: the pipeline is idempotent per week,
// and the guard skips only when this week's issue branch already exists
// (checked via `git ls-remote`, which works because the workflow checks out
// the repository before this step). Result: run=true exactly once per ISO
// week unless the earlier attempt failed before creating the branch, in
// which case the late slot acts as a retry.
//
// Usage in a workflow step:
//   - id: guard
//     run: node scripts/berlin-guard.ts >> "$GITHUB_OUTPUT"
// Subsequent steps: if: github.event_name == 'workflow_dispatch' || steps.guard.outputs.run == 'true'

import { execFileSync } from "node:child_process";

import { isFridayBerlinRunSlot, isWithinBerlinRunWeek, isoWeekIdOf } from "../shared/iso-week.ts";

const now = new Date();
let run = "false";
if (isFridayBerlinRunSlot(now) || isWithinBerlinRunWeek(now)) {
  let branchExists = false;
  try {
    const out = execFileSync("git", ["ls-remote", "--heads", "origin", `issue/${isoWeekIdOf(now)}`], {
      encoding: "utf8",
    });
    branchExists = out.trim().length > 0;
  } catch {
    branchExists = false; // no git/remote available: fall back to running
  }
  run = branchExists ? "false" : "true";
  if (branchExists) console.log(`issue/${isoWeekIdOf(now)} already exists; skipping`);
}
console.log(`run=${run}`);
