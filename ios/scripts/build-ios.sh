#!/usr/bin/env bash
# Builds two UNSIGNED IPAs into ios/build/out: PhoneDeck.ipa (host app) and PhoneDeckRunner.ipa (patched WebDriverAgent).
set -euo pipefail
cd "$(dirname "$0")/.."
WDA_SHA="30aac069ecf7891fe1673482d3e962b181e714b5"   # appium/WebDriverAgent, pinned
OUT="$PWD/build/out"; rm -rf build; mkdir -p "$OUT"

VERSION="${VERSION:-v0.0.0}"; VERSION="${VERSION#v}"   # stamped into the IPA so SideStore's source version matches the file

pack() { # pack <path/to/X.app> <out.ipa>
  local pl="$1/Info.plist"
  /usr/libexec/PlistBuddy -c "Set :CFBundleShortVersionString $VERSION" "$pl"
  /usr/libexec/PlistBuddy -c "Set :CFBundleVersion $VERSION" "$pl"
  local d; d="$(mktemp -d)"; mkdir "$d/Payload"; cp -R "$1" "$d/Payload/"
  (cd "$d" && zip -qry "$2" Payload); rm -rf "$d"
}

echo "::group::Host app"
xcodegen generate
xcodebuild -project PhoneDeck.xcodeproj -scheme PhoneDeck -sdk iphoneos -configuration Release \
  -derivedDataPath build/host CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY="" build
pack build/host/Build/Products/Release-iphoneos/PhoneDeck.app "$OUT/PhoneDeck.ipa"
echo "::endgroup::"

echo "::group::WebDriverAgent runner"
git clone -q https://github.com/appium/WebDriverAgent.git build/wda
git -C build/wda checkout -q "$WDA_SHA"
git -C build/wda apply --check "$PWD/patches/phonedeck-token.patch"   # fails loudly if WDA drifted
git -C build/wda apply "$PWD/patches/phonedeck-token.patch"
git -C build/wda apply --check "$PWD/patches/phonedeck-touch.patch"
git -C build/wda apply "$PWD/patches/phonedeck-touch.patch"
xcodebuild build-for-testing -project build/wda/WebDriverAgent.xcodeproj -scheme WebDriverAgentRunner \
  -destination 'generic/platform=iOS' -configuration Release -derivedDataPath build/wdadd \
  CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY=""
APP="$(find build/wdadd/Build/Products -maxdepth 2 -name 'WebDriverAgentRunner-Runner.app' | head -1)"
[ -n "$APP" ] || { echo "runner .app not found"; exit 1; }
pack "$APP" "$OUT/PhoneDeckRunner.ipa"
echo "::endgroup::"
ls -la "$OUT"
for f in "$OUT"/*.ipa; do unzip -l "$f" | grep -q 'Payload/.*\.app/' || { echo "bad ipa $f"; exit 1; }; done
