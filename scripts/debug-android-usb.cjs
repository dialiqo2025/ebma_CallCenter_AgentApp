const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const port = 8081;
function adb(args) {
  const result = spawnSync("adb", args, { encoding: "utf8" });
  if (result.error) throw new Error(`Unable to run adb: ${result.error.message}`);
  if (result.status !== 0) throw new Error(result.stderr || result.stdout || "adb failed");
  return result.stdout.trim();
}
async function metroRunning() {
  try {
    const response = await fetch(`http://127.0.0.1:${port}/status`, { signal: AbortSignal.timeout(2000) });
    return (await response.text()).includes("packager-status:running");
  } catch { return false; }
}
async function main() {
  const devices = adb(["devices"]).split(/\r?\n/).slice(1)
    .map(line => line.trim().split(/\s+/)).filter(([, state]) => state === "device");
  const serial = process.argv[2] || process.env.ANDROID_SERIAL || (devices.length === 1 ? devices[0][0] : "");
  if (!serial || !devices.some(([id]) => id === serial)) {
    throw new Error("Connect and authorize an Android device with USB debugging. With multiple devices, run npm run android:usb -- <device-serial>.");
  }
  const manifest = fs.readFileSync(path.join(root, "android/app/src/main/AndroidManifest.xml"), "utf8");
  const scheme = manifest.match(/android:scheme="(exp\+[^"\s]+)"/)?.[1];
  if (!scheme) throw new Error("No Expo development-client scheme found. Build the debug app with npm run android first.");
  const packageName = require(path.join(root, "app.json")).expo.android.package;
  adb(["-s", serial, "reverse", `tcp:${port}`, `tcp:${port}`]);
  let metro;
  if (!(await metroRunning())) {
    console.log("Starting Metro for USB debugging…");
    metro = spawn(process.execPath, [path.join(root, "node_modules/expo/bin/cli"), "start", "--dev-client", "--localhost", "--port", String(port)], { cwd: root, stdio: "inherit" });
    const deadline = Date.now() + 60000;
    while (!(await metroRunning())) {
      if (metro.exitCode !== null || Date.now() > deadline) {
        metro.kill();
        throw new Error("Metro did not start. Check the server output above.");
      }
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
  }
  const url = `${scheme}://expo-development-client/?url=${encodeURIComponent(`http://127.0.0.1:${port}`)}`;
  try {
    console.log(adb(["-s", serial, "shell", "am", "start", "-W", "-a", "android.intent.action.VIEW", "-d", url, packageName]));
    console.log(`Debug app opened over USB on ${serial}. Keep the cable connected and Metro running.`);
  } catch (error) {
    metro?.kill();
    throw error;
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
