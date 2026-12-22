const limit = 128 * 1024 * 1024;
let connection;
function open() {
  return (connection ??= new Promise((resolve, reject) => {
    const req = indexedDB.open("travel-game-geography", 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore("tiles");
      req.result.createObjectStore("sizes");
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }));
}
function result(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
export async function cached(key) {
  try {
    const db = await open();
    return await result(db.transaction("tiles").objectStore("tiles").get(key));
  } catch {
    return undefined;
  }
}
export async function inventory() {
  const db = await open();
  const rows = await result(
    db.transaction("sizes").objectStore("sizes").getAll(),
  );
  return {
    count: rows.length,
    bytes: rows.reduce((sum, row) => sum + row.bytes, 0),
  };
}
// Serialize capacity checks and payload writes in a single transaction.
// Inspect only metadata, never all cached raster and vector bytes.
async function change(action) {
  const db = await open();
  const tx = db.transaction(["tiles", "sizes"], "readwrite");
  const done = new Promise((resolve, reject) => {
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error);
  });
  action(tx.objectStore("tiles"), tx.objectStore("sizes"));
  await done;
}
export function clearCache() {
  return change((tiles, sizes) => {
    tiles.clear();
    sizes.clear();
  });
}
export async function remember(key, data) {
  if (!data.byteLength || data.byteLength > limit) return;
  try {
    await change((tiles, sizes) => {
      const req = sizes.getAll();
      req.onsuccess = () => {
        const rows = req.result
          .filter((r) => r.key !== key)
          .sort((a, b) => a.time - b.time);
        let bytes = rows.reduce((n, r) => n + r.bytes, data.byteLength);
        for (const row of rows) {
          if (bytes <= limit) break;
          tiles.delete(row.key);
          sizes.delete(row.key);
          bytes -= row.bytes;
        }
        tiles.put(data, key);
        sizes.put({ key, time: Date.now(), bytes: data.byteLength }, key);
      };
    });
  } catch (e) {
    console.warn("Could not retain geographic data", e.message);
  }
}
