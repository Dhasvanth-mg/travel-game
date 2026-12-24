# Travel Game | State College

Open dist/index.html in Chrome. For a fresh checkout install Node 22, run npm ci and npm run build once. For a portable copy, run npm run package with Python 3 and extract dist/StateCollege.zip. Open index.html from the extracted folder. Use npm run test:package to test the archive offline in a fresh Chrome session. Run npm test with Chrome and Python 3 installed. On a Mac, Brave, Edge or Chromium also work when Chrome is absent (set BROWSER_PATH to choose), and the Python command is python3. Tests use a controlled frame clock and temporary audio fixture.

Press G for simulated WGS84 latitude, longitude and heading in degrees clockwise from true north. Drive with WASD, brake with Space and exit with E when stopped. At spawn exit and hold D to enter the pavilion, then drag to look. E near the car returns to driving. R resets the scene. T toggles daylight and dusk. F toggles fog. Y cycles clear, rain, snow and fog. Escape opens a weather selector, local clock and time rate up to 600×. Rain and snow change visibility, grip and road appearance. The sun follows an approximate daily arc. Weather is simulated locally. K saves and L restores in the same browser profile and file location. Choose local audio for a looping playlist. Press P to pause or resume. Save a station to keep its music after reopening.

## Views and navigation

C cycles through chase, hood, driver and aerial views. Press 4 to switch directly between aerial and chase. Drag to look around and use the wheel to zoom in chase or aerial view. The cockpit displays speed, gear and estimated RPM, with a live rear camera. H hides the driving HUD. Escape pauses the simulation and opens the controls, audio and world data menu.

Press M or click the mini map to open a full-screen north-up map and pause driving. Drag to pan, use the wheel or zoom buttons, and click to set a waypoint. M or Escape returns to the game. Append #map to the launcher URL to open directly in map view. N hides or restores the heading-up mini map. Clear the waypoint with X or a right-click. The P marker points to your parked vehicle while walking. K saves the waypoint and camera along with the drive.

Aerial opens by default and uses USDA and USGS orthoimagery in covered US areas. The game textures terrain with the same imagery, below generated pavement. Satellite opens a wider view with an older regional mosaic. The data source appears on the map. Streets shows just the active driving tiles. The offline bundle includes twelve aerial images near spawn and nine regional satellite tiles. Live mode requests additional imagery as you pan and drive. Missing images leave the street layer or generated ground visible. The photography can show roofs, shadows and vehicles baked into the ground. Use Center to return to the vehicle.

At spawn, choose Street view on the full map to compare three West College Avenue photographs with the rendered street. Use the arrows for another viewpoint. Escape returns to the map. The camera positions are approximate and the comparison works while the downtown scene is loaded. These are historical references. The game uses selected wall and sign textures from KartaView and Wikimedia Commons, plus generated shopfronts. See THIRD_PARTY_LICENSES.md for attribution and image licensing.

A solid line follows the shortest connected road path in the loaded tiles. A dashed line indicates direct distance when there is no nearby connected path. Driving paths respect available one-way tags. The map does not model all turn restrictions, access rules, bridges or sidewalk networks. Use it for in-game guidance only.

Run npm run test:views to check the controls and write camera screenshots into dist.

## Region pipeline

The small derived fixture uses OpenStreetMap ways from https://api.openstreetmap.org/api/0.6/map?bbox=-77.864,40.790,-77.855,40.796 saved locally as region.osm. Run python tools/import.py (python3 on a Mac) then rebuild to refresh. See THIRD_PARTY_LICENSES.md. Road segments are filtered by class and extent. Footprints omit relation holes. Local metre offsets use approximate longitude and latitude scale factors around the fixture origin. The renderer rotates these to align West College Avenue with negative Z. The pavilion and spawn depend on that alignment. Inspect clearance after data changes.

## Scope

The car uses four suspension rays with tire impulses at 90 Hz, a five-speed automatic with torque interpolated from a sample curve and a single chassis collider. The pedestrian uses a sphere. Building walls use oriented boxes. Roofs and windows are visual. The 10 m district elevation data feeds a 5 m driving mesh, with the same triangle edges for wheel contact and rendering. Lane counts and road classes inform estimated pavement widths. Mapped floor counts use 3.2 m per floor where available. Facades, tree shapes and extra street plantings are generated. The bundled extract includes 378 tree locations and 134 lamp locations. There is no bundled global elevation dataset, clutch or differential model yet. Camera and exit positions can clip near walls. Saves lack migration and corruption recovery.

See docs/ARCHITECTURE.md and docs/spec.md for decisions and the full roadmap. Keep regional caches outside Git, document new data rights and run the offline tests before contributing.

Regenerate the elevation fixture with python tools/terrain.py (python3 on a Mac) and Pillow. The 1.2 km square uses USGS 3DEP elevations relative to the spawn elevation of 347.94 m. The spawn pad is graded for the pavilion. Road lines are rasterized onto the same terrain used by wheel rays. Bridge decks use separate estimated heights. Reset with R if an old flat-world save places the car underground.


## Real-time generation

Drive forward from spawn and watch the tile count in the upper left. A local Web Worker builds terrain triangles, road textures, buildings and wall descriptions as you move. Chrome runs the worker directly from the offline bundle. There is no district perimeter. A driver normally keeps 25 active tiles. Walking keeps additional tiles around the parked vehicle. The HUD distance measures straight-line displacement from spawn.

Open dist/live.html for live streets. This sends map tile requests to OpenFreeMap, AWS Terrain Tiles, USGS, national aerial services, EOX and NASA GIBS, revealing the approximate simulated area. Outside the central 400 m square the game requests OpenStreetMap roads and building outlines. Downloaded tiles are retained in IndexedDB up to 128 MiB of payloads, oldest downloads removed first. Browser storage policies can remove data sooner. Stored tiles are reused until cleared or evicted. If requests fail the worker falls back to local generation and waits 30 seconds before trying new requests. Already mounted fallback tiles stay until evicted. Switching pages restarts play.

Open dist/index.html for fully offline driving. Beyond downtown, offline mode uses stored maps first and generates synthetic countryside where data is missing. At 600 m along either axis the USGS terrain blends over 200 m into Mapzen terrain when available; without it the ground stays level with the edge of the stored area. The HUD identifies the terrain source. Saves preserve clearance above the loaded ground. Roads can end abruptly at source transitions. Live coordinates use a WGS84 azimuthal equidistant projection centered on spawn. Distances from spawn are preserved within the shortest geodesic domain, but transverse scale distorts with distance. The flat physics world has no planetary curvature or water simulation. Bridges are drivable decks, short tunnels beneath surface roads become open cuttings and tunnels over 220 m are left out. Their heights are estimated from map layers, not surveyed. Where a mapped road runs into a building it gets an opening, and side streets narrow to fit between the buildings. Map coverage stops beyond 85 degrees latitude. The projection now places campus to the right on westbound College Avenue. Earlier saves keep simulation coordinates and may be on the wrong side of the road. Press R to respawn.

Run npm test for offline gameplay, boundary travel, reload and disconnected fallback. Run npm run test:live for normal offline frame timing and npm run test:online for a networked drive on a mapped road. Online tests depend on provider availability and changing source data.

## Resume offline

Use Chrome with the same profile. Drive in live.html, wait for Ready and press K. Open index.html and choose Resume last drive. L still loads the current launcher's local slot. Clearing offline maps leaves the save and current scene intact. To refresh outdated tiles, clear the maps and reopen live.html. Radio file access must be granted again after restart.

Run npm run test:cache for a networked visit followed by two disconnected browser restarts in a disposable profile.

J starts a timed trip to a named street nearby. Follow the orange route; arrival reports the time and average speed, and the best average is kept in the browser. X cancels. V mutes the synthesized engine, tyre, wind and impact sound, which starts after the first key or click. B switches traffic between average, rush hour and off. Average traffic follows road type and the game clock. Choose Local hour under Escape to estimate traffic from longitude and real time instead. Both modes simulate demand. Drivers follow mapped one-way directions, keep left where the country does and slow for turns. They respond to traffic lights, stop signs, crossing traffic and pedestrians. They can also pass stopped cars and drive on after a knock. Hard hits dent the bodywork and weaken the engine and steering. Press U to repair the car.

Teleport: press the Teleport button, then pick a preset, search a place name (OpenStreetMap Nominatim) or type latitude, longitude. A waypoint on the full map also offers Teleport here. Arrivals reload in live mode and need the network. Beaver Stadium is a hand-built approximation on its mapped footprint.

Google 3D buildings: in the pause menu paste your own Google Maps API key (Map Tiles API enabled, billing on). Where Google has 3D buildings, Photorealistic 3D Tiles then replace the generated buildings in live mode, with attribution on screen. The game keeps its own roads and bends Google's ground to meet them, and draws its own version of any building a street runs through; collisions still use the map footprints. Elsewhere the map-built world stays. The key stays in browser storage. Usage may be billed by Google.

## Garage and deliveries

I opens the garage. Drag to rotate the preview, choose body and wheel colors, and tune the engine, springs, damping and tires. Shift the sequential gearbox with comma and period. Reverse engages automatically at low speed. A 46 L tank feeds the engine. Consumption uses idle time and estimated work at the wheels. Refuel in the garage.

Select a load in the garage, then press O at a standstill to start a delivery to a reachable waypoint or a nearby street. Stop within 9 m and press O again to unload. X cancels and releases the cargo. Cargo changes chassis mass and rear axle loading. The load is simulated inside the car. K and L include active jobs, fuel, odometer, tuning, component wear and the latest 24 dent events. R starts a fresh stock drive.

Run npm run test:sandbox to check weather, garage changes and a driven delivery offline.

## Instant replay

Press Q after driving. The buffer keeps the last 30 simulation seconds by default. Choose 10, 30 or 60 seconds from Escape. Space toggles playback, arrow keys step through samples and the speed chart seeks through the drive. Use Chase, Front, Drone or Orbit. Drag to orbit and scroll to change distance. Collision and damage markers jump to the event. Save PNG exports the current rendered view. Save replay overwrites one local browser slot. Open it from the pause menu in the same geographic frame.

Playback records car, wheels, lights and nearby traffic poses at up to 30 samples per second. It pauses live physics, uses the currently loaded car appearance and weather, and can wait for map tiles. It does not record audio, pedestrians, historical deformation or on-foot exploration. Returning to the game resumes the live simulation. PNG exports include source credits. The PNG control is hidden when Google 3D buildings are active.

## Exploring on foot

Stop the car and press E to step out. Use WASD, drag to look around and press C for a follow camera. Shift runs, Space jumps and Z crouches. Walk back within 3.3 m and press E to drive again. Escape controls pedestrian density. People follow short sidewalk and crossing paths where road and building data allow. Fewer walk at night. Their bodies are visual only.

A standard browser gamepad works with the left stick for steering or walking and the right stick for looking. Use the triggers to drive, A to brake or jump, B to crouch, left stick click to sprint, X to enter or exit, Y for the camera and the bumpers for sequential shifts. View opens the map and Menu pauses. Use the keyboard or mouse for settings.

At the West College spawn in the generated world, walk right under the orange awning. The glass doors open on approach and the roof keeps rain and snow out. The desk board shows loaded streets, the pavilion location and the simulation clock. Press 1 inside to toggle the lights or 2 to set the clock to 07:00. K and L preserve the light switch. This is a single furnished location, with no time skip for traffic or trips.

## Offline radio

Open Escape and scroll to Offline radio. Choose local music files supported by your browser. For playlist order, select an M3U or M3U8 together with its audio files. The first playlist matches filenames, skips unavailable entries and makes no network requests. Use [ and ] to change songs or P to pause. The panel also controls shuffle and volume.

Name the station and choose Save new station to copy its tracks and shuffle setting to browser storage. Worldwide stations work anywhere. For a local station, the current simulated location becomes its transmitter. Volume falls over the last quarter of the selected radius and returns when you drive back into range. Select a saved station to play it again. Remove preset deletes its saved copy. Stored music can take substantial disk space and is separate from the map cache.

Run npm run test:radio to verify the player with two local WAV samples, or npm run test:places to verify teleport, place search and driving in a new geographic region using the network.

## Aerial and satellite coverage

Open dist/live.html to stream imagery. Press M for the map. Aerial uses a national orthophoto service where available in the US, France, Japan, Spain, Austria, Switzerland and the Netherlands. The ground and map use the same imagery. Satellite opens a wider regional view. Outside aerial coverage the game tries the 2016 EOxCloudless Sentinel-2 mosaic and then the 2000 NASA Landsat WELD mosaic. These older, lower-resolution mosaics show land cover. They cannot resolve signs or individual windows. Map zoom and latitude affect source resolution. The map shows the data source and marks partial coverage. Escape shows the current ground source and building mode under World data.

Live requests reveal the approximate simulated location. If no source responds, driving continues with generated terrain. The offline launcher uses bundled data and the geographic cache. Swiss imagery is live-only. Source bounds are approximate, especially at coasts and borders. See THIRD_PARTY_LICENSES.md for attribution and terms. Run npm run test:coverage for the live international sample, or node tests/coverage.js Tokyo Sydney after building to check two destinations.

## Road shapes and elevation

The game fits a shared road surface to the mapped streets and terrain. It limits grades by road class, rounds unbranched bends and keeps junction locations and one-way directions. Generated paint uses the distance along the street to continue lane markings through turns. The default centre line is yellow in the Americas and white elsewhere. These markings are estimates. The source data can omit lanes, miss a grade separation or contain gaps. Steep streets may be gentler than their real counterparts. Elevated roads use sloped collision boxes, so a tight bend can still feel different near the guard rail.

Run npm run test:roads to check Paris, Tokyo, Pittsburgh and San Francisco against live data. The check samples ground triangles and estimated deck heights along road centre lines in four 500 m squares. It reports metres of road above 15% and 25% grade and abrupt heading changes above 30 degrees between two segments of the same name and class. The standard test suite separately drives a vehicle over and under an overpass and around an elevated S-bend.

## Driving rules

The top left of the driving view shows your speed limit, the next controlled approach and the distance from the front bumper to its stop line. Use Space to brake. Press Left Arrow or Right Arrow to signal and Down Arrow for hazards. Press the same key again to switch it off. Turn signals cancel when you straighten up after a turn. Come to a complete stop near the line for one second at a stop sign. At a multi-way stop, let drivers who stopped before you go first. Follow the painted arrows on one-way streets. On amber, stop if you can safely do so. Wait for green on red, let people finish crossing and yield to crossing traffic at yield signs. A white bar on a red disc means no entry. The game records violations without taking over the controls. Escape shows the breakdown under Road rules. K saves the signal clock and record, L restores them and R resets the drive.

The State College extract includes OpenStreetMap controls and speed tags. Elsewhere the game derives sign positions, priorities and speed limits from street class and layout. Estimated controls are labelled in the HUD. Signal phases use simulation time, independently of the daylight rate. The game uses simplified road rules and has no live connection to real traffic signals. Regional exceptions, protected turns and many turn restrictions are missing. Run npm run test:signals for an offline Chrome drive at West College Avenue and South Fraser Street. Run npm run test:outage for a drive through simulated imagery service failures.

## Police pursuits

Press 5 and drive at least 27 m to start a practice chase. Hold Up Arrow for the rear view. The blue star on the minimap shows the patrol. Stay stopped near the cruiser for three seconds to pull over. Hold a lead over 100 m for six seconds to escape. The patrol follows the route you drove. Two violations within 40 seconds or three seconds at least 25 km/h over the limit also trigger a pursuit. Escape opens the toggle and outcome counts. Use V to mute vehicle effects including the bundled siren. Run npm run test:chase for the offline driving check.

Press 6 to go on duty. Follow the orange marker to a speeding car. Switch the lights and siren with 7. Stay within 25 m with the siren on for three seconds, then stop nearby for two seconds. Every other call is a fleeing driver. Keep the siren on within 18 m for six seconds or block the lane. When the marked car stops because your cruiser is in the way, keep both cars stopped for two seconds to earn a takedown. Another call starts after five seconds. Leave a 155 m gap and the target gets away. Press 6 to go off duty. The game can dispatch a target with ordinary traffic turned off.

## Drifting and racing wheels

Turn at speed, hold Shift briefly and countersteer as you release it. Gamepad B also works. The handbrake locks the rear axle. Scoring starts above 7 m/s with both rear tyres on the ground and at least nine degrees of slip. Straighten up to bank the slide. A spin or crash loses unbanked points.

Press a wheel button while the game is focused. Open Escape and scroll to Racing wheel. The game recognizes common Logitech wheel names and device IDs and also accepts manual selection. Follow the five prompts, holding each position as you record it. Check the meters, set the steering dead zone and bind buttons for reverse, handbrake, camera, look back, siren and sequential shifting. Release both pedals before driving. Calibration is local to that browser and device layout. The brake pedal never engages reverse. Hold the reverse binding and use the accelerator, or press S. Combined and independent pedal axes are supported. This uses browser gamepad input. A device that does not appear to the browser cannot be calibrated here. There is no native driver integration or force feedback.

## Airport drives

Press M. Choose SCE Airport for the apron or Runway 06 for the southwest threshold. Both work from the offline launcher. Use 4 to view the terminal, gates, jet bridges, tower, hangars, service vehicles and parked regional jets from above. Follow the yellow taxiway lines or try the runway at dusk with T. Its 2.04 km length and gentle slope follow the FAA airport diagram. The terminal and stand details are original approximations. The jets are scenery.

Live mode also reads mapped runway and taxiway lines and paved apron areas elsewhere where the layer is available. Strip widths and paint are estimates. Only State College has the custom terminal and fitted runway grade. The airfield layer is separate from the public driving and GPS network. Run npm run test:airport for the offline checks and npm run test:airport:live for State College and Los Angeles.
