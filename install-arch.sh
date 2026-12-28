#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_DIR="$HOME/.local/share/uwu-engine"
BIN_DIR="$HOME/.local/bin"
DESKTOP_DIR="$HOME/.local/share/applications"
ICON_DIR="$HOME/.local/share/icons/hicolor/scalable/apps"

echo "Installing UwU Engine v16.0 for current user..."
mkdir -p "$APP_DIR" "$BIN_DIR" "$DESKTOP_DIR" "$ICON_DIR"

cp -r "$ROOT_DIR/src" "$ROOT_DIR/assets" "$ROOT_DIR/AI_GUIDE.md" "$ROOT_DIR/uwu_cli.py" "$APP_DIR/"
mkdir -p "$APP_DIR/games"
cp -rn "$ROOT_DIR/games/"* "$APP_DIR/games/" 2>/dev/null || true

cat > "$BIN_DIR/uwu-engine" << EOF
#!/usr/bin/env sh
exec python3 "$APP_DIR/src/desktop/app.py" "\$@"
EOF
chmod +x "$BIN_DIR/uwu-engine"

cat > "$BIN_DIR/uwu-cli" << EOF
#!/usr/bin/env sh
exec python3 "$APP_DIR/uwu_cli.py" "\$@"
EOF
chmod +x "$BIN_DIR/uwu-cli"

cp "$ROOT_DIR/assets/uwu-icon.svg" "$ICON_DIR/uwu-engine.svg"
sed "s|Exec=uwu-engine|Exec=$BIN_DIR/uwu-engine|" "$ROOT_DIR/packaging/arch/uwu-engine.desktop" > "$DESKTOP_DIR/uwu-engine.desktop"
update-desktop-database "$DESKTOP_DIR" 2>/dev/null || true

echo "Done! Launch 'uwu-engine' from your app menu or run: $BIN_DIR/uwu-engine"

