# Talkify_call_center_agent
Talkify_call_center_agent


## Android debug connection over USB

If the development build times out connecting to a Wi-Fi address on port 8081, connect the phone with USB debugging enabled and run:

```sh
npm run android:usb
```

This forwards port 8081 over ADB, starts Metro if needed, and opens the installed development build using `127.0.0.1:8081`. Keep USB connected and Metro running. No rebuild is needed for a connection-only problem.

With multiple devices: `npm run android:usb -- <device-serial>`.

For Wi-Fi debugging, run `npm run start:dev-client -- --lan` and open the new QR-code link. The phone must be able to reach your computer on the same network; guest-network isolation, firewalls, VPNs, and multiple network adapters can interfere.

`npm run android` (or `npm run android -- --device`) now builds and opens using the USB localhost address. `npm run android:usb` reconnects the already installed app without rebuilding. This workstation also uses `.env.local` with `REACT_NATIVE_PACKAGER_HOSTNAME=127.0.0.1`, so direct Expo commands use USB too. For Wi-Fi debugging, remove that local override or set it to a computer address reachable from the phone before restarting Metro. The local file is git-ignored and does not change the backend API URL.

## Build an Android APK locally

From the mobile project root, run:

```sh
npm run build:apk
```

This command sets production mode, limits Gradle to two workers, and builds without installing or bumping the version.

The APK is written to `android/app/build/outputs/apk/release/app-release.apk`. This bundles the current local JavaScript without requiring Metro at runtime and keeps the current version. It uses the signing configuration in `android/app/build.gradle` (currently the debug key for local installation).

Do not prepend `clean` for routine builds. If `externalNativeBuildCleanDebug` fails because `Android-autolinking.cmake` references a missing generated `codegen/jni` directory, stop any active builds and remove only the app's generated build directories, then assemble again:

```sh
# Run from the mobile project root, with other Android builds stopped.
npm run build:apk -- --reset-native-cache
```

The next build regenerates autolinking, dependency codegen and native build files. No application source or installed dependencies need to be removed.
