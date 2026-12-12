// Cron guard for the weekly workflow.
//
// GitHub cron runs in UTC and does not switch for CET/CEST, so the workflow
// schedules two crons (07:30 and 06:30 UTC on Fridays) and this guard picks
// the one that is actually 08:30 Europe/Berlin. workflow_dispatch bypasses
// the guard entirely (see the `if:` conditions in the workflow).
//
// GitHub routinely delays scheduled runs by minutes to hours, so a run that
// fires late should still do its work: the pipeline is idempotent per week,
// and the guard skips only when this week's issue dataset already exists
// (the pipeline commits directly to main, so a present data/issues/<week>.json
// means the run already happened). Result: run=true exactly once per ISO
// week unless the earlier attempt failed before committing, in which case
// the late slot acts as a retry.
//
// Usage in a workflow step:
//   - id: guard
//     run: node scripts/berlin-guard.ts >> "$GITHUB_OUTPUT"
// Only the `run=…` line goes to stdout, because the whole stdout is
// redirected into $GITHUB_OUTPUT: any other line without `=` breaks the
// runner's file-command parser ("Invalid format") and fails the step.
// Informational messages go to stderr instead.
// Subsequent steps: if: github.event_name == 'workflow_dispatch' || steps.guard.outputs.run == 'true'

import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

import { isFridayBerlinRunSlot, isWithinBerlinRunWeek, isoWeekIdOf } from "../shared/iso-week.ts";

const now = new Date();
let run = "false";
if (isFridayBerlinRunSlot(now) || isWithinBerlinRunWeek(now)) {
  const week = isoWeekIdOf(now);
  // The workflow checks out main before this step, so the working tree IS
  // main: the issue dataset file being present means this week already ran.
  const issueFile = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "data", "issues", `${week}.json`);
  const issueExists = fs.existsSync(issueFile);
  run = issueExists ? "false" : "true";
  if (issueExists) console.error(`data/issues/${week}.json already exists; skipping`);
}
console.log(`run=${run}`);
