# Grand Theft Caballito

A drivable 3D Caballito (Buenos Aires) in the browser. Live at https://caballito.pujia.ar

- `data-pipeline/build.py` turns the city's Tejido Urbano buildings (download `tejido.zip` from data.buenosaires.gob.ar into `data-pipeline/tejido/`) plus the OpenStreetMap extracts in this folder into `game/city.json` and `game/buildings.bin`. Run with `uv run --with pyshp --with shapely --with numpy python3 build.py` from `data-pipeline/` after pointing its output paths at `../game/`.
- `game/src/*.js` is the game (three.js r170, no build tooling). `game/build.sh` inlines it into `index.html`.
- `game/deploy.sh` builds and copies the site to `~/services/grand-theft-caballito/public` (Caddy block `caballito.pujia.ar` in the Caddyfile).

## Credits

- Streets, parks, and other map features: © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, available under the Open Database License.
- Building footprints and heights: Tejido Urbano, from [Buenos Aires Data](https://data.buenosaires.gob.ar).
- Textures and skies: [Poly Haven](https://polyhaven.com) and [ambientCG](https://ambientcg.com), CC0.
- Scanned people and animations: [Mesh2Motion](https://mesh2motion.org), CC0.
- The playable characters are parodies. Their bodies are unrelated scans, not likenesses.
