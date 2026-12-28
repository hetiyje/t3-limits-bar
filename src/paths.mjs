import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export function resolvePaths(home = process.env.T3CODE_HOME || path.join(os.homedir(), ".t3")) {
  const root = path.resolve(home);
  return {
    home: root,
    caches: path.join(root, "caches"),
    themes: path.join(root, "userdata", "themes"),
    clientSettings: path.join(root, "userdata", "client-settings.json"),
    serverSettings: path.join(root, "userdata", "settings.json"),
    state: path.join(root, "limits-bar.json"),
    usage: path.join(root, "limits-bar-usage.json"),
    t3: path.join(root, "bin", process.platform === "win32" ? "t3.cmd" : "t3"),
  };
}

export function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}
