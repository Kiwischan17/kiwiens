function openAudioDatabase() {
  return new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) {
      reject(new Error("Persistent storage is unavailable"));
      return;
    }

    const request = indexedDB.open(
      audioDatabaseName,
      1
    );

    request.onupgradeneeded = event => {
      const database = event.target.result;

      if (!database.objectStoreNames.contains(audioStoreName)) {
        database.createObjectStore(
          audioStoreName,
          { keyPath:"id" }
        );
      }
    };

    request.onsuccess = () =>
      resolve(request.result);

    request.onerror = () =>
      reject(request.error);
  });
}

async function getStoredAudio(cacheKey) {
  try {
    const database = await openAudioDatabase();

    return await new Promise(resolve => {
      const transaction = database.transaction(
        audioStoreName,
        "readonly"
      );

      const request = transaction
        .objectStore(audioStoreName)
        .get(cacheKey);

      request.onsuccess = () =>
        resolve(request.result?.blob || null);

      request.onerror = () => resolve(null);

      transaction.oncomplete = () =>
        database.close();
    });
  } catch {
    return null;
  }
}

async function saveStoredAudio(cacheKey, audioBlob) {
  try {
    const database = await openAudioDatabase();

    await new Promise(resolve => {
      const transaction = database.transaction(
        audioStoreName,
        "readwrite"
      );

      transaction
        .objectStore(audioStoreName)
        .put({
          id:cacheKey,
          blob:audioBlob,
          savedAt:Date.now()
        });

      transaction.oncomplete = resolve;
      transaction.onerror = resolve;
    });

    database.close();
    return true;
  } catch {
    return false;
  }
}

