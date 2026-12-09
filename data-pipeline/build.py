import json, math, struct, random, glob
import shapefile
from shapely.geometry import shape, Polygon, LineString, Point, MultiPolygon
from shapely.ops import unary_union
from shapely.prepared import prep
from shapely import affinity

LAT0, LON0 = -34.6166, -58.4447
KX = math.cos(math.radians(LAT0)) * 111320.0
KY = 110574.0
def P(lon, lat): return ((lon - LON0) * KX, (lat - LAT0) * KY)   # x east, y north (meters)

cab = [f for f in json.load(open('barrios.geojson'))['features'] if f['properties']['nombre'] == 'Caballito'][0]
cab_ll = shape(cab['geometry'])
cab_m = Polygon([P(*c) for c in cab_ll.exterior.coords])
AREA = cab_m.buffer(180, join_style=2)
AREA_P = prep(AREA)
minx, miny, maxx, maxy = AREA.bounds
print('area bounds m', [round(v) for v in AREA.bounds], 'caballito km2', round(cab_m.area / 1e6, 2))
lon_min, lat_min = minx / KX + LON0, miny / KY + LAT0
lon_max, lat_max = maxx / KX + LON0, maxy / KY + LAT0

# ---------------- buildings (city photogrammetry) ----------------
r = shapefile.Reader('tejido/tejido/tejido.shp')
blds = []
for i, sr in enumerate(r.iterShapeRecords()):
    s = sr.shape
    bx = s.bbox
    if bx[2] < lon_min or bx[0] > lon_max or bx[3] < lat_min or bx[1] > lat_max: continue
    alt = sr.record['altura'] or 0
    if alt < 1.5: continue
    parts = list(s.parts) + [len(s.points)]
    ring = [P(*p) for p in s.points[parts[0]:parts[1]]]
    if len(ring) < 4: continue
    poly = Polygon(ring)
    if not poly.is_valid: poly = poly.buffer(0)
    if poly.is_empty or poly.area < 4: continue
    if not AREA_P.contains(poly.representative_point()): continue
    if poly.geom_type == 'MultiPolygon': poly = max(poly.geoms, key=lambda g: g.area)
    poly = poly.simplify(0.25, preserve_topology=True)
    if poly.area < 4: continue
    blds.append((poly, alt, sr.record['smp'], sr.record['tipo']))
print('buildings', len(blds), 'max h', max(b[1] for b in blds))

# ---------------- OSM ----------------
roads = json.load(open('roads.json'))['elements']
misc = json.load(open('misc.json'))['elements']
DRIVE = {'motorway':0,'motorway_link':0,'primary':1,'primary_link':1,'secondary':2,'secondary_link':2,'tertiary':3,'tertiary_link':3,'residential':4,'living_street':4,'unclassified':4,'service':5,'busway':2}
WIDTH = {0:16,1:20,2:15,3:11,4:8.5,5:5}
names, name_idx = [], {}
def nid(n):
    if n not in name_idx: name_idx[n] = len(names); names.append(n)
    return name_idx[n]
road_out, road_polys, graph_ways = [], [], []
for e in roads:
    if e['type'] != 'way': continue
    t = e.get('tags', {}); hw = t.get('highway')
    if hw not in DRIVE: continue
    if t.get('access') in ('private', 'no') and hw == 'service': continue
    if t.get('tunnel') == 'yes' or t.get('layer', '0').startswith('-'): continue
    cls = DRIVE[hw]
    pts = [P(g['lon'], g['lat']) for g in e['geometry']]
    ls = LineString(pts)
    if not AREA.buffer(60).intersects(ls): continue
    w = WIDTH[cls]
    lanes = t.get('lanes')
    try:
        if lanes and cls <= 3: w = max(w * 0.6, min(int(lanes) * 3.4, 26))
    except ValueError: pass
    if t.get('width'):
        try: w = float(t['width'].split()[0])
        except ValueError: pass
    ow = 1 if t.get('oneway') in ('yes', '1', 'true') or t.get('junction') == 'roundabout' else (-1 if t.get('oneway') == '-1' else 0)
    if hw == 'motorway': ow = ow or 1
    name = t.get('name', '')
    road_out.append(dict(c=cls, w=round(w, 1), o=ow, n=nid(name), p=[(round(x, 1), round(y, 1)) for x, y in pts], id=e['nodes']))
    road_polys.append(ls.buffer(w / 2, cap_style=2, join_style=1))
print('roads', len(road_out))

roads_union = unary_union(road_polys + [LineString(r['p']).buffer(r['w'] / 2 + 0.01, cap_style=1) for r in road_out])
blocks = AREA.buffer(60).difference(roads_union)
blocks = [g for g in (blocks.geoms if hasattr(blocks, 'geoms') else [blocks]) if g.area > 150]
blocks = [g.simplify(0.4) for g in blocks]
print('blocks', len(blocks))

# rails / tram
rails = []
for e in roads:
    if e['type'] != 'way': continue
    t = e.get('tags', {})
    rw = t.get('railway')
    if rw in ('rail', 'tram') and t.get('tunnel') != 'yes':
        pts = [P(g['lon'], g['lat']) for g in e['geometry']]
        if AREA.buffer(300).intersects(LineString(pts)):
            rails.append(dict(k=0 if rw == 'rail' else 1, p=[(round(x, 1), round(y, 1)) for x, y in pts]))
print('rails', len(rails))

signals = [P(e['lon'], e['lat']) for e in roads if e['type'] == 'node' and e.get('tags', {}).get('highway') == 'traffic_signals']
signals = [(round(x, 1), round(y, 1)) for x, y in signals if AREA.contains(Point(x, y))]

# green / water areas
def way_poly(e):
    if e['type'] == 'way':
        g = e.get('geometry') or []
        if len(g) < 4 or g[0] != g[-1]: return None
        return Polygon([P(p['lon'], p['lat']) for p in g])
    if e['type'] == 'relation':
        outers = [m for m in e.get('members', []) if m.get('role') == 'outer' and m.get('geometry')]
        lines = [LineString([P(p['lon'], p['lat']) for p in m['geometry']]) for m in outers]
        from shapely.ops import polygonize
        ps = list(polygonize(unary_union(lines)))
        return unary_union(ps) if ps else None
GREEN = {'park': 0, 'garden': 0, 'grass': 0, 'recreation_ground': 0, 'dog_park': 1, 'playground': 1, 'pitch': 2, 'stadium': 2, 'track': 3, 'swimming_pool': 4, 'water': 4}
areas, labels, park_polys = [], [], []
for e in misc:
    t = e.get('tags', {})
    k = t.get('leisure') or t.get('landuse') or t.get('natural')
    if k not in GREEN: continue
    pg = way_poly(e)
    if pg is None or pg.is_empty: continue
    if not pg.is_valid: pg = pg.buffer(0)
    pg = pg.intersection(AREA.buffer(60))
    for g in (pg.geoms if hasattr(pg, 'geoms') else [pg]):
        if g.geom_type != 'Polygon' or g.area < 20: continue
        g = g.simplify(0.4)
        areas.append(dict(k=GREEN[k], p=[(round(x, 1), round(y, 1)) for x, y in g.exterior.coords[:-1]], h=[[(round(x, 1), round(y, 1)) for x, y in i.coords[:-1]] for i in g.interiors]))
        if GREEN[k] == 0: park_polys.append(g)
    if t.get('name') and k in ('park', 'stadium', 'garden') and pg.area > 3000:
        c = pg.representative_point(); labels.append(dict(t=t['name'], x=round(c.x), y=round(c.y), k='park'))
print('areas', len(areas))

for e in misc:
    t = e.get('tags', {})
    if e['type'] == 'node' and (t.get('railway') == 'station' or t.get('public_transport') == 'station') and t.get('name'):
        x, y = P(e['lon'], e['lat'])
        if AREA.contains(Point(x, y)): labels.append(dict(t=t['name'], x=round(x), y=round(y), k='station'))
seen = set(); labels = [l for l in labels if not (l['t'] in seen or seen.add(l['t']))]
print('labels', [l['t'] for l in labels])

# trees: mapped trees + street trees + park trees
random.seed(4)
bld_union = prep(unary_union([b[0].buffer(0.8) for b in blds]))
trees = [P(e['lon'], e['lat']) for e in misc if e['type'] == 'node' and e.get('tags', {}).get('natural') == 'tree']
road_p = prep(roads_union)
for r_ in road_out:
    if r_['c'] < 3 or r_['c'] == 5: pass
    ls = LineString(r_['p'])
    off = r_['w'] / 2 + 1.3
    for side in (-1, 1):
        try: ol = ls.offset_curve(side * off)
        except Exception: continue
        if ol.is_empty or ol.geom_type != 'LineString': continue
        d = random.uniform(3, 8)
        while d < ol.length - 4:
            pt = ol.interpolate(d)
            if random.random() < 0.82 and not road_p.contains(pt) and not bld_union.contains(pt) and AREA.contains(pt):
                trees.append((pt.x, pt.y))
            d += random.uniform(7, 11)
for g in park_polys:
    n = int(g.area / 140)
    gp = prep(g.buffer(-2))
    bx = g.bounds
    for _ in range(n * 3):
        if n <= 0: break
        pt = Point(random.uniform(bx[0], bx[2]), random.uniform(bx[1], bx[3]))
        if gp.contains(pt) and not road_p.contains(pt):
            trees.append((pt.x, pt.y)); n -= 1
trees = [(round(x, 1), round(y, 1)) for x, y in trees]
print('trees', len(trees))

# ---------------- edge flags ----------------
import numpy as np, shapely
from shapely import STRtree
E_a, E_b, E_bi = [], [], []
rings = []
for bi,(poly, alt, smp, tipo) in enumerate(blds):
    ring = list(poly.exterior.coords)[:-1]
    if not poly.exterior.is_ccw: ring = ring[::-1]
    rings.append(ring)
    for i in range(len(ring)):
        E_a.append(ring[i]); E_b.append(ring[(i+1)%len(ring)]); E_bi.append(bi)
E_a=np.array(E_a); E_b=np.array(E_b); E_bi=np.array(E_bi)
lines = shapely.linestrings(np.stack([E_a,E_b],1))
tree = STRtree(lines)
L, R = tree.query(lines, predicate='dwithin', distance=0.35)
m = E_bi[L]!=E_bi[R]
smps = np.array([b[2] for b in blds]); m &= smps[E_bi[L]]!=smps[E_bi[R]]
L,R=L[m],R[m]
d1=E_b[L]-E_a[L]; d2=E_b[R]-E_a[R]
n1=np.linalg.norm(d1,axis=1)+1e-9; n2=np.linalg.norm(d2,axis=1)+1e-9
par=np.abs((d1[:,0]*d2[:,1]-d1[:,1]*d2[:,0])/(n1*n2))<0.12
L,R=L[par],R[par]
u=(d1[par]/n1[par][:,None])
t0=np.einsum('ij,ij->i',E_a[R]-E_a[L],u); t1=np.einsum('ij,ij->i',E_b[R]-E_a[L],u)
lo=np.maximum(np.minimum(t0,t1),0); hi=np.minimum(np.maximum(t0,t1),n1[L])
ov=(hi-lo)>1.0
party=np.zeros(len(E_bi),bool); party[L[ov]]=True
print('party walls', party.sum(), 'of', len(E_bi))
# storefronts: edges facing avenues
av=[r for r in road_out if r['c']<=3]
segs=[];segw=[]
for r in av:
    for i in range(len(r['p'])-1): segs.append((r['p'][i],r['p'][i+1])); segw.append(r['w'])
segs=np.array(segs); segw=np.array(segw)
slines=shapely.linestrings(segs)
stree=STRtree(slines)
mid=(E_a+E_b)/2
pts=shapely.points(mid)
idx_e, idx_s = stree.query_nearest(pts, max_distance=22, return_distance=False, all_matches=False)
dist=shapely.distance(pts[idx_e], slines[idx_s])
sd=segs[idx_s,1]-segs[idx_s,0]; ed=E_b[idx_e]-E_a[idx_e]
cr=np.abs((sd[:,0]*ed[:,1]-sd[:,1]*ed[:,0])/(np.linalg.norm(sd,axis=1)*np.linalg.norm(ed,axis=1)+1e-9))
ok=(dist<segw[idx_s]/2+6.5)&(cr<0.35)&(np.linalg.norm(ed,axis=1)>2.5)
shop=np.zeros(len(E_bi),bool); shop[idx_e[ok]]=True
heights=np.array([b[1] for b in blds]); shop &= heights[E_bi]>=3.5
print('storefront edges', shop.sum())
# ---------------- real shop signs: cast a ray from the street to each named POI, hit the facade ----------------
SKIP_AM = {'bicycle_rental','bench','waste_basket','parking','bicycle_parking','vending_machine','atm','telephone','recycling','drinking_water','parking_entrance','motorcycle_parking','charging_station','toilets','shelter','post_box','clock','fountain','taxi','car_sharing','grave_yard','hunting_stand','compressed_air','water_point','loading_dock','bbq'}
drive_segs=[];drive_w=[]
for r in road_out:
    for i in range(len(r['p'])-1): drive_segs.append((r['p'][i],r['p'][i+1])); drive_w.append(r['w'])
drive_segs=np.array(drive_segs); drive_w=np.array(drive_w); dlines=shapely.linestrings(drive_segs); dtree=STRtree(dlines)
signs=[]; used_edges={}
for e in misc:
    if e['type']!='node': continue
    t=e.get('tags',{}); name=t.get('name')
    if not name or not ('shop' in t or ('amenity' in t and t['amenity'] not in SKIP_AM)): continue
    px,py=P(e['lon'],e['lat'])
    if not AREA.contains(Point(px,py)): continue
    pt=shapely.points([px,py])
    si=dtree.nearest(pt)
    seg=dlines[si]; q=shapely.line_interpolate_point(seg, shapely.line_locate_point(seg, pt))
    sx,sy=shapely.get_x(q),shapely.get_y(q)
    dx,dy=px-sx,py-sy; L=math.hypot(dx,dy)
    if L<0.5 or L>45: continue
    ux,uy=dx/L,dy/L
    ray=LineString([(sx,sy),(px+ux*10,py+uy*10)])
    cand=tree.query(ray)
    best=None;bd=1e9
    for ci in cand:
        ip=lines[ci].intersection(ray)
        if ip.is_empty or ip.geom_type!='Point': continue
        d=math.hypot(ip.x-sx,ip.y-sy)
        if d<drive_w[si]/2-0.5: continue
        if d<bd: bd=d;best=(ci,ip.x,ip.y)
    if not best: continue
    ci,hx,hy=best
    ea,eb=E_a[ci],E_b[ci]; ex,ey=eb-ea; el=math.hypot(ex,ey)
    if el<1.5: continue
    ex,ey=ex/el,ey/el
    # keep signs on one facade from overlapping: slide along the edge
    n=used_edges.get(ci,0); used_edges[ci]=n+1
    off=(n+1)//2*3.6*(1 if n%2 else -1)
    hx+=ex*off; hy+=ey*off
    w=min(6.5,max(2.2,len(name)*0.30+0.8))
    cat=t.get('shop') and 'shop:'+t['shop'] or 'amenity:'+t['amenity']
    signs.append(dict(x=round(hx-ux*0.14,2),y=round(hy-uy*0.14,2),a=round(math.atan2(-ux,-uy),3),w=round(w,1),t=name[:34],k=cat,b=t.get('brand','')))
    if heights[E_bi[ci]]>=3.5: shop[ci]=True
print('signs',len(signs))
flags=(party.astype(np.uint8))|(shop.astype(np.uint8)<<1)

# ---------------- street furniture and landmarks ----------------
extra=json.load(open('extra.json'))['elements']
def inA(x,y): return AREA.contains(Point(x,y))
stations=[(P(e['lon'],e['lat']),e['tags'].get('name','')) for e in misc if e['type']=='node' and e.get('tags',{}).get('railway')=='station' and e['tags'].get('station')!='train' and e['tags'].get('name')!='Caballito']
LINE={'Primera Junta':'A','Acoyte':'A','Río de Janeiro':'A','Castro Barros':'A','Puan':'A','Carabobo':'A','Loria':'A','Avenida La Plata':'E','José María Moreno':'E','Emilio Mitre':'E','Medalla Milagrosa':'E','Boedo':'E','Ángel Gallardo':'B','Medrano':'B','Malabia':'B'}
props=dict(subte=[],stop=[],bench=[],recycle=[],basket=[],ecobici=[],statue=[])
for e in extra:
    t=e['tags']; x,y=P(e['lon'],e['lat'])
    if not inA(x,y): continue
    X,Y=round(x,1),round(y,1)
    if t.get('railway')=='subway_entrance':
        nm=min(stations,key=lambda s:math.hypot(s[0][0]-x,s[0][1]-y)) if stations else None
        name=nm[1] if nm and math.hypot(nm[0][0]-x,nm[0][1]-y)<350 else ''
        props['subte'].append([X,Y,name,LINE.get(name,'A')])
    elif t.get('highway')=='bus_stop': props['stop'].append([X,Y])
    elif t.get('amenity')=='bench': props['bench'].append([X,Y])
    elif t.get('amenity')=='recycling': props['recycle'].append([X,Y])
    elif t.get('amenity')=='waste_basket': props['basket'].append([X,Y])
    elif t.get('amenity')=='bicycle_rental': props['ecobici'].append([X,Y])
    elif t.get('tourism')=='artwork' and t.get('artwork_type') in ('statue','sculpture') or (t.get('historic') in ('memorial','monument') and t.get('memorial') in (None,'statue','bust') and 'Placa' not in t.get('name','')):
        nm=t.get('name','')
        kind='caballito' if nm=='El Caballito' else 'cid' if 'Cid' in nm else 'bust' if t.get('memorial')=='bust' else 'statue'
        props['statue'].append([X,Y,nm,kind])
# snap furniture to the nearest road so it faces the street
for k in ('subte','stop','bench','recycle','basket','ecobici'):
    for it in props[k]:
        pt=shapely.points([it[0],it[1]]); si=dtree.nearest(pt); seg=drive_segs[si]
        d=seg[1]-seg[0]; it.append(round(math.atan2(d[0],d[1]),3))
print({k:len(v) for k,v in props.items()})

# ---------------- write ----------------
# buildings binary: [nverts u16][height dm u16][kind u8 pad u8] then verts int16 dm
buf = bytearray()
k=0
for bi,(poly, alt, smp, tipo) in enumerate(blds):
    ring = rings[bi]; n=len(ring)
    f = flags[k:k+n]; k+=n
    buf += struct.pack('<HHH', n, min(int(alt * 10), 65000), 0)
    for x, y in ring: buf += struct.pack('<hh', int(round(x * 10)), int(round(y * 10)))
    fb = bytes(f.tolist()) + (b'\0' if n % 2 else b'')
    buf += fb
open('../game/buildings.bin', 'wb').write(buf)
blk = [[(round(x, 1), round(y, 1)) for x, y in g.exterior.coords[:-1]] for g in blocks if g.geom_type == 'Polygon']
hol = [[[(round(x, 1), round(y, 1)) for x, y in i.coords[:-1]] for i in g.interiors] for g in blocks if g.geom_type == 'Polygon']
bound = [(round(x, 1), round(y, 1)) for x, y in cab_m.exterior.coords[:-1]]
barrios=[]
for f in json.load(open('barrios.geojson'))['features']:
    g=shape(f['geometry'])
    gs = g.geoms if hasattr(g,'geoms') else [g]
    for gg in gs:
        pm=Polygon([P(*c) for c in gg.exterior.coords])
        if pm.intersects(AREA.buffer(400)): barrios.append(dict(n=f['properties']['nombre'],p=[(round(x),round(y)) for x,y in pm.simplify(3).exterior.coords[:-1]]))
print('barrios', [b['n'] for b in barrios])
city = dict(signs=signs, props=props, barrios=barrios, origin=[LAT0, LON0], bounds=[round(v) for v in AREA.bounds], caballito=bound, names=names,
            roads=road_out, blocks=blk, blockHoles=hol, rails=rails, areas=areas, signals=signals, trees=trees, labels=labels)
json.dump(city, open('../game/city.json', 'w'), separators=(',', ':'))
import os
print('bin', len(buf) // 1024, 'KB  json', os.path.getsize('../game/city.json') // 1024, 'KB')
