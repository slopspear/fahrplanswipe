#!/bin/sh
# Testen, Version aus dem Inhalt ableiten, ZIP bauen
set -e
cd "$(dirname "$0")"
node test.js
cp LICENSE site/LICENSE.txt
version=$(cd site && find . -type f ! -name sw.js | LC_ALL=C sort | xargs sha256sum | sha256sum | cut -c1-12)
sed -i "s/^const VERSION = '[^']*'/const VERSION = '$version'/" site/sw.js
rm -f fahrplan-swipe-pwa.zip
(cd site && python3 -m zipfile -c ../fahrplan-swipe-pwa.zip *)
echo "Version $version"
