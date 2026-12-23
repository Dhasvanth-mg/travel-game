// Bounds select candidates only. Coverage is decided per response, including
// at borders where adjacent providers can share a single view.
const inBox = (lon, lat, [w, s, e, n]) =>
  lon >= w && lon <= e && lat >= s && lat <= n;
const france = [
  [-5.2, 42.2, 8.25, 51.2],
  [8.5, 41.3, 9.62, 43.1],
  [-61.9, 15.8, -61, 16.6],
  [-61.3, 14.3, -60.7, 15],
  [-54.7, 2, -51.5, 5.9],
  [55.1, -21.5, 55.9, -20.8],
  [45, -13.1, 45.4, -12.6],
];
const usa = [
  [-125, 24, -66.8, 49.5],
  [-169, 51, -130, 72],
  [-161, 18.8, -154.5, 22.5],
  [-67.4, 17.8, -65.1, 18.6],
];

export const sources = {
  naip: {
    name: "USDA NAIP",
    credit: "USDA NAIP · USGS",
    pixels: 512,
    level: 17,
  },
  usgs: {
    name: "The National Map",
    credit: "USGS The National Map",
    level: 16,
  },
  ign: {
    name: "IGN France",
    credit: "© IGN France · BD ORTHO®",
    bounds: france,
    level: 17,
  },
  gsi: {
    name: "GSI Japan",
    credit: "GSI Japan · adapted aerial photos",
    bounds: [[122.8, 24, 146, 45.7]],
    level: 17,
  },
  pnoa: {
    name: "PNOA Spain",
    credit: "Obra derivada de PNOA MA (consulta 2026) CC-BY 4.0 scne.es",
    bounds: [
      [-9.4, 35.9, 4.36, 43.85],
      [-18.2, 27.6, -13.3, 29.5],
      [-5.38, 35.87, -5.26, 35.93],
      [-3.01, 35.25, -2.9, 35.33],
    ],
    level: 17,
  },
  pdok: {
    name: "PDOK Netherlands",
    credit: "Samenwerkingsverband Beeldmateriaal via PDOK · adapted",
    bounds: [[3.3, 50.72, 7.23, 53.62]],
    level: 17,
  },
  swiss: {
    name: "SWISSIMAGE",
    credit: "© swisstopo",
    bounds: [[5.94, 45.81, 10.5, 47.81]],
    level: 17,
    transient: true,
  },
  austria: {
    name: "Austria orthophoto",
    credit: "Data source: basemap.at",
    link: "https://basemap.at/",
    bounds: [[9.5, 46.35, 17.18, 49.03]],
    level: 16,
  },
  sentinel: {
    name: "Sentinel-2 · 2016",
    credit:
      "EOxCloudless https://cloudless.eox.at by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016 & 2017)",
    level: 14,
  },
  weld: {
    name: "Landsat WELD · 2000",
    credit: "Landsat WELD · 2000 · NASA GIBS",
    level: 12,
  },
};

export function imageryPlan(lon, lat, regional, online, maxZoom = 17) {
  const plan = [];
  const add = (kind, z = sources[kind].level) => plan.push({ kind, z });
  const us = usa.some((b) => inBox(lon, lat, b));
  if (!regional && maxZoom >= 16) {
    if (us) {
      if (maxZoom >= 17) add("naip");
      else add("usgs");
    }
    for (const kind of ["gsi", "pdok", "swiss", "austria", "ign", "pnoa"]) {
      const s = sources[kind];
      if ((online || !s.transient) && s.bounds.some((b) => inBox(lon, lat, b)))
        add(kind, Math.min(s.level, maxZoom));
    }
  }
  // Preserve the bundled offline regional atlas. Outside its footprint
  // both launchers can reuse previously stored worldwide imagery.
  if (regional && !online && us && maxZoom >= 12) add("weld");
  add("sentinel", Math.min(14, maxZoom));
  if (!plan.some((s) => s.kind === "weld")) add("weld", Math.min(12, maxZoom));
  return plan;
}

export function tileURL(kind, z, x, y) {
  switch (kind) {
    case "usgs":
      return (
        "https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/" +
        z +
        "/" +
        y +
        "/" +
        x
      );
    case "weld":
      return (
        "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/Landsat_WELD_CorrectedReflectance_TrueColor_Global_Annual/default/2000-12-01/GoogleMapsCompatible_Level12/" +
        z +
        "/" +
        y +
        "/" +
        x +
        ".jpeg"
      );
    case "sentinel":
      return (
        "https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/" +
        z +
        "/" +
        y +
        "/" +
        x +
        ".jpg"
      );
    case "ign":
      return (
        "https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=HR.ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&FORMAT=image/jpeg&TILEMATRIXSET=PM&TILEMATRIX=" +
        z +
        "&TILEROW=" +
        y +
        "&TILECOL=" +
        x
      );
    case "gsi":
      return (
        "https://cyberjapandata.gsi.go.jp/xyz/seamlessphoto/" +
        z +
        "/" +
        x +
        "/" +
        y +
        ".jpg"
      );
    case "swiss":
      return (
        "https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.swissimage/default/current/3857/" +
        z +
        "/" +
        x +
        "/" +
        y +
        ".jpeg"
      );
    case "austria":
      return (
        "https://maps.wien.gv.at/basemap/bmaporthofoto30cm/normal/google3857/" +
        z +
        "/" +
        y +
        "/" +
        x +
        ".jpeg"
      );
    case "pnoa":
      return (
        "https://tms-pnoa-ma.idee.es/1.0.0/pnoa-ma/" +
        z +
        "/" +
        x +
        "/" +
        (2 ** z - 1 - y) +
        ".jpeg"
      );
    case "pdok":
      return (
        "https://service.pdok.nl/hwh/luchtfotorgb/wmts/v1_0/Actueel_orthoHR/EPSG:3857/" +
        z +
        "/" +
        x +
        "/" +
        y +
        ".jpeg"
      );
    case "naip": {
      const edge = (n) => (n / 2 ** z - 0.5) * 40075016.68557849;
      const box = [edge(x), -edge(y + 1), edge(x + 1), -edge(y)]
        .map((n) => n.toFixed(5))
        .join(",");
      return (
        "https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPImagery/ImageServer/exportImage?bbox=" +
        box +
        "&bboxSR=3857&imageSR=3857&size=512,512&format=jpg&f=image"
      );
    }
    default:
      throw Error("Unknown imagery source");
  }
}

export function keyFor(kind, z, x, y) {
  // Keep existing bundled samples and earlier cache entries usable.
  const level = sources[kind].level === z ? "" : z + "-";
  return kind + "-" + level + x + "-" + y;
}

export function tilePart(i, j, level, z) {
  const factor = 2 ** (level - z),
    n = 2 ** level;
  const col = ((i % n) + n) % n;
  return {
    x: Math.floor(col / factor),
    y: Math.floor(j / factor),
    u: (col % factor) / factor,
    v: (j % factor) / factor,
    span: 1 / factor,
  };
}

export function creditFor(kinds) {
  return kinds.map((k) => sources[k].credit).join(" · ");
}
