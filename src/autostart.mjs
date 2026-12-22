// Starts the updater at Windows sign-in with one file in the user's Startup folder.
import fs from "node:fs";
import path from "node:path";

export const startupFile = (appData = process.env.APPDATA ?? "") =>
  path.join(appData, "Microsoft", "Windows", "Start Menu", "Programs", "Startup", "t3-limits-bar.cmd");

export function startupScript(node, cli, home) {
  const quote = (value) => `"${value.replaceAll("%", "%%")}"`;
  // conhost --headless keeps the updater from holding a console window open.
  return `@echo off\r\nchcp 65001 >nul\r\nstart "" conhost.exe --headless ${[node, cli].map(quote).join(" ")} run --home ${quote(home)}\r\nexit\r\n`;
}

export function enableAutostart(cli, home) {
  if (process.platform !== "win32") throw new Error("Autostart supports Windows only.");
  const file = startupFile();
  if (!fs.existsSync(path.dirname(file))) throw new Error(`${path.dirname(file)} does not exist.`);
  fs.writeFileSync(file, startupScript(process.execPath, cli, home));
  return file;
}

export function disableAutostart() {
  if (process.platform === "win32") fs.rmSync(startupFile(), { force: true });
}
