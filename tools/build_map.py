#!/usr/bin/env python3
"""창동 거리 지도 데이터 생성기.

입력:  tools/osm_raw.json  (OpenStreetMap API 0.6 map.json, ODbL)
출력:  data/changdong.json

- 도로, 구역(상상길 등), 거점은 OpenStreetMap 실제 데이터다.
- 건물은 OSM에 거의 없어서, 실제 도로를 따라 임시 건물을 자동 배치한다.
  (나중에 정부 건물 데이터로 교체할 자리)

실행:  python3 tools/build_map.py
"""
import json
import math
import os
import random

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "osm_raw.json")
OUT = os.path.join(HERE, "..", "data", "changdong.json")

LAT0, LON0 = 35.2064, 128.5758          # 원점: 창동 상상길
MX = math.cos(math.radians(LAT0)) * 111320.0
MZ = 110950.0

# 걸어 다닐 수 있는 범위 (미터, x=동쪽, z=남쪽)
BOUNDS = dict(minX=-340.0, maxX=332.0, minZ=-284.0, maxZ=262.0)
ROAD_PAD = 60.0

HALF_BY_TYPE = {"primary": 10.0, "secondary": 7.0, "tertiary": 5.0,
                "residential": 3.5, "service": 2.5}
HALF_BY_NAME = {"동서북10길": 3.6, "문화의길": 5.0, "불종거리로": 6.0}
MAIN_STREETS = ["동서북10길", "창동거리길", "문화의길", "불종거리로"]

random.seed(20261207)


def proj(lat, lon):
    return ((lon - LON0) * MX, -(lat - LAT0) * MZ)


def clip_segment(p, q, r):
    """Liang–Barsky: 선분을 사각형 r=(minX,minZ,maxX,maxZ)로 자른다."""
    x0, z0 = p
    x1, z1 = q
    dx, dz = x1 - x0, z1 - z0
    t0, t1 = 0.0, 1.0
    for pp, qq in ((-dx, x0 - r[0]), (dx, r[2] - x0), (-dz, z0 - r[1]), (dz, r[3] - z0)):
        if pp == 0:
            if qq < 0:
                return None
        else:
            t = qq / pp
            if pp < 0:
                if t > t1:
                    return None
                t0 = max(t0, t)
            else:
                if t < t0:
                    return None
                t1 = min(t1, t)
    return ((x0 + t0 * dx, z0 + t0 * dz), (x0 + t1 * dx, z0 + t1 * dz))


def clip_polyline(pts, r):
    out, cur = [], []
    for i in range(len(pts) - 1):
        c = clip_segment(pts[i], pts[i + 1], r)
        if c is None:
            if len(cur) > 1:
                out.append(cur)
            cur = []
            continue
        a, b = c
        if cur and math.dist(cur[-1], a) < 1e-6:
            cur.append(b)
        else:
            if len(cur) > 1:
                out.append(cur)
            cur = [a, b]
    if len(cur) > 1:
        out.append(cur)
    return out


def seg_dist(px, pz, a, b):
    ax, az = a
    bx, bz = b
    dx, dz = bx - ax, bz - az
    l2 = dx * dx + dz * dz
    t = 0.0 if l2 == 0 else max(0.0, min(1.0, ((px - ax) * dx + (pz - az) * dz) / l2))
    return math.hypot(px - (ax + t * dx), pz - (az + t * dz))


def nearest_on_polyline(pts, p):
    best = (1e18, None, 0.0)
    for i in range(len(pts) - 1):
        ax, az = pts[i]
        bx, bz = pts[i + 1]
        dx, dz = bx - ax, bz - az
        l2 = dx * dx + dz * dz
        t = 0.0 if l2 == 0 else max(0.0, min(1.0, ((p[0] - ax) * dx + (p[1] - az) * dz) / l2))
        q = (ax + t * dx, az + t * dz)
        d = math.dist(p, q)
        if d < best[0]:
            best = (d, q, math.atan2(dz, dx))
    return best


def point_in_poly(p, poly):
    x, z = p
    inside = False
    j = len(poly) - 1
    for i in range(len(poly)):
        xi, zi = poly[i]
        xj, zj = poly[j]
        if (zi > z) != (zj > z) and x < (xj - xi) * (z - zi) / (zj - zi) + xi:
            inside = not inside
        j = i
    return inside


# ---------------------------------------------------------------- 읽기
raw = json.load(open(SRC, encoding="utf-8"))
nodes = {e["id"]: e for e in raw["elements"] if e["type"] == "node"}
ways = [e for e in raw["elements"] if e["type"] == "way"]

road_rect = (BOUNDS["minX"] - ROAD_PAD, BOUNDS["minZ"] - ROAD_PAD,
             BOUNDS["maxX"] + ROAD_PAD, BOUNDS["maxZ"] + ROAD_PAD)

roads = []
for w in ways:
    t = w.get("tags", {})
    if "highway" not in t:
        continue
    pts = [proj(nodes[n]["lat"], nodes[n]["lon"]) for n in w["nodes"]]
    name = t.get("name", "")
    half = HALF_BY_NAME.get(name, HALF_BY_TYPE.get(t["highway"], 3.0))
    for piece in clip_polyline(pts, road_rect):
        roads.append(dict(name=name, type=t["highway"], half=half, pts=piece))

zones = []
for w in ways:
    t = w.get("tags", {})
    if t.get("landuse") == "retail" and t.get("name"):
        poly = [proj(nodes[n]["lat"], nodes[n]["lon"]) for n in w["nodes"]][:-1]
        zid = "sangsang" if "상상길" in t["name"] else "odong"
        zones.append(dict(id=zid, name=t["name"], poly=poly))

pois = []
KIND = {"restaurant": "food", "bakery": "food", "theatre": "culture",
        "townhall": "public", "bank": "public"}
for e in raw["elements"]:
    if e["type"] != "node" or "tags" not in e:
        continue
    t = e["tags"]
    kind = KIND.get(t.get("amenity") or t.get("shop") or "")
    if kind and t.get("name"):
        x, z = proj(e["lat"], e["lon"])
        if BOUNDS["minX"] < x < BOUNDS["maxX"] and BOUNDS["minZ"] < z < BOUNDS["maxZ"]:
            pois.append(dict(name=t["name"], kind=kind, x=x, z=z))

dongs = []
for e in raw["elements"]:
    if e["type"] == "node" and e.get("tags", {}).get("place") and e["tags"].get("name"):
        x, z = proj(e["lat"], e["lon"])
        if abs(x) < 500 and abs(z) < 450:
            dongs.append(dict(name=e["tags"]["name"], x=x, z=z))

# ---------------------------------------------------------------- 도로 격자
CELL = 24.0
seg_grid = {}
segs = []
for ri, r in enumerate(roads):
    for i in range(len(r["pts"]) - 1):
        a, b = r["pts"][i], r["pts"][i + 1]
        si = len(segs)
        segs.append((a, b, r["half"], ri))
        pad = r["half"] + 2.0
        x0, x1 = min(a[0], b[0]) - pad, max(a[0], b[0]) + pad
        z0, z1 = min(a[1], b[1]) - pad, max(a[1], b[1]) + pad
        for cx in range(int(math.floor(x0 / CELL)), int(math.floor(x1 / CELL)) + 1):
            for cz in range(int(math.floor(z0 / CELL)), int(math.floor(z1 / CELL)) + 1):
                seg_grid.setdefault((cx, cz), []).append(si)


def on_road(px, pz, margin, skip_road=-1):
    for si in seg_grid.get((int(math.floor(px / CELL)), int(math.floor(pz / CELL))), ()):
        a, b, half, ri = segs[si]
        if ri == skip_road:
            continue
        if seg_dist(px, pz, a, b) < half + margin:
            return True
    return False


# ---------------------------------------------------------------- 건물 배치
def obb_axes(b):
    c, s = math.cos(b["rot"]), math.sin(b["rot"])
    return (c, s), (-s, c)


def obb_overlap(a, b, margin=0.15):
    ua, va = obb_axes(a)
    ub, vb = obb_axes(b)
    dx, dz = b["x"] - a["x"], b["z"] - a["z"]
    for ax in (ua, va, ub, vb):
        ra = a["w"] / 2 * abs(ua[0] * ax[0] + ua[1] * ax[1]) + a["d"] / 2 * abs(va[0] * ax[0] + va[1] * ax[1])
        rb = b["w"] / 2 * abs(ub[0] * ax[0] + ub[1] * ax[1]) + b["d"] / 2 * abs(vb[0] * ax[0] + vb[1] * ax[1])
        if abs(dx * ax[0] + dz * ax[1]) > ra + rb + margin:
            return False
    return True


BCELL = 16.0
b_grid = {}
buildings = []


def building_ok(b):
    u, v = obb_axes(b)
    n = 5
    for i in range(n):
        for j in range(n):
            lx = (i / (n - 1) - 0.5) * b["w"]
            lz = (j / (n - 1) - 0.5) * b["d"]
            px = b["x"] + u[0] * lx + v[0] * lz
            pz = b["z"] + u[1] * lx + v[1] * lz
            if not (BOUNDS["minX"] < px < BOUNDS["maxX"] and BOUNDS["minZ"] < pz < BOUNDS["maxZ"]):
                return False
            if on_road(px, pz, 0.5):
                return False
    cx, cz = int(math.floor(b["x"] / BCELL)), int(math.floor(b["z"] / BCELL))
    for gx in range(cx - 2, cx + 3):
        for gz in range(cz - 2, cz + 3):
            for bi in b_grid.get((gx, gz), ()):
                if obb_overlap(b, buildings[bi]):
                    return False
    return True


def add_building(b):
    b_grid.setdefault((int(math.floor(b["x"] / BCELL)), int(math.floor(b["z"] / BCELL))), []).append(len(buildings))
    buildings.append(b)


def floors_for(road):
    if road["type"] in ("primary", "secondary"):
        return random.randint(4, 9)
    if road["name"] == "불종거리로":
        return random.randint(3, 7)
    if road["name"] in MAIN_STREETS:
        return random.randint(2, 5)
    return random.randint(2, 4)


# 상상길: 로드뷰를 보고 적은 실제 건물을 먼저 놓는다
SHOPS = json.load(open(os.path.join(HERE, "sangsang_shops.json"), encoding="utf-8"))["shops"]
main_road = max((r for r in roads if r["name"] == "동서북10길"), key=lambda r: len(r["pts"]))
for si, sh in enumerate(SHOPS):
    pts = main_road["pts"]
    for i in range(len(pts) - 1):
        a, b = pts[i], pts[i + 1]
        if min(a[0], b[0]) <= sh["x"] <= max(a[0], b[0]):
            break
    L = math.dist(a, b)
    ux, uz = (b[0] - a[0]) / L, (b[1] - a[1]) / L
    nx, nz = -uz, ux
    t = (sh["x"] - a[0]) / (b[0] - a[0])
    side = 1 if (nz < 0) == (sh["side"] == "N") else -1
    d = sh.get("d", 11.0)
    off = main_road["half"] + 0.7 + d / 2
    cand = dict(x=a[0] + (b[0] - a[0]) * t + nx * side * off,
                z=a[1] + (b[1] - a[1]) * t + nz * side * off,
                w=sh["w"], d=d, rot=math.atan2(uz, ux))
    if not building_ok(cand):
        print("  겹침 경고:", sh["id"])
    fl = sh["fl"]
    cand.update(h=fl * 3.2 + 0.6, fl=fl, col=0, sign=0, face=side, shop=si)
    add_building(cand)

order = sorted(range(len(roads)),
               key=lambda i: (0 if roads[i]["name"] in MAIN_STREETS else 1, -roads[i]["half"]))
for ri in order:
    road = roads[ri]
    pts = road["pts"]
    for i in range(len(pts) - 1):
        a, b = pts[i], pts[i + 1]
        L = math.dist(a, b)
        if L < 6:
            continue
        ux, uz = (b[0] - a[0]) / L, (b[1] - a[1]) / L
        nx, nz = -uz, ux
        rot = math.atan2(uz, ux)
        for side in (1, -1):
            t = 1.0
            while t < L - 4.0:
                w = min(random.uniform(5.0, 10.0), L - 1.0 - t)
                if w < 4.0:
                    break
                placed = False
                for d in (random.uniform(8.0, 13.0), 6.0):
                    off = road["half"] + 0.8 + d / 2
                    cand = dict(x=a[0] + ux * (t + w / 2) + nx * side * off,
                                z=a[1] + uz * (t + w / 2) + nz * side * off,
                                w=w, d=d, rot=rot)
                    if building_ok(cand):
                        fl = floors_for(road)
                        cand.update(h=fl * 3.2 + 0.6, fl=fl,
                                    col=random.randrange(8), sign=random.randrange(24),
                                    face=side, shop=-1,
                                    lively=1 if (road["name"] or road["half"] >= 3.5) else 0)
                        add_building(cand)
                        placed = True
                        break
                t += (w + random.uniform(0.0, 0.4)) if placed else 2.5

# ---------------------------------------------------------------- 가로등, 벤치
lamps = []
benches = []
for ri, road in enumerate(roads):
    if road["half"] > 6.5:
        continue
    acc, side = 14.0, 1
    for i in range(len(road["pts"]) - 1):
        a, b = road["pts"][i], road["pts"][i + 1]
        L = math.dist(a, b)
        if L < 0.1:
            continue
        ux, uz = (b[0] - a[0]) / L, (b[1] - a[1]) / L
        nx, nz = -uz, ux
        t = acc
        while t < L:
            off = road["half"] + 0.35
            x = a[0] + ux * t + nx * side * off
            z = a[1] + uz * t + nz * side * off
            if (BOUNDS["minX"] < x < BOUNDS["maxX"] and BOUNDS["minZ"] < z < BOUNDS["maxZ"]
                    and not on_road(x, z, 0.0, skip_road=ri)):
                lamps.append((x, z))
            side = -side
            t += 28.0
        acc = t - L

for road in roads:
    if road["name"] not in ("동서북10길", "문화의길"):
        continue
    acc, side = 9.0, 1
    for i in range(len(road["pts"]) - 1):
        a, b = road["pts"][i], road["pts"][i + 1]
        L = math.dist(a, b)
        if L < 0.1:
            continue
        ux, uz = (b[0] - a[0]) / L, (b[1] - a[1]) / L
        nx, nz = -uz, ux
        t = acc
        while t < L:
            off = road["half"] - 0.9
            x = a[0] + ux * t + nx * side * off
            z = a[1] + uz * t + nz * side * off
            others = [r for r in roads if r is not road]
            clear = all(seg_dist(x, z, r["pts"][k], r["pts"][k + 1]) > r["half"] + 1.0
                        for r in others for k in range(len(r["pts"]) - 1))
            if clear and BOUNDS["minX"] < x < BOUNDS["maxX"] and BOUNDS["minZ"] < z < BOUNDS["maxZ"]:
                # 벤치는 길 가운데를 바라본다
                benches.append((x, z, math.atan2(-nz * side, -nx * side)))
            side = -side
            t += 22.0
        acc = t - L

# ---------------------------------------------------------------- 시작 위치, 버스킹 무대
sang = next(z for z in zones if z["id"] == "sangsang")
main = max((r for r in roads if r["name"] == "동서북10길"), key=lambda r: len(r["pts"]))
_, sp, ang = nearest_on_polyline(main["pts"], (42.0, -22.0))
spawn = dict(x=sp[0], z=sp[1], yaw=ang)

cx = sum(p[0] for p in sang["poly"]) / len(sang["poly"])
cz = sum(p[1] for p in sang["poly"]) / len(sang["poly"])
_, q, ang2 = nearest_on_polyline(main["pts"], (cx, cz))
nx, nz = -math.sin(ang2), math.cos(ang2)
stage = dict(x=q[0] + nx * (main["half"] - 1.6), z=q[1] + nz * (main["half"] - 1.6),
             rot=math.atan2(-nz, -nx))
benches = [b for b in benches if math.hypot(b[0] - stage["x"], b[1] - stage["z"]) > 5.0]

# 거점: 구역 중심도 추가
for z in zones:
    zx = sum(p[0] for p in z["poly"]) / len(z["poly"])
    zz = sum(p[1] for p in z["poly"]) / len(z["poly"])
    if z["id"] == "odong":
        zx = min(zx, 140.0)
        zz = nearest_on_polyline(next(r for r in roads if r["name"] == "문화의길")["pts"], (zx, zz))[1][1]
    pois.append(dict(name=z["name"], kind="zone", x=zx, z=zz))

R = lambda v: round(v, 2)
out = dict(
    origin=dict(lat=LAT0, lon=LON0),
    bounds=BOUNDS,
    spawn={k: R(v) for k, v in spawn.items()},
    stage={k: R(v) for k, v in stage.items()},
    roads=[dict(name=r["name"], type=r["type"], half=r["half"],
                pts=[[R(p[0]), R(p[1])] for p in r["pts"]]) for r in roads],
    zones=[dict(id=z["id"], name=z["name"], poly=[[R(p[0]), R(p[1])] for p in z["poly"]]) for z in zones],
    buildings=[[R(b["x"]), R(b["z"]), R(b["w"]), R(b["d"]), round(b["rot"], 4), R(b["h"]),
                b["fl"], b["col"], b["sign"], b["face"], b["shop"], b.get("lively", 1)] for b in buildings],
    shops=SHOPS,
    lamps=[[R(x), R(z)] for x, z in lamps],
    benches=[[R(x), R(z), round(r, 4)] for x, z, r in benches],
    pois=[dict(name=p["name"], kind=p["kind"], x=R(p["x"]), z=R(p["z"])) for p in pois],
    dongs=[dict(name=d["name"], x=R(d["x"]), z=R(d["z"])) for d in dongs],
    attribution="도로·구역·거점: © OpenStreetMap contributors (ODbL). 상상길 건물: 거리뷰를 보고 직접 정리. 그 밖의 건물: 임시 자동 배치.",
)
os.makedirs(os.path.dirname(OUT), exist_ok=True)
json.dump(out, open(OUT, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
print("roads", len(roads), "buildings", len(buildings), "lamps", len(lamps),
      "benches", len(benches), "pois", len(pois), "dongs", len(dongs))
print("spawn", out["spawn"], "stage", out["stage"])
print("size", os.path.getsize(OUT))
