import geodesic from "geographiclib-geodesic";
const earth = geodesic.Geodesic.WGS84;
const lon0 = -77.8595 - 214 / 84400,
  lat0 = 40.793 + 123 / 111060;
const norm = Math.hypot(0.695, 0.719);
const east = 0.695 / norm,
  south = 0.719 / norm;
const rad = Math.PI / 180;
export function coords(x, z) {
  const azimuth = Math.atan2(-east * x + south * z, east * z + south * x) / rad;
  const result = earth.Direct(lat0, lon0, azimuth, Math.hypot(x, z));
  return [result.lon2, result.lat2];
}
export function project(lon, lat) {
  const { azi1, s12 } = earth.Inverse(lat0, lon0, lat, lon);
  const e = Math.sin(azi1 * rad) * s12,
    n = Math.cos(azi1 * rad) * s12;
  return [-east * e + south * n, south * e + east * n];
}
export function navigation(x, z, yaw) {
  const [lon, lat] = coords(x, z);
  const [u, v] = coords(x - Math.sin(yaw) * 5, z - Math.cos(yaw) * 5);
  const bearing = (earth.Inverse(lat, lon, v, u).azi1 + 360) % 360;
  return { lat, lon, bearing };
}
// Keep neighboring raster samples on the same side of the date line.
export function unwrap(u, reference, period) {
  return u + Math.round((reference - u) / period) * period;
}
