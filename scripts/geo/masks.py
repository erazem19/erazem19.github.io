"""Refresh the three north-up terrain masks from a Geofabrik Slovenia OSM extract."""
import argparse
from pathlib import Path

import osmium as osm
from PIL import Image, ImageDraw

WEST, SOUTH, EAST, NORTH = 14.465, 46.26, 14.61, 46.33
WIDTH, HEIGHT = 4096, 2868


def xy(point):
    return ((point.lon - WEST) / (EAST - WEST) * WIDTH,
            (NORTH - point.lat) / (NORTH - SOUTH) * HEIGHT)


def polygons(filename):
    layers = {'forest': [], 'pistes': [], 'water': []}
    areas = (osm.FileProcessor(str(filename))
             .with_locations('sparse_mem_array')
             .with_areas()
             .with_filter(osm.filter.EntityFilter(osm.osm.AREA))
             .with_filter(osm.filter.TagFilter(
                 ('landuse', 'forest'), ('natural', 'wood'), ('natural', 'water'),
                 ('piste:type', 'downhill'), ('piste:type', 'snow_park'))))
    for area in areas:
        if area.tags.get('piste:type'):
            label = 'pistes'
        elif area.tags.get('natural') == 'water':
            label = 'water'
        else:
            label = 'forest'
        for ring in area.outer_rings():
            # Skip small features outside the resort before expanding their nodes.
            first = ring[0]
            near = WEST - .03 < first.lon < EAST + .03 and SOUTH - .03 < first.lat < NORTH + .03
            if len(ring) < 300 and not near:
                continue
            points = [xy(p) for p in ring]
            if not any(-10 < x < WIDTH + 10 and -10 < y < HEIGHT + 10 for x, y in points):
                continue
            holes = [[xy(p) for p in inner] for inner in area.inner_rings(ring)]
            layers[label].append((points, holes))
    return layers


def bounding_area(polygon):
    xs, ys = zip(*polygon[0])
    return (max(xs) - min(xs)) * (max(ys) - min(ys))


def draw_masks(layers, output):
    output.mkdir(parents=True, exist_ok=True)
    for label, areas in layers.items():
        image = Image.new('L', (WIDTH, HEIGHT))
        draw = ImageDraw.Draw(image)
        # Fill large outlines and their holes before drawing the islands inside.
        for outer, holes in sorted(areas, key=bounding_area, reverse=True):
            draw.polygon(outer, fill=255)
            for hole in holes:
                draw.polygon(hole, fill=0)
        image.save(output / f'{label}.png')
        print(f'{label} – {len(areas)} polygons')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('pbf', type=Path)
    parser.add_argument('--out', type=Path, default=Path(__file__).resolve().parent)
    args = parser.parse_args()
    draw_masks(polygons(args.pbf), args.out)
