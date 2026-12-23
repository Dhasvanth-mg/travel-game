const database = new Promise((resolve, reject) => {
  const request = indexedDB.open("travel-game-session", 1);
  request.onupgradeneeded = () => request.result.createObjectStore("saves");
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});
export async function transfer(value, key = "last") {
  const db = await database;
  return new Promise((resolve, reject) => {
    const tx = db.transaction("saves", value ? "readwrite" : "readonly");
    const store = tx.objectStore("saves");
    const request = value ? store.put(value, key) : store.get(key);
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = () => reject(tx.error);
  });
}
export function sharedSession(button, restore, message) {
  transfer()
    .then((value) => {
      button.hidden = !value;
    })
    .catch(() => {
      button.hidden = true;
    });
  button.onclick = async () => {
    button.blur();
    try {
      const saved = await transfer();
      restore(JSON.parse(saved));
      message("Resumed last drive");
    } catch {
      message("Shared save unavailable");
    }
  };
  return async (value) => {
    try {
      await transfer(value);
      button.hidden = false;
    } catch {
      message("Saved in this launcher only");
    }
  };
}
