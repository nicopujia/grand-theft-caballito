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
python3 -c "import re;s=open('index.html').read();m=re.search(r'<script type=\"module\">(.*?)</script>',s,re.S);open('/tmp/claude-1001/-home-nico/2786f01c-4480-46af-b60d-fa5785a36929/scratchpad/all.mjs','w').write(m.group(1).replace('<\\\\/script','</script'))" && node --check /tmp/claude-1001/-home-nico/2786f01c-4480-46af-b60d-fa5785a36929/scratchpad/all.mjs && echo "syntax ok"
ls -la index.html city.json buildings.bin
