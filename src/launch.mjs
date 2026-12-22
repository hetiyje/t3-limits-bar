// Starts the updater in the background.
import { spawn, spawnSync } from "node:child_process";

/** conhost --headless keeps the updater from holding a console window open. */
export const headlessCommand = (node, cli, home) => `conhost.exe --headless "${node}" "${cli}" run --home "${home}"`;

/**
 * Asks Windows to start a command, so it is not a child of this process. Returns false if it could not.
 * T3 Code ends everything an agent chat started once the chat goes idle, detached processes included.
 */
export function startOutside(command) {
  // The command travels as a variable, so PowerShell never parses the paths in it.
  const script =
    "$ErrorActionPreference = 'Stop'; " +
    "exit (Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = $env:T3_LIMITS_BAR_COMMAND }).ReturnValue";
  const result = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], {
    env: { ...process.env, T3_LIMITS_BAR_COMMAND: command },
    stdio: "ignore",
    timeout: 20_000,
    windowsHide: true,
  });
  return result.status === 0;
}

export function startUpdater(node, cli, home) {
  if (process.platform === "win32" && startOutside(headlessCommand(node, cli, home))) return;
  spawn(node, [cli, "run", "--home", home], { detached: true, stdio: "ignore", windowsHide: true }).unref();
}
