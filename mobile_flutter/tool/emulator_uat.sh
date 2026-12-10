#!/usr/bin/env bash
# The whole emulator session for the "Android Emulator UAT" workflow, in one
# script.
#
# It is a script rather than an inline `script:` block because
# reactivecircus/android-emulator-runner runs each line of that block in its own
# `sh -c`: a `cd` does not carry to the next line and a multi-line `if` breaks.
# One `bash` call keeps `set -e`, keeps the working directory, and keeps the
# failure of any step a failure of the run.
#
# What it does, in order:
#   1. records what the emulator is (API level, release, screen);
#   2. installs the debug APK, launches it, and screenshots what appears;
#   3. drives the two integration tests (launch and sign-in screen; open a quiz,
#      answer it, reach the verdict), keeping their screenshots;
#   4. the tamper proof: the published release APK opens, a copy re-signed with a
#      throwaway key does not;
#   5. fails the run if the app crashed, and keeps logcat either way.

set -euo pipefail

# A screenshot is only evidence if something says what it is. Every capture is
# followed by its size and digest in the log, so a run that produced a blank
# 2 KB frame is not mistaken for one that produced a real screen.
shoot() {
  local name="$1"
  adb exec-out screencap -p > "build/uat-screenshots/$name.png"
  cp "build/uat-screenshots/$name.png" "logs/$name.png"
  echo "$name: $(stat -c%s "build/uat-screenshots/$name.png") bytes, md5 $(md5sum "build/uat-screenshots/$name.png" | cut -d' ' -f1)" | tee -a logs/screenshots.txt
}

cd "$(dirname "$0")/.."
mkdir -p logs build/uat-screenshots

echo "== the emulator =="
adb devices | tee logs/adb-devices.txt
adb shell getprop ro.build.version.sdk | tee logs/emulator-api-level.txt
adb shell getprop ro.build.version.release | tee logs/emulator-android-release.txt
adb shell wm size | tee logs/emulator-screen-size.txt
ls -l build/app/outputs/flutter-apk/ | tee logs/apk.txt

echo "== the debug build opens =="
adb logcat -c
adb install -r build/app/outputs/flutter-apk/app-debug.apk
adb shell monkey -p "$PACKAGE" -c android.intent.category.LAUNCHER 1
sleep 35
app_pid=$(adb shell pidof "$PACKAGE" | tr -d '\r')
echo "$app_pid" | tee logs/app-pid.txt
# Which window is actually on screen, from the system rather than from us.
adb shell dumpsys window | grep -E 'mCurrentFocus|mFocusedApp' | tee logs/cold-launch-window.txt
shoot 00-cold-launch
if [ -z "$app_pid" ]; then
  echo '::error::the app was not running 35s after launch'
  adb logcat -d -v time | tail -n 200
  exit 1
fi

echo "== integration tests =="
flutter drive \
  --driver=integration_test/integration_test_driver.dart \
  --target=integration_test/app_uat_test.dart \
  -d emulator-5554 \
  --dart-define=SUPABASE_URL="$SUPABASE_URL" \
  --dart-define=SUPABASE_ANON_KEY="$SUPABASE_ANON_KEY" \
  --dart-define=AI_WORKER_URL="$AI_WORKER_URL" \
  --dart-define=GOOGLE_SERVER_CLIENT_ID="$GOOGLE_SERVER_CLIENT_ID" \
  --dart-define=UAT_EMAIL="$UAT_EMAIL" \
  --dart-define=UAT_PASSWORD="$UAT_PASSWORD"

flutter drive \
  --driver=integration_test/integration_test_driver.dart \
  --target=integration_test/quiz_flow_test.dart \
  -d emulator-5554 \
  --dart-define=SUPABASE_URL="$SUPABASE_URL" \
  --dart-define=SUPABASE_ANON_KEY="$SUPABASE_ANON_KEY" \
  --dart-define=AI_WORKER_URL="$AI_WORKER_URL" \
  --dart-define=GOOGLE_SERVER_CLIENT_ID="$GOOGLE_SERVER_CLIENT_ID"

# ---- tamper proof: the shipped APK opens, a re-signed copy does not ----------
# The cheapest repackaging attack there is: change nothing, sign it again. The
# app's own launch check has to catch it before a window appears.

echo "== the published release APK opens =="
release_url='https://github.com/koomn1/quiz-space/releases/download/flutter-v3.2.1/quizspace-flutter.apk'
curl -fsSL "$release_url" -o /tmp/quizspace-release.apk
sha256sum /tmp/quizspace-release.apk | tee logs/release-apk-sha256.txt

adb uninstall "$PACKAGE" >/dev/null 2>&1 || true
adb install -r /tmp/quizspace-release.apk
adb shell monkey -p "$PACKAGE" -c android.intent.category.LAUNCHER 1
sleep 35
release_pid=$(adb shell pidof "$PACKAGE" | tr -d '\r')
shoot 10-release-opens
if [ -z "$release_pid" ]; then
  echo '::error::the published release APK did not stay running on the emulator'
  adb logcat -d -v time | tail -n 200
  exit 1
fi
echo "release APK running, pid $release_pid" | tee logs/tamper-release.txt

echo "== the same APK re-signed with a throwaway key does not open =="
keytool -genkeypair -keystore /tmp/throwaway.jks -storepass throwaway -keypass throwaway \
  -alias throwaway -keyalg RSA -keysize 2048 -validity 30 -dname 'CN=Throwaway' >/dev/null 2>&1
build_tools=$(find "$ANDROID_HOME/build-tools" -maxdepth 1 -mindepth 1 -type d | sort -V | tail -n1)
test -x "$build_tools/apksigner"
cp /tmp/quizspace-release.apk /tmp/tampered-unsigned.apk
zip -q -d /tmp/tampered-unsigned.apk 'META-INF/*.SF' 'META-INF/*.RSA' 'META-INF/*.EC' 'META-INF/*.DSA' >/dev/null 2>&1 || true
"$build_tools/zipalign" -p 4 /tmp/tampered-unsigned.apk /tmp/tampered-aligned.apk
"$build_tools/apksigner" sign --ks /tmp/throwaway.jks --ks-pass pass:throwaway --key-pass pass:throwaway \
  --v1-signing-enabled true --v2-signing-enabled true --v3-signing-enabled true \
  --out /tmp/tampered.apk /tmp/tampered-aligned.apk
"$build_tools/apksigner" verify --print-certs /tmp/tampered.apk | grep -i 'SHA-256 digest' | tee logs/tamper-cert.txt

adb uninstall "$PACKAGE" >/dev/null 2>&1 || true
adb install /tmp/tampered.apk
adb logcat -c
adb shell am start -W -n "$PACKAGE/.MainActivity" > logs/tamper-launch.txt 2>&1 || true
sleep 10
shoot 11-tampered-does-not-open
tampered_pid=$(adb shell pidof "$PACKAGE" | tr -d '\r')
if [ -n "$tampered_pid" ]; then
  echo "::error::the re-signed APK is still running (pid $tampered_pid): the tamper check did not fire"
  adb shell dumpsys activity activities | grep -i "$PACKAGE" || true
  adb logcat -d -v time | tail -n 200
  exit 1
fi
{
  echo 'the re-signed APK is not running after launch: the launch check fired'
  cat logs/tamper-launch.txt
  adb shell dumpsys activity activities | grep -i "$PACKAGE" || echo 'no activity of ours in the activity stack'
} | tee logs/tamper-verdict.txt

# Leave the shipped build installed, so anything that runs afterwards sees the
# real app rather than the throwaway-signed copy.
adb uninstall "$PACKAGE" >/dev/null 2>&1 || true
adb install -r /tmp/quizspace-release.apk

echo "== crash check =="
adb logcat -d -v time > logs/logcat.txt
if grep -q "Process: $PACKAGE" logs/logcat.txt; then
  echo "::error::the app crashed on the emulator"
  grep -B2 -A25 "Process: $PACKAGE" logs/logcat.txt
  exit 1
fi
echo "no crash in logcat"
