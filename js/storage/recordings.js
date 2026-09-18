function openRecordingDatabase() {
  return new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) {
      reject(new Error("IndexedDB is unavailable"));
      return;
    }

    const request = indexedDB.open(
      recordingDatabaseName,
      1
    );

    request.onupgradeneeded = event => {
      const database = event.target.result;

      if (
        !database.objectStoreNames.contains(
          recordingStoreName
        )
      ) {
        database.createObjectStore(
          recordingStoreName,
          { keyPath:"id" }
        );
      }
    };

    request.onsuccess = () =>
      resolve(request.result);

    request.onerror = () =>
      reject(request.error);

    request.onblocked = () =>
      reject(new Error("Recording database is blocked"));
  });
}

async function savePracticeRecording(recording) {
  const database = await openRecordingDatabase();

  return new Promise((resolve, reject) => {
    const transaction = database.transaction(
      recordingStoreName,
      "readwrite"
    );

    transaction
      .objectStore(recordingStoreName)
      .put(recording);

    transaction.oncomplete = () => {
      database.close();
      resolve(true);
    };

    transaction.onerror = () => {
      const error = transaction.error;
      database.close();
      reject(error);
    };

    transaction.onabort = () => {
      const error = transaction.error;
      database.close();
      reject(error);
    };
  });
}

async function getPracticeRecordings() {
  const database = await openRecordingDatabase();

  return new Promise((resolve, reject) => {
    const transaction = database.transaction(
      recordingStoreName,
      "readonly"
    );

    const request = transaction
      .objectStore(recordingStoreName)
      .getAll();

    request.onsuccess = () => {
      const recordings = request.result || [];

      recordings.sort(
        (first, second) =>
          second.createdAt - first.createdAt
      );

      resolve(recordings);
    };

    request.onerror = () =>
      reject(request.error);

    transaction.oncomplete = () =>
      database.close();
  });
}

async function getPracticeRecording(id) {
  const database = await openRecordingDatabase();

  return new Promise((resolve, reject) => {
    const transaction = database.transaction(
      recordingStoreName,
      "readonly"
    );

    const request = transaction
      .objectStore(recordingStoreName)
      .get(id);

    request.onsuccess = () =>
      resolve(request.result || null);

    request.onerror = () =>
      reject(request.error);

    transaction.oncomplete = () =>
      database.close();
  });
}

async function deletePracticeRecording(id) {
  const database = await openRecordingDatabase();

  return new Promise((resolve, reject) => {
    const transaction = database.transaction(
      recordingStoreName,
      "readwrite"
    );

    transaction
      .objectStore(recordingStoreName)
      .delete(id);

    transaction.oncomplete = () => {
      database.close();
      resolve(true);
    };

    transaction.onerror = () => {
      const error = transaction.error;
      database.close();
      reject(error);
    };
  });
}

