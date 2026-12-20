#!/bin/sh
# Still images for the README and the share card, from the sample valley.
# Needs the dev server (python3 tools/serve.py) and Google Chrome.
#   sh tools/shots.sh
set -e
cd "$(dirname "$0")/.."
CHROME="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
BASE="${BASE:-http://127.0.0.1:9143/tools/shots.html}"
mkdir -p docs/img
snap() { # out w h query
  "$CHROME" --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 \
    --virtual-time-budget=8000 --window-size="$2,$3" --screenshot="$1" "$BASE?$4" >/dev/null 2>&1
  echo "$1"
}
snap docs/img/valley-plate.png 1024 640 "shot=valley&theme=plate"
snap docs/img/valley-alpen.png 1024 640 "shot=valley&theme=alpen"
snap docs/img/strata-plate.png 556 760 "shot=strata&theme=plate"
snap docs/img/strata-alpen.png 556 760 "shot=strata&theme=alpen"
snap docs/og.png 1200 630 "shot=og&theme=plate"
# the six other views, at noon in Field Plate, and the diorama in Alpenglow too
for v in diorama side engraving trails survey glyphs; do snap "docs/img/view-$v.png" 1024 640 "shot=view&view=$v&theme=plate"; done
snap docs/img/view-diorama-alpen.png 1024 640 "shot=view&view=diorama&theme=alpen"
# the icon, as a PNG for home screens
"$CHROME" --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 \
  --window-size=180,180 --screenshot=docs/apple-touch-icon.png "http://127.0.0.1:9143/tools/icon.html" >/dev/null 2>&1
echo docs/apple-touch-icon.png
