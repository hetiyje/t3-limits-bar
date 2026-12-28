# Prints "<process id> <thread id>" for each given process that a T3 Code thread started.
# Windows shows a process's environment nowhere else, so this reads it from the process's memory.
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class ProcessReader {
  [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(int access, bool inherit, int id);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
  [DllImport("kernel32.dll")] static extern bool ReadProcessMemory(IntPtr handle, IntPtr address, byte[] buffer, IntPtr size, out IntPtr read);
  [DllImport("ntdll.dll")] static extern int NtQueryInformationProcess(IntPtr handle, int kind, IntPtr[] info, int size, out int returned);

  static byte[] Read(IntPtr handle, long address, long size) {
    var buffer = new byte[size];
    IntPtr read;
    if (!ReadProcessMemory(handle, new IntPtr(address), buffer, new IntPtr(size), out read)) throw new InvalidOperationException();
    return buffer;
  }

  /// The command line, then each NAME=value, with a NUL around every entry. The offsets are for 64-bit Windows.
  public static string Read(int id) {
    var handle = OpenProcess(0x0410, false, id); // Query information and read memory.
    if (handle == IntPtr.Zero) return "";
    try {
      var info = new IntPtr[6];
      int returned;
      if (NtQueryInformationProcess(handle, 0, info, 48, out returned) != 0) return "";
      var parameters = Read(handle, BitConverter.ToInt64(Read(handle, info[1].ToInt64() + 0x20, 8), 0), 0x3F8);
      var command = Read(handle, BitConverter.ToInt64(parameters, 0x78), BitConverter.ToUInt16(parameters, 0x70));
      var environment = Read(handle, BitConverter.ToInt64(parameters, 0x80), BitConverter.ToInt64(parameters, 0x3F0));
      return Encoding.Unicode.GetString(command) + "\0" + Encoding.Unicode.GetString(environment);
    } catch {
      return ""; // It exited, is protected, or holds something unexpected. The others still count.
    } finally {
      CloseHandle(handle);
    }
  }
}
'@

# Services run in session 0 and never belong to a thread, so they are not opened.
foreach ($process in Get-Process -Id $args -ErrorAction SilentlyContinue | Where-Object SessionId -ne 0) {
  $text = [ProcessReader]::Read($process.Id)
  if ($text -notmatch '\0T3CODE_THREAD_ID=([0-9a-z_-]+)\0') { continue }
  $thread = $Matches[1]
  # An agent and its own helpers, such as MCP servers, carry the id too. Only terminals, package scripts and the
  # commands an agent runs also have one of these.
  if ($text -notmatch '\0(TERM_PROGRAM=t3code\0|npm_lifecycle_event=(?!(?:npx|exec)\0)|CODEX_THREAD_ID=|C[A-Z]+CODE=1\0)') { continue }
  # A browser under test listens for its debugger. That is not a site.
  if ($text -match '^[^\0]*--remote-debugging-port\b') { continue }
  "$($process.Id) $thread"
}
