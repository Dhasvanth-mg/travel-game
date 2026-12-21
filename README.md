# Travel Game | State College

Open dist/index.html in Chrome. For a fresh checkout install Node 22, run npm ci and npm run build once. The entire dist folder can then move offline. Run npm test with Chrome and Python 3 installed. Tests use a controlled frame clock and temporary audio fixture.

Drive with WASD, brake with Space and exit with E when stopped. At spawn exit and hold A to enter the pavilion, then drag to look. E near the car returns to driving. R resets the scene. T toggles daylight and dusk. F toggles fog and lower traction. K saves and L restores in the same browser profile and file location. Choose one or more local audio files for a looping playlist. M pauses or resumes. Reselect files after reopening.

## Region pipeline

The small derived fixture uses OpenStreetMap ways from https://api.openstreetmap.org/api/0.6/map?bbox=-77.864,40.790,-77.855,40.796 saved locally as region.osm. Run python tools/import.py then rebuild to refresh. See THIRD_PARTY_LICENSES.md. Road segments are filtered by class and extent. Footprints omit relation holes. Local metre offsets use approximate longitude and latitude scale factors around the fixture origin. The renderer rotates these to align West College Avenue with negative Z. The pavilion and spawn depend on that alignment. Inspect clearance after data changes.

## Scope

The car uses four suspension rays with tire impulses at 90 Hz, a five-speed automatic with torque interpolated from a sample curve and a single chassis collider. The pedestrian uses a sphere. Building walls use oriented boxes. Roofs and windows are visual. The district has 10 m terrain sampling, approximate widths, invented heights and a perimeter barrier. There is no elevation streaming, clutch or differential model, damage or traffic yet. Camera and exit positions can clip near walls. Saves lack migration and corruption recovery.

See docs/ARCHITECTURE.md and docs/spec.md for decisions and the full roadmap. Keep regional caches outside Git, document new data rights and run the offline tests before contributing.

Regenerate the elevation fixture with python tools/terrain.py and Pillow. The 1.2 km square uses USGS 3DEP elevations relative to the spawn elevation of 347.94 m. The spawn pad is graded for the pavilion. Road lines are rasterized onto the same terrain used by wheel rays. No bridge decks or grade separation yet. Reset with R if an old flat-world save places the car underground.


## Real-time generation

Drive forward from spawn and watch the tile count in the upper left. A local Web Worker builds terrain triangles, road textures, buildings and wall descriptions as you move. Chrome runs the worker directly from the offline bundle. The installed 1.2 km district has 144 possible 100 m tiles. A driver normally keeps 25 active, fewer near the edge. Walking also keeps a small area around the parked vehicle active. Leaving the district is still limited by the boundary.

Run npm run test:live for an offline Chrome drive using normal animation frames. The regular npm test suite also forces a longer trip, respawns, and checks that the regenerated pavilion counter stops the pedestrian.
