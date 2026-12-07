// Git operations used ONLY inside GitHub Actions (weekly workflow).
// Locally the pipeline writes files and prints a summary; it skips this
// module entirely.
//
// The pipeline commits DIRECTLY to main: no per-week branch, no pull
// request. This is safe because the issue dataset keeps status "draft"
// until the editorial review publishes it (the website shows a draft
// badge), and the run is idempotent per ISO week. A push made with the
// Actions GITHUB_TOKEN does not trigger `on: push` workflows, so the
// weekly workflow triggers ci.yml and deploy-pages.yml explicitly
// (gh workflow run) after this module pushes.
//
// Phases:
//   gitPrepare()  - fast-forward main BEFORE writing files
//   gitFinalize() - commit and push to main AFTER writing files

import { execFileSync } from "node:child_process";

function git(args: string[], opts: { cwd: string; allowFail?: boolean }): string {
  try {
    return execFileSync("git", args, { cwd: opts.cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  } catch (e) {
    if (opts.allowFail) return "";
    const msg = e instanceof Error ? e.message : String(e);
    throw new Error(`git ${args.join(" ")} failed: ${msg}`);
  }
}

export interface GitCiOptions {
  root: string;
  week: string;
}

function mainBranch(): string {
  if (process.env.GITHUB_REF_TYPE === "branch" && process.env.GITHUB_REF_NAME) {
    return process.env.GITHUB_REF_NAME;
  }
  return "main";
}

/** Ensure the working tree is the latest main BEFORE the pipeline writes
 *  files, so a commit never lands on a stale checkout. Idempotent.
 *  actions/checkout can leave HEAD detached, so pin the local branch to
 *  origin/main explicitly; this runs before any pipeline write, so nothing
 *  local can be lost. */
export function gitPrepare({ root }: GitCiOptions): void {
  const base = mainBranch();

  if (!git(["config", "user.email"], { cwd: root, allowFail: true })) {
    git(["config", "user.email", "actions@github.com"], { cwd: root });
  }
  if (!git(["config", "user.name"], { cwd: root, allowFail: true })) {
    git(["config", "user.name", "open-science-monitor[bot]"], { cwd: root });
  }

  git(["fetch", "origin", base], { cwd: root });
  git(["checkout", "-B", base, `origin/${base}`], { cwd: root });
}

/** Commit the pipeline's writes and push them to main. Must run AFTER
 *  files are written. Re-runs of the same week simply add another commit;
 *  the pipeline is idempotent, so repeated commits are harmless. */
export function gitFinalize({ root, week }: GitCiOptions): void {
  const base = mainBranch();
  git(["add", "-A"], { cwd: root });
  if (git(["status", "--porcelain"], { cwd: root }) === "") {
    console.log("No changes to commit for this run.");
    return;
  }
  git(["commit", "-m", `issue(${week}): weekly run`], { cwd: root });
  // Main may have moved during collection (a human push, an editorial
  // edit); rebase onto it before pushing. Best effort: if the rebase fails,
  // push the plain commit and let the conflict surface in the next step.
  git(["pull", "--rebase", "--autostash", "origin", base], { cwd: root, allowFail: true });
  git(["push", "origin", `HEAD:refs/heads/${base}`], { cwd: root });
  console.log(`Pushed the ${week} run to ${base}.`);
}
