#!/bin/bash
# Build the standalone page and publish it to https://caballito.pujia.ar (served by Caddy from ~/services/grand-theft-caballito/public).
set -e
cd "$(dirname "$0")"
./build.sh >/dev/null
OUT=dist; rm -rf $OUT; mkdir -p $OUT
python3 - <<'PY'
page = open('index.html').read()
i = page.index('<div id="stage">')
head, body = page[:i], page[i:]
open('dist/index.html', 'w').write(f'''<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="description" content="Caballito, Buenos Aires, cuadra por cuadra: manejá, afanate autos y escapale a la cana en el barrio real.">
<meta property="og:title" content="Grand Theft Caballito">
<meta property="og:description" content="El barrio de verdad, cuadra por cuadra. Elegí tu personaje y salí a dar vueltas por Caballito.">
<link rel="icon" href="data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 100 100%22><text y=%22.9em%22 font-size=%2290%22>🐎</text></svg>">
{head}</head>
<body>
{body}</body>
</html>
''')
PY
cp city.json $OUT/; base64 -w0 buildings.bin > $OUT/buildings.txt; cp -r assets $OUT/
SITE="$HOME/services/grand-theft-caballito/public"
rsync -a --delete $OUT/ "$SITE/"
echo "deployed $(du -sh "$SITE" | cut -f1)"
