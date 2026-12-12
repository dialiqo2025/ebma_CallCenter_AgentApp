const { spawnSync } = require('node:child_process');
const { rmSync } = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
if (args.some(arg => arg !== '--reset-native-cache')) {
  console.error('Usage: npm run build:apk -- [--reset-native-cache]');
  process.exit(1);
}
if (args.includes('--reset-native-cache')) {
  // These are generated app outputs, not native source or signing files.
  for (const directory of ['android/app/.cxx', 'android/app/build']) {
    rmSync(path.join(root, directory), { recursive: true, force: true });
    console.log(`Removed generated cache: ${directory}`);
  }
}
const result = spawnSync('./gradlew', [':app:assembleRelease', '--max-workers=2', '--console=plain'], {
  cwd: path.join(root, 'android'),
  env: { ...process.env, NODE_ENV: 'production' },
  stdio: 'inherit',
});
if (result.error) console.error(result.error.message);
if (result.status !== 0) process.exit(result.status ?? 1);
console.log(`APK: ${path.join(root, 'android/app/build/outputs/apk/release/app-release.apk')}`);
