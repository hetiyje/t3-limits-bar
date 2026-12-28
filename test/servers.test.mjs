import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { test } from "node:test";
import { renderServers } from "../src/render.mjs";
import { createServerReader, listening } from "../src/servers.mjs";

const THREAD = "0f8b1c1e-5d1a-4a55-9b1e-0a1b2c3d4e5f";
const NETSTAT = [
  "\r",
  "Активные подключения\r",
  "\r",
  "  TCP    0.0.0.0:135            0.0.0.0:0              LISTENING       1904\r",
  "  TCP    127.0.0.1:5173         0.0.0.0:0              LISTENING       700\r",
  "  TCP    127.0.0.1:5173         127.0.0.1:50211        ESTABLISHED     700\r",
  "  TCP    127.0.0.1:51877        0.0.0.0:0              LISTENING       700\r",
  "  TCP    127.0.0.1:9229         0.0.0.0:0              LISTENING       700\r",
  "  TCP    [::]:24678             [::]:0                 wird abgehört   700\r",
  "  TCP    [::1]:5173             [::]:0                 LISTENING       700\r",
  "  UDP    0.0.0.0:5353           *:*                                    700\r",
].join("\n");

test("finds listening ports in any language and skips debuggers and the ones Windows hands out", () => {
  assert.deepEqual(listening(NETSTAT), new Map([[1904, new Set([135])], [700, new Set([5173, 24678])]]));
});

test("keeps a running server across repeated scans and clears it when it stops", async () => {
  let table = NETSTAT;
  const read = createServerReader(
    async () => table,
    async () => new Map([[700, THREAD]]),
  );
  const expected = new Map([[THREAD, [5173, 24678]]]);
  for (let scan = 0; scan < 3; scan++) assert.deepEqual(await read(), expected);
  table = "";
  assert.deepEqual(await read(), new Map());
});

test("looks again when Windows gives a process id to another process", async () => {
  const line = (port) => `  TCP    127.0.0.1:${port}    0.0.0.0:0    LISTENING    700\r\n`;
  let table = line(3000);
  let owner = "first";
  const read = createServerReader(
    async () => table,
    async (ids) => new Map(ids.map((id) => [id, owner])),
  );
  assert.deepEqual(await read(), new Map([["first", [3000]]]));
  owner = "second";
  table = line(3000) + line(3001);
  assert.deepEqual(await read(), new Map([["first", [3000, 3001]]]), "one more port, same process");
  table = line(3002);
  assert.deepEqual(await read(), new Map([["second", [3002]]]));
});

test("labels a thread with its port, and counts the rest", () => {
  const css = renderServers(new Map([[THREAD, [5173]], ["b", [3000, 8787, 9000]]]));
  assert.match(css, new RegExp(`:${THREAD}"\\].*content: ":5173"`));
  assert.match(css, /:b"\].*content: ":3000 \\2b 2"/);
  assert.equal(renderServers(new Map()), "");
});

test("scopes the compact layout to the same threads as the port labels", () => {
  const css = renderServers(new Map([[THREAD, [5173]], ['a"b', [4321, 4322]]]));
  const rows = `:is([data-thread-item$=":${THREAD}"], [data-thread-item$=":a\\22 b"])`;
  assert.ok(css.includes(`${rows} [data-testid="sidebar-row-folder"]:has(> :only-child > `));
});

/** Starts a server on a port below the ones Windows hands out. */
async function serve(t, env, ...args) {
  const script = `
    const server = require("node:http").createServer((_, response) => response.end("ok"));
    const listen = () => server.listen(20000 + Math.floor(Math.random() * 20000), "127.0.0.1");
    server.on("error", listen).on("listening", () => console.log(server.address().port));
    listen();`;
  const inherited = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(T3CODE_|TERM_PROGRAM|C[A-Z]+CODE$|CODEX_|npm_)/i.test(name)));
  const child = spawn(process.execPath, ["-e", script, "--", ...args], { env: { ...inherited, ...env }, stdio: ["ignore", "pipe", "inherit"] });
  t.after(() => child.kill());
  const [port] = await once(child.stdout.setEncoding("utf8"), "data");
  return { port: Number(port), stop: () => (child.kill(), once(child, "exit")) };
}

test("finds a thread's dev servers and leaves an agent's own helpers out", { skip: process.platform !== "win32" }, async (t) => {
  const id = { T3CODE_THREAD_ID: THREAD };
  const [script, terminal, agent] = await Promise.all([
    serve(t, { ...id, npm_lifecycle_event: "dev" }),
    serve(t, { ...id, TERM_PROGRAM: "t3code" }),
    serve(t, { T3CODE_THREAD_ID: "test-agent", CODEX_THREAD_ID: "x" }),
    serve(t, { T3CODE_THREAD_ID: "test-helper" }),
    serve(t, { T3CODE_THREAD_ID: "test-npx", npm_lifecycle_event: "npx" }),
    serve(t, { T3CODE_THREAD_ID: "test-exec", npm_lifecycle_event: "exec" }),
    serve(t, { T3CODE_THREAD_ID: "test-chrome", CODEX_THREAD_ID: "x" }, "--remote-debugging-port=1"),
    serve(t, { T3CODE_THREAD_ID: "test-firefox", CODEX_THREAD_ID: "x" }, "--remote-debugging-port", "1"),
    serve(t, { npm_lifecycle_event: "dev" }),
  ]);
  const read = createServerReader();
  // Leaves out servers that are really running in a thread on this PC.
  const ours = async () => new Map([...(await read())].filter(([thread]) => thread === THREAD || thread.startsWith("test-")));
  const both = [script.port, terminal.port].sort((a, b) => a - b);
  assert.deepEqual(await ours(), new Map([[THREAD, both], ["test-agent", [agent.port]]]));
  await script.stop();
  assert.deepEqual((await ours()).get(THREAD), [terminal.port]);
});
