// Group threads by project, with activity and provider history below each title.
import fs from "node:fs";
import { readJson } from "./paths.mjs";
import { writeAtomic } from "./theme.mjs";

// Without keep, T3 moves the logos (and any port label) up to the title when the terminal stops.
const SIDEBAR = {
  boringSidebarEnabled: true,
  boringSidebarMultilineRows: true,
  sidebarRowLayout: {
    top: ["projectIcon", "title:truncate", "time"],
    middle: [],
    bottom: ["terminals", "agents"],
    keep: ["middle", "bottom"],
    hidden: ["projectName", "environment:wide", "branch:wide", "subagents", "pullRequest", "issues"],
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
