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
adb exec-out screencap -p > build/uat-screenshots/00-cold-launch.png
cp build/uat-screenshots/00-cold-launch.png logs/00-cold-launch.png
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
# The anchor is the newest flutter row in public.app_releases: the same table the
# app itself reads to decide what to offer, whose apk_url is the release asset.
# Pinning a version here would keep the test passing against a file the world has
# moved past; this way it follows whatever is actually shipped, and it fails
# loudly if the table and the APK ever disagree.
release_row=$(curl -fsS "$SUPABASE_URL/rest/v1/app_releases?channel=eq.flutter&select=version_code,tag,apk_url&order=version_code.desc&limit=1" \
  -H "apikey: $SUPABASE_ANON_KEY" -H "Authorization: Bearer $SUPABASE_ANON_KEY")
release_url=$(printf '%s' "$release_row" | jq -r '.[0].apk_url // empty')
release_code=$(printf '%s' "$release_row" | jq -r '.[0].version_code // empty')
release_tag=$(printf '%s' "$release_row" | jq -r '.[0].tag // empty')
if [ -z "$release_url" ] || [ -z "$release_code" ]; then
  echo '::error::app_releases has no flutter row: the update table is empty'
  exit 1
fi
echo "anchor: $release_tag versionCode=$release_code $release_url" | tee logs/tamper-anchor.txt
curl -fsSL "$release_url" -o /tmp/quizspace-release.apk
sha256sum /tmp/quizspace-release.apk | tee -a logs/tamper-anchor.txt

# The downloaded file has to be the build the table says it is, or this test is
# exercising something other than what users are being offered.
aapt_path=$(find "$ANDROID_HOME/build-tools" -type f -name aapt | sort -V | tail -n1)
test -x "$aapt_path"
apk_code=$("$aapt_path" dump badging /tmp/quizspace-release.apk | sed -n "s/.*versionCode='\([0-9]*\)'.*/\1/p" | head -n1)
if [ "$apk_code" != "$release_code" ]; then
  echo "::error::the APK behind $release_tag is versionCode $apk_code, the table says $release_code"
  exit 1
fi
echo "APK versionCode $apk_code matches the app_releases row for $release_tag" | tee -a logs/tamper-anchor.txt

adb uninstall "$PACKAGE" >/dev/null 2>&1 || true
adb install -r /tmp/quizspace-release.apk
adb shell monkey -p "$PACKAGE" -c android.intent.category.LAUNCHER 1
sleep 35
release_pid=$(adb shell pidof "$PACKAGE" | tr -d '\r')
adb exec-out screencap -p > build/uat-screenshots/10-release-opens.png
cp build/uat-screenshots/10-release-opens.png logs/10-release-opens.png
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
adb exec-out screencap -p > build/uat-screenshots/11-tampered-does-not-open.png
cp build/uat-screenshots/11-tampered-does-not-open.png logs/11-tampered-does-not-open.png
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
