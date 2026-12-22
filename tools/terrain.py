"""Resample USGS 3DEP onto the rotated district grid (Pillow required)."""
import json
import math
from pathlib import Path
from urllib.request import urlretrieve
from PIL import Image

url = ("https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/"
       "ImageServer/exportImage?bbox=-77.873,40.782,-77.847,40.804&bboxSR=4326"
       "&imageSR=4326&size=221,221&format=tiff&pixelType=F32"
       "&interpolation=RSP_BilinearInterpolation&f=image")
Path("cache").mkdir(exist_ok=True)
path = Path("cache/district.tif")
if not path.exists():
    urlretrieve(url, path)
image = Image.open(path)
assert image.size == (221,221) and image.mode == "F"

def sample(x,z):
    east = -.695*x + .719*z - 214
    south = -.719*x - .695*z - 123
    u = 110 + (east/84400+.0005)*221/.026
    v = 110 + south/111060*221/.022
    assert 0 <= u < 220 and 0 <= v < 220
    return sum(image.getpixel((i,j))*(1-abs(u-i))*(1-abs(v-j))
               for i in (int(u),int(u)+1) for j in (int(v),int(v)+1))

base = sample(0,0)
def grade(x,z):
    # Level the pavilion and spawn pad and blend into surrounding relief.
    weight = min(1,max(0,(math.hypot(x-7,z)-16)/20))
    return round((sample(x,z)-base)*weight,2)

grid = [[grade(x,z) for z in range(600,-601,-10)] for x in range(-600,601,10)]
assert all(-100 < h < 100 for row in grid for h in row)
Path("data/terrain.json").write_text(json.dumps(dict(base=base,grid=grid)))
print(base,min(map(min,grid)),max(map(max,grid)))
