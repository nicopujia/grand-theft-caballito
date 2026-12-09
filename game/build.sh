#!/bin/bash
set -e
cd "$(dirname "$0")"
python3 - <<'PY'
t=open('src/template.html').read()
js='\n'.join(open('src/'+f).read() for f in ['world.js','facades.js','cars.js','people.js','entities.js','missions.js','main.js'])
js=js.replace('</script','<\\/script')
open('index.html','w').write(t.replace('/*__GAME__*/', js))
PY
for f in src/world.js src/entities.js src/main.js; do node --check "$f" 2>&1 | head -5 || true; done
# Syntax-check the combined game script in a temporary file.
TMP=$(mktemp --suffix=.mjs); trap 'rm -f "$TMP"' EXIT
python3 - "$TMP" <<'PY'
import re, sys
page = open('index.html').read()
script = re.search(r'<script type="module">(.*?)</script>', page, re.S).group(1)
open(sys.argv[1], 'w').write(script.replace('<\\/script', '</script'))
PY
node --check "$TMP" && echo "syntax ok"
ls -la index.html city.json buildings.bin
