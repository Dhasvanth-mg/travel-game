import xml.etree.ElementTree as ET, json, math
root=ET.parse("region.osm")
origin=(-77.8595,40.793)
nodes={n.get("id"):[round((float(n.get("lon"))-origin[0])*84400,2),round((origin[1]-float(n.get("lat")))*111060,2)] for n in root.findall("node")}
roads=[]
blocks=[]
for way in root.findall("way"):
    tags={t.get("k"):t.get("v") for t in way.findall("tag")}
    points=[nodes[n.get("ref")] for n in way.findall("nd")]
    if "building" in tags and len(points)>3 and max(abs(v) for p in points for v in p)<340:
        blocks.append(points)
    if tags.get("highway") in "primary secondary tertiary residential unclassified trunk".split():
        for a,b in zip(points,points[1:]):
            if max(abs(v) for p in [a,b] for v in p)<400:
                roads.append([a,b,tags.get("name","")])
print(len(roads),len(blocks))
for r in sorted(roads,key=lambda r:math.dist(*r[:2]),reverse=True)[:10]:print(r)
with open("data/downtown.json","w") as f:
    json.dump(dict(origin=origin,roads=roads,blocks=blocks),f)
