const { spawn } = require("node:child_process");
const path = require("node:path");

// Expo's Android runner sets up adb reverse. Advertise localhost so its
// development-client launch also uses that USB connection, not a Wi-Fi adapter.
const child = spawn(process.execPath, [
  path.resolve(__dirname, "../node_modules/expo/bin/cli"),
  "run:android",
  ...process.argv.slice(2),
], {
  cwd: path.resolve(__dirname, ".."),
  stdio: "inherit",
  env: { ...process.env, REACT_NATIVE_PACKAGER_HOSTNAME: "127.0.0.1" },
});
child.on("error", error => { console.error(error.message); process.exitCode = 1; });
child.on("exit", code => { process.exitCode = code ?? 1; });
