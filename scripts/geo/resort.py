"""Build the two web map datasets from the bundled OSM snapshot or a new .osm file."""
import argparse
import gzip
import json
from pathlib import Path
import re
import xml.etree.ElementTree as ET

HERE = Path(__file__).resolve().parent
SNAPSHOT = HERE / 'krvavec.osm.gz'
DATA = HERE.parents[1] / 'public' / 'data'

# OSM way IDs, matched to the resort's lift identifiers.
LIFT_REFS = {
    '19394503': 'L', '23318554': 'A', '23318555': 'B', '23318556': 'E',
    '23318557': 'C', '23319463': 'F1', '23319465': 'F2', '23319466': 'H',
    '23319467': 'I', '32547373': 'J2', '32547374': 'J1', '151232067': 'D',
    '1013809311': 'K',
}
LIFT_NAMES = {
    'K': 'Gospinca carpet', 'L': 'Kriška planina carpet',
    'J1': 'Kržišče A', 'J2': 'Kržišče B',
}
RUN_NAMES = {
    '6': 'Neteptana Gospinca (freeride)', '8': 'Loacker park',
    '14': 'Zvoh 14', '21': 'Kržišče A', '22': 'Kržišče B',
}
RUN_GRADES = {'4': 'advanced', '12': 'easy', '18a': 'intermediate'}
LANDMARKS = {
    'Kriška planina', 'Planina Jezerca', 'Planina Koren',
    'Eskimska vas', 'Plaža', 'oddajnik Krvavec',
}
TAGS = {
    'name', 'ref', 'aerialway', 'aerialway:occupancy', 'piste:type',
    'piste:difficulty', 'building', 'amenity', 'tourism', 'natural',
    'water', 'ele', 'place', 'man_made',
}


def tags(element):
    return {t.get('k'): t.get('v') for t in element.findall('tag') if t.get('k') in TAGS}


def is_piste(t):
    return t.get('piste:type') in {'downhill', 'snow_park'} and 'ref' in t


def is_landmark(t):
    return t.get('name') and (t.get('natural') in {'peak', 'valley'} or
                              (t['name'] in LANDMARKS and not t.get('aerialway')))


def snapshot(source, path):
    """Retain geometry, OSM identifiers, attribution and tags used by this map."""
    subset = ET.Element('osm', source.attrib)
    ways = []
    used = set()
    for way in source.findall('way'):
        t = tags(way)
        if t.get('aerialway') or t.get('building') or is_piste(t) or t.get('water') == 'reservoir':
            ways.append(way)
            used.update(n.get('ref') for n in way.findall('nd'))

    for node in source.findall('node'):
        t = tags(node)
        if node.get('id') not in used and not is_landmark(t):
            continue
        copy = ET.SubElement(subset, 'node', {k: node.get(k) for k in ('id', 'lat', 'lon')})
        if is_landmark(t):
            for key, value in t.items():
                ET.SubElement(copy, 'tag', k=key, v=value)

    for way in ways:
        copy = ET.SubElement(subset, 'way', id=way.get('id'))
        for nd in way.findall('nd'):
            ET.SubElement(copy, 'nd', ref=nd.get('ref'))
        for key, value in tags(way).items():
            ET.SubElement(copy, 'tag', k=key, v=value)
    path.write_bytes(gzip.compress(ET.tostring(subset, encoding='utf-8'), mtime=0))


def center(ring):
    return [round(sum(axis) / len(axis), 7) for axis in zip(*ring[:-1])]


def add_run(runs, way_id, t, points):
    # #4 shares #5's OSM ref. #18a has a duplicate straight shortcut.
    if way_id == '1116078658':
        return
    ref = '4' if way_id == '1116078661' else t['ref']
    if ref in runs:
        previous = runs[ref]['points']
        if previous[-1] == points[0]:
            previous.extend(points[1:])
        elif previous[0] == points[-1]:
            previous[:0] = points[:-1]
        else:
            raise ValueError(f'Check disconnected segments of piste {ref}.')
        return
    grade = RUN_GRADES.get(ref, t.get('piste:difficulty'))
    if grade == 'novice':
        grade = 'easy'
    if grade not in {'easy', 'intermediate', 'advanced'}:
        raise ValueError(f'Check the grade of piste {ref}.')
    name = RUN_NAMES.get(ref, t.get('name', ref))
    name = name.replace(' - ', ' – ').replace(': FIS race course', '')
    runs[ref] = dict(ref=ref, name=name, difficulty=grade, points=points)


def build(source, output):
    nodes = {n.get('id'): [float(n.get('lon')), float(n.get('lat'))] for n in source.findall('node')}
    runs, lifts, places, buildings = {}, [], [], []

    def add_place(name, kind, point, elevation=None):
        place = dict(name=name, type=kind, point=point)
        if elevation:
            place['ele'] = int(elevation)
        places.append(place)

    for way in source.findall('way'):
        way_id = way.get('id')
        t = tags(way)
        points = [nodes[n.get('ref')] for n in way.findall('nd')]
        name = t.get('name', '').replace('Hotel Raj', 'Hotel Krvavec')
        if t.get('aerialway'):
            ref = LIFT_REFS[way_id]
            lift = dict(name=LIFT_NAMES.get(ref, name), type=t['aerialway'], points=points)
            if 'aerialway:occupancy' in t:
                lift['seats'] = int(t['aerialway:occupancy'])
            lift['ref'] = ref
            lifts.append(lift)
        if is_piste(t):
            add_run(runs, way_id, t, points)
        if t.get('building') and len(points) >= 4 and points[0] == points[-1]:
            buildings.append(points)
            amenity = t.get('amenity')
            if name and (amenity in {'bar', 'restaurant', 'shelter', 'place_of_worship'}
                         or 'tourism' in t or name in {'Dom na Krvavcu', 'EkoTurizem Viženčar'}):
                add_place(name, t.get('tourism') or amenity or 'lodge', center(points), t.get('ele'))
        if t.get('water') == 'reservoir':
            add_place('Jezero Zvoh', 'reservoir', center(points))

    for node in source.findall('node'):
        t = tags(node)
        if is_landmark(t):
            point = nodes[node.get('id')]
            if 14.51 <= point[0] <= 14.56 and 46.28 <= point[1] <= 46.315:
                kind = next(t[k] for k in ('natural', 'amenity', 'place', 'tourism', 'man_made') if k in t)
                add_place(t['name'], kind, point, t.get('ele'))

    gondola = next(lift for lift in lifts if lift['ref'] == 'A')
    add_place('Gospinca', 'station', gondola['points'][-1])
    lifts.sort(key=lambda lift: lift['type'] == 'magic_carpet')
    refs = sorted(runs, key=lambda ref: (int(re.match(r'\d+', ref)[0]), ref))
    resort = dict(runs=[runs[r] for r in refs], lifts=lifts, places=places)
    output.mkdir(parents=True, exist_ok=True)
    for filename, data in [('resort.json', resort), ('buildings.json', buildings)]:
        text = json.dumps(data, ensure_ascii=False, separators=(',', ':'))
        (output / filename).write_text(text, encoding='utf-8')
    print(f'{len(runs)} pistes, {len(lifts)} lifts, {len(places)} landmarks, {len(buildings)} buildings')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--osm', type=Path, default=SNAPSHOT)
    parser.add_argument('--out', type=Path, default=DATA)
    parser.add_argument('--snapshot', type=Path, help='Save the filtered OSM source as .osm.gz')
    args = parser.parse_args()
    opener = gzip.open if args.osm.suffix == '.gz' else open
    with opener(args.osm, 'rb') as handle:
        source = ET.parse(handle).getroot()
    build(source, args.out)
    if args.snapshot:
        snapshot(source, args.snapshot)
