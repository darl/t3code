// oxlint-disable effecttsgo/node-builtin-import -- macOS input-source adapter invokes the system JXA bridge.
import * as NodeChildProcess from "node:child_process";

export const inputSourceScript = `
ObjC.import("AppKit");
$.NSApplication.sharedApplication.setActivationPolicy($.NSApplicationActivationPolicyProhibited);
ObjC.import("Carbon");
function property(source, key) {
  const value = $.TISGetInputSourceProperty(source, key);
  return value ? ObjC.deepUnwrap(ObjC.castRefToObject(value)) : null;
}
function run(argv) {
  const current = $.TISCopyCurrentKeyboardInputSource();
  const previous = property(current, $.kTISPropertyInputSourceID);

  const sources = ObjC.castRefToObject($.TISCreateInputSourceList(null, false));
  let selected = null;
  for (let i = 0; i < sources.count; i++) {
    const source = sources.objectAtIndex(i);
    const id = property(source, $.kTISPropertyInputSourceID);
    if (!property(source, $.kTISPropertyInputSourceIsSelectCapable)) continue;
    if (argv[0]) {
      if (id === argv[0]) { selected = source; break; }
    } else {
      const languages = property(source, $.kTISPropertyInputSourceLanguages) || [];
      if (languages.indexOf("en") >= 0 && property(source, $.kTISPropertyInputSourceIsASCIICapable)) {
        selected = source;
        if (id === "com.apple.keylayout.ABC" || id === "com.apple.keylayout.US") break;
      }
    }
  }
  if (!selected) return "";
  const status = $.TISSelectInputSource(selected);

  if (status !== 0) throw new Error("Input source selection failed: " + status);
  return previous;
}`;

export function selectInputSource(id: string): Promise<string> {
  return new Promise((resolve, reject) => {
    NodeChildProcess.execFile(
      "/usr/bin/osascript",
      ["-l", "JavaScript", "-e", inputSourceScript, id],
      { timeout: 2000, maxBuffer: 16 * 1024 },
      (error, stdout) => (error ? reject(error) : resolve(stdout.trim())),
    );
  });
}
