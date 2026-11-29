// Re-render the committed outputs (issues/<week>/...) from the datasets in
// data/issues + data/events. Used in CI to verify the committed Markdown,
// HTML and Substack drafts are exactly what the current renderer produces,
// and locally to refresh formats after an editorial edit.

import * as fs from "node:fs";
import * as path from "node:path";

import { loadEvents, loadIssues, loadSiteConfig, REPO_ROOT, rootFromArg } from "./lib/data.ts";
import { renderIssueHtml, renderIssueMarkdown, renderIssueSubstack } from "./pipeline/render.ts";

/**
 * Re-render every issue's outputs (issues/<week>/index.md, index.html,
 * substack.md) from the datasets in data/issues + data/events. Shared by this
 * CLI and the weekly pipeline: when a pipeline run updates an event that
 * already appeared in an earlier week, that week's outputs must be
 * re-rendered too, or the committed outputs stop matching the dataset and
 * the deploy-pages render check fails.
 */
export function renderAllIssueOutputs(root: string, check = false): number {
  const cfg = loadSiteConfig(root);
  const events = loadEvents(root);
  const issues = loadIssues(root);
  for (const issue of issues) {
    const issueEvents = issue.items.map((id) => events.get(id)).filter((e) => e !== undefined);
    const dir = path.join(root, "issues", issue.id);
    const opts = { siteName: cfg.site.name, repoUrl: cfg.site.repo_url };
    const files: [string, string][] = [
      ["index.md", renderIssueMarkdown(issue, issueEvents, opts)],
      ["index.html", renderIssueHtml(issue, issueEvents, opts)],
      ["substack.md", renderIssueSubstack(issue, issueEvents)],
    ];
    for (const [name, content] of files) {
      fs.mkdirSync(dir, { recursive: true });
      const p = path.join(dir, name);
      if (check) {
        if (!fs.existsSync(p) || fs.readFileSync(p, "utf8") !== content) {
          console.error(`STALE OR MISSING: issues/${issue.id}/${name} does not match the dataset.`);
          process.exit(1);
        }
      } else {
        fs.writeFileSync(p, content, "utf8");
      }
    }
    console.log(
      `rendered issues/${issue.id}/{index.md,index.html,substack.md} (${issue.counts.items} items)`,
    );
  }
  console.log(`Rendered ${issues.length} issue(s)${check ? " (check mode)" : ""}.`);
  return issues.length;
}

function main(): void {
  const root = rootFromArg(process.argv.slice(2)) || REPO_ROOT;
  renderAllIssueOutputs(root, process.argv.includes("--check"));
}

// Only act as a CLI when run directly, not when imported (run-issue.ts now
// imports renderAllIssueOutputs).
if (import.meta.filename && path.resolve(process.argv[1] ?? "") === import.meta.filename) {
  main();
}
