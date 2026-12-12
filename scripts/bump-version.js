const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");

function readJson(fileName) {
  return JSON.parse(fs.readFileSync(path.join(root, fileName), "utf8"));
}

function writeJson(fileName, value) {
  fs.writeFileSync(path.join(root, fileName), `${JSON.stringify(value, null, 2)}\n`);
}

const appConfig = readJson("app.json");
const packageConfig = readJson("package.json");
const currentVersion = String(appConfig.expo.version || packageConfig.version || "1.0.0");
const versionParts = currentVersion.split(".").map(Number);

if (versionParts.length !== 3 || versionParts.some((part) => !Number.isInteger(part) || part < 0)) {
  throw new Error(`Invalid app version: ${currentVersion}`);
}

versionParts[2] += 1;
const nextVersion = versionParts.join(".");
const currentBuild = Number(appConfig.expo.android.versionCode || 0);

if (!Number.isInteger(currentBuild) || currentBuild < 0) {
  throw new Error(`Invalid Android versionCode: ${currentBuild}`);
}

appConfig.expo.version = nextVersion;
appConfig.expo.android.versionCode = currentBuild + 1;
packageConfig.version = nextVersion;

writeJson("app.json", appConfig);
writeJson("package.json", packageConfig);

console.log(`Release version: ${nextVersion} (Android versionCode ${currentBuild + 1})`);
