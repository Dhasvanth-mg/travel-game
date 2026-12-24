"""Extract the small State College sample. Run from the repository root."""
import json
from pathlib import Path
import xml.etree.ElementTree as ET

root = ET.parse("region.osm")
origin = (-77.8595, 40.793)
nodes = {}
controls = []
trees, lamps, ways, crossings = [], [], [], []
roads, blocks, floors = [], [], []


def tags(element):
    return {tag.get("k"): tag.get("v") for tag in element.findall("tag")}


for node in root.findall("node"):
    east = round((float(node.get("lon")) - origin[0]) * 84400, 2)
    south = round((origin[1] - float(node.get("lat"))) * 111060, 2)
    point = [east, south]
    nodes[node.get("id")] = point
    props = tags(node)
    if props.get("highway") in ("traffic_signals", "stop", "give_way"):
        controls.append([point, props["highway"]])
    if props.get("highway") == "crossing":
        crossings.append(point)
    if props.get("natural") == "tree":
        trees.append(point)
    if props.get("highway") == "street_lamp":
        lamps.append(point)

for way in root.findall("way"):
    props = tags(way)
    points = [nodes[n.get("ref")] for n in way.findall("nd")]
    if ("building" in props and len(points) > 3
            and (max(abs(v) for p in points for v in p) < 340
                 or way.get("id") in ("431253547","431253563"))):
        ways.append(int(way.get("id")))
        blocks.append(points)
        levels = props.get("building:levels", "")
        floors.append(int(levels) if levels.isdecimal() and 0 < int(levels) <= 100 else None)
    if props.get("highway") in "primary secondary tertiary residential unclassified trunk".split():
        for a, b in zip(points, points[1:]):
            if max(abs(v) for p in [a, b] for v in p) < 400:
                lanes = props.get("lanes", "")
                direction = props.get("oneway")
                if direction == "-1":
                    a, b = b, a
                profile = {
                    "kind": props["highway"],
                    "oneway": direction in ("yes", "1", "true", "-1"),
                    "lanes": int(lanes) if lanes.isdecimal() else None,
                }
                speed = props.get("maxspeed", "")
                if speed.endswith(" mph") and speed[:-4].isdecimal():
                    profile["mph"] = int(speed[:-4])
                level = props.get("layer", "0")
                roads.append([a, b, props.get("name", ""),
                              int(level) if level.lstrip("-").isdecimal() else 0, profile])

print(len(roads), "segments,", len(blocks), "buildings,", sum(map(bool, floors)),
      "known floor counts,", len(trees), "trees,", len(lamps), "lamps")
Path("data/downtown.json").write_text(json.dumps(dict(
    origin=origin, roads=roads, blocks=blocks, floors=floors, trees=trees, lamps=lamps, ways=ways, crossings=crossings, controls=controls
)), encoding="utf8")

