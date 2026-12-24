# Local simulation design

The empty repository has no existing engine constraints. Godot is the preferred native migration candidate for its open source scene editor and Windows exports. Unreal offers strong large world tooling at higher editor and asset cost. Unity offers mature vehicle tooling with proprietary dependencies. A native C++ renderer and physics integration gives control over streaming but requires building the editor and asset pipeline. For the first district choose bundled Three.js and cannon-es. Both run locally with no installer, support procedural meshes and fixed step suspension physics and allow automated disconnected tests. This decision covers one district only. Compare frame times and memory against Godot before extending to streaming. Target 33 ms per frame on the 4 GB RTX 3050. About 156 GB free rules out a planet of high resolution imagery.

Python converts OSM ways to a small metric fixture. East is X, south Z and up Y. Keep the geographic origin outside physics so later tiles can rebase. Static geometry feeds both rendering and contacts. Separate the vehicle solver from input and rendering. Save dynamic state independently of the region. Avoid remote tiles, music and user scripts. For future relief evaluate USGS 3DEP and record provenance per tile before shipping.

# Delivery order
First run the tracker gate in State College. Next add elevation, tile seams and streaming benchmarks, then vehicle components and better floor plans. Follow spec.md sections 36 and 38 for subsequent subsystem gates. Require a disconnected browser launch, 10 m of powered travel, a wall stopping motion and position restoration within 0.2 m before expanding.

## District streaming

The terrain heightfield stays resident for uninterrupted wheel contact. A worker indexes each footprint by bounding box center and owns the raw road and building fixture. Each requested tile returns transferable vertex buffers, a road bitmap and box descriptions. Terrain triangles use district coordinates and shared edge samples. A five metre margin prevents repeated eviction at grid lines.

The main thread prioritizes the inner nine tiles before the outer ring. A missing inner tile pauses simulation until contacts are installed. Late results outside the requested area are discarded. Eviction removes bodies and releases geometries, materials and bitmaps. This fixed grid has no distant level of detail or cross-region loading yet.
The fixed district perimeter has been removed. Each tile installs its own heightfield from the rendered vertices. Only the local source elevation grid remains resident. In live mode the worker projects tile corners into zoom 14 Web Mercator, retains up to twelve decoded OpenFreeMap tiles, and extracts nearby road segments and building footprints. Offline mode bypasses network access. See README for projection and coverage limits.
Worker geometry is tile-local before float32 conversion. Road rasterization subtracts the tile origin before canvas operations. The renderer shifts the terrain root, car, wheels and camera to a shared 100 m origin. Physics and saves retain double precision world coordinates. GeographicLib direct and inverse geodesics convert the rotated district plane to WGS84 for live roads, elevations and GPS.

## Driving and navigation

The car shell and wheels are separate groups, with each wheel transform supplied by the raycast suspension. Camera views share the chassis pose and tile origin. The driver display paints instrument data onto a dashboard texture. Its rear camera renders to a small texture at most 15 times per second. The pause menu clears held keys and suspends simulation stepping.

The worker clips map segments to their owning tile and sends them with footprint rings. The heading-up map rebuilds its local graph when the tile set changes or the player switches travel mode. It splits equal-layer intersections, joins endpoints rounded to 10 cm, snaps positions to edges and uses Dijkstra's algorithm for local shortest distance. One-way restrictions apply to vehicle travel where road metadata supplies direction. A direct bearing replaces the path when it would require missing data. The waypoint uses world coordinates and survives tile eviction.

## Driving surfaces and traffic controls

The worker converts ways to connected road sections and bounded circular arcs. Only unbranched bends get rounded. Surface height estimates are smoothed along the graph by distance, constrained by road class and fitted to a 5 m triangle grid. The terrain renderer and the Cannon height field share samples and triangle diagonals. Generated elevated sections use separate sloped boxes. Approach heights depend on estimated crossings and grades. They are not surveyed clearances.

The control plan is computed before clipping to tiles. Neighbouring tiles paint the same stop line and only the tile containing the junction publishes the approach. Real controls and speed tags come from the local OSM extract. The live plan estimates priority and speed by road class. A simulation clock coordinates signal heads, pedestrian waits, traffic behaviour, guidance and replay. The traffic graph uses 10 cm endpoint keys and rejects connections between vertically separated levels. Drivers use their planned path to find the next approach. Player guidance checks distance, level and heading. See tests/rules.js, tests/bends.js and tests/signals.js.

## Pursuits, control devices and airfields

The civilian pursuit follows an arc-length history of recent player positions. Its kinematic patrol body observes pedestrians and traffic. Shift duty uses a different system. It dispatches a flagged driver into the existing road graph and reads driver speed and obstruction state for a detention. Entering one role clears the other. Save data stores the trail and dispatch details in simulation coordinates. The renderer applies the same moving origin as the rest of the traffic.

Racing wheels use a browser Gamepad sample per frame. Profiles store signed ranges per channel, so separate and combined pedals follow the same calibration flow. The wheel brake has an independent analog demand. The handbrake changes rear brake impulse and grip, with grip returning over several physics ticks. Drift scoring uses body-local velocity and both rear suspension hits.

Airfield lines occupy a layer separate from the lane graph. The world worker projects visible runway and taxiway segments into pavement textures. At State College the station and offset frame in airfield.js also controls grading and the orientation of the terminal and parked aircraft. One tile owns each structure. Both driving and map interfaces consume the same projected lines.
