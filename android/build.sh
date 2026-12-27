#!/bin/bash
# Builds the My Journal Android app (APK) from the shared screens in renderer/ plus the Java helper.
# Needs: Ubuntu packages android-sdk (aapt2, zipalign, apksigner), dalvik-exchange, openjdk-17,
# and android.jar (API 34) at $ANDROID_JAR. Signing keystore: $KEYSTORE (password in $KS_PASS).
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT=$PWD
OUT=$ROOT/dist-android
ANDROID_JAR=${ANDROID_JAR:-/tmp/andk/android-34.jar}
KEYSTORE=${KEYSTORE:-/mnt/project-files/journal-app/android-signing/myjournal.jks}
KS_PASS=${KS_PASS:?set KS_PASS}
VERSION=$(node -p "require('./package.json').version")
rm -rf "$OUT/work"; mkdir -p "$OUT/work"
W=$OUT/work

# 1. the screens (same as the PC app) + phone helpers
mkdir -p "$W/assets/www"
cp -r renderer/. "$W/assets/www/"
npx esbuild android/web/libs-entry.js --bundle --format=iife --platform=browser --target=chrome90 --minify --log-level=warning --outfile="$W/assets/www/js/libs.js"
cp android/web/android-api.js "$W/assets/www/js/android-api.js"
python3 - "$W/assets/www/index.html" <<'PY'
import sys
p=sys.argv[1]; s=open(p).read()
s=s.replace('<script src="js/shared/prompts.js"></script>',
  '<script src="js/libs.js"></script>\n  <script src="js/shared/prompts.js"></script>\n  <script src="js/shared/sync-core.js"></script>\n  <script src="js/android-api.js"></script>',1)
s=s.replace(" journal:", "")
open(p,'w').write(s)
PY
grep -q 'android-api.js' "$W/assets/www/index.html"

# 2. resources + manifest
sed "s/android:versionName=\"[^\"]*\"/android:versionName=\"$VERSION\"/" android/AndroidManifest.xml > "$W/AndroidManifest.xml"
aapt2 compile --dir android/res -o "$W/res.zip"
aapt2 link -o "$W/base.apk" -I "$ANDROID_JAR" --manifest "$W/AndroidManifest.xml" -A "$W/assets" --java "$W/gen" "$W/res.zip" --auto-add-overlay

# 3. Java -> dex
mkdir -p "$W/classes"
javac -proc:none -source 8 -target 8 -nowarn -bootclasspath "$ANDROID_JAR" -d "$W/classes" $(find android/java "$W/gen" -name '*.java') 2>&1 | grep -v "warning: \[options\]" || true
ls "$W/classes/com/myjournal/app/MainActivity.class" >/dev/null
dalvik-exchange --dex --min-sdk-version=26 --output="$W/classes.dex" "$W/classes"
cp "$W/base.apk" "$W/unsigned.apk"
(cd "$W" && zip -q -j unsigned.apk classes.dex)

# 4. align + sign
zipalign -p -f 4 "$W/unsigned.apk" "$W/aligned.apk"
apksigner sign --ks "$KEYSTORE" --ks-pass env:KS_PASS --key-pass env:KS_PASS --out "$OUT/MyJournal-$VERSION.apk" "$W/aligned.apk"
apksigner verify --print-certs "$OUT/MyJournal-$VERSION.apk" | head -3
echo "Built $OUT/MyJournal-$VERSION.apk"
