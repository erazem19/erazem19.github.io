# Krvavec map data

The website serves precomputed assets from `public/data/`. Running or building the website requires no GIS tools, map API keys or data downloads.

The map shows 26 numbered pistes and variants, 13 lifts including two carpets, 28 landmarks and 155 building outlines. The scene is an illustration of the resort. For operating hours, closures and the official trail map, see [RTC Krvavec](https://www.rtc-krvavec.si/krvavec-live). Follow posted signs and instructions on the mountain.

## Map geometry and land cover

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The extracted and adapted OpenStreetMap database is available under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The data and scripts for reuse are included in this project. Keep the attribution and license with redistributed data.

- [OpenStreetMap API extract](https://api.openstreetmap.org/api/0.6/map?bbox=14.50000,46.28300,14.55500,46.31500) covers the ski area. `scripts/geo/krvavec.osm.gz` preserves the relevant ways, nodes and tags. The two generated JSON files contain WGS 84 coordinates in longitude, latitude order. Each building is a closed exterior ring.
- [Geofabrik's Slovenia extract](https://download.geofabrik.de/europe/slovenia.html) supplied the forest, piste and water polygons. The three bundled grayscale masks in `scripts/geo/` are 4096 × 2868 pixels, north up. Their western, southern, eastern and northern limits are 14.465°, 46.26°, 14.61° and 46.33°. White pixels mark the mapped areas. The forest mask records land cover. The renderer places individual trees procedurally.

## Resort references

The [resort's listings](https://www.rtc-krvavec.si/krvavec-data.json), [official winter map](https://www.rtc-krvavec.si/assets/img/ski-map-krvavec.webp) and [hotel page](https://www.rtc-krvavec.si/hotel-krvavec) were consulted to check lift identifiers, trail grades and names. The map uses a static snapshot. The resort's artwork and live operating statuses are excluded.

The count includes branches such as 15a, 17a and 18b. Trail 20 lacks a centerline in the extract. The conversion joins split segments of 10, resolves the duplicate 5 reference on the freeride route as 4, keeps the detailed path of 18a and groups novice runs with blue pistes. These choices explain why totals can differ from the operator's listings.

## Elevation and rendering

The [Copernicus GLO-30 digital surface model](https://doi.org/10.5270/ESA-c5d3d65), [tile N46 E014](https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N46_00_E014_00_DEM/Copernicus_DSM_COG_10_N46_00_E014_00_DEM.tif), supplies the terrain. See the [Copernicus license and citation guidelines](https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM).

> produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved.

The source grid has roughly 30 m spacing. The terrain generator resamples the surface near the ski area, smooths ski corridors and adds small-scale relief, shading, snow and vegetation. Lift equipment, buildings and snow cover are stylized. Distances and elevations derived from the scene are approximate.

## Rebuild the assets

Run commands from the project root. With Python 3, rebuild the two JSON files from the bundled snapshot. This step uses only the standard library.

```sh
python3 scripts/geo/resort.py
```

To regenerate the terrain assets, use a Python environment with NumPy, SciPy and Pillow. Allow several GB of RAM for the texture buffers. The following commands download the elevation tile and write `height.bin`, `trees.bin` and `alps.webp` to `public/data/`.

```sh
python3 -m pip install numpy scipy pillow
mkdir -p .terrain
curl -fL 'https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N46_00_E014_00_DEM/Copernicus_DSM_COG_10_N46_00_E014_00_DEM.tif' -o .terrain/cop.tif
python3 scripts/terrain.py
```

The elevation tile used here has SHA-256 `f2a9456468b39684f5648d7175ef9375a4332405465374e1b594fb4c9a2f36d1`. The generator fixes the random seed. Input revisions, library versions and WebP encoders may affect the output.

### Optional OpenStreetMap refresh

The commands below generate a separate candidate dataset in `.terrain/update/`. Check changed OSM way IDs, names, grades, endpoints and branches against the official map before replacing the bundled inputs. The country extract is a temporary input of about 300 MB.

```sh
mkdir -p .terrain/update
curl -fL 'https://api.openstreetmap.org/api/0.6/map?bbox=14.50000,46.28300,14.55500,46.31500' -o .terrain/update/resort.osm
python3 scripts/geo/resort.py --osm .terrain/update/resort.osm --out .terrain/update --snapshot .terrain/update/krvavec.osm.gz
python3 -m pip install osmium pillow
curl -fL 'https://download.geofabrik.de/europe/slovenia-latest.osm.pbf' -o .terrain/update/slovenia.osm.pbf
python3 scripts/geo/masks.py .terrain/update/slovenia.osm.pbf --out .terrain/update
```

After reviewing, copy the new `krvavec.osm.gz`, `forest.png`, `pistes.png` and `water.png` into `scripts/geo/`. Rebuild the JSON and terrain assets together to keep the corridors, labels and tree placement aligned.
