#!/bin/bash
set -eu
cd "$(dirname "$0")"
export MACOSX_DEPLOYMENT_TARGET=13.0
npm test
npm run build
go test ./...
app="${BUILD_DIR:-build}/PlanBuoy Preview 0.9.2.app/Contents"
mkdir -p "$app/MacOS" "$app/Resources"
cp assets/PlanBuoy.icns assets/tray.png "$app/Resources/"
cat > "$app/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleName</key><string>PlanBuoy Preview 0.9.2</string>
<key>CFBundleDisplayName</key><string>PlanBuoy Preview 0.9.2</string>
<key>CFBundleExecutable</key><string>PlanBuoy</string>
<key>CFBundleIdentifier</key><string>app.planbuoy.preview.mac092</string>
<key>CFBundleShortVersionString</key><string>0.9.2</string>
<key>CFBundleVersion</key><string>23</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleIconFile</key><string>PlanBuoy.icns</string>
<key>NSHighResolutionCapable</key><true/>
<key>LSMinimumSystemVersion</key><string>13.0</string>
<key>NSPrincipalClass</key><string>NSApplication</string>
</dict></plist>
PLIST
go build -tags production -trimpath -ldflags="-s -w -extldflags=-mmacosx-version-min=13.0" -o "$app/MacOS/PlanBuoy" .
codesign --force --sign - --timestamp=none "${app%/Contents}"
codesign --verify --strict "${app%/Contents}"
