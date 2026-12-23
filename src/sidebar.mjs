// The sidebar half of the setup: threads grouped by project, one short row each, with the provider's logo.
import fs from "node:fs";
import { readJson } from "./paths.mjs";
import { writeAtomic } from "./theme.mjs";

// Grouped rows only draw the logo in two-line mode. The other lines stay empty, so each row is still one line.
const SIDEBAR = {
  boringSidebarEnabled: true,
  boringSidebarMultilineRows: true,
  sidebarRowLayout: {
    top: ["projectIcon", "title:truncate", "agents", "time"],
    middle: [],
    bottom: [],
    hidden: ["projectName", "environment:wide", "branch:wide", "terminals", "subagents", "pullRequest", "issues"],
  },
};

/** Changes only the sidebar in the desktop app's settings file, which the app reads when its window loads. */
export function applySidebar(file, now = new Date()) {
  const document = fs.existsSync(file) ? readJson(file) : {};
  if (!document) throw new Error(`Could not read ${file}. Nothing was changed.`);
  // T3 Code accepts the settings at the top level or under "settings".
  Object.assign(document.settings ?? document, SIDEBAR, { sidebarRowLayoutSetAt: now.toISOString() });
  writeAtomic(file, `${JSON.stringify(document)}\n`);
}
