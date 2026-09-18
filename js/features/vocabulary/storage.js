const vocabularyDatabaseName = "kiwiEnglishVocabularyV1";
const vocabularyStoreName = "words";

function openVocabularyDatabase() {
  return new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) {
      reject(new Error("IndexedDB is unavailable"));
      return;
    }

    const request = indexedDB.open(vocabularyDatabaseName, 1);

    request.onupgradeneeded = () => {
      const database = request.result;

      if (!database.objectStoreNames.contains(vocabularyStoreName)) {
        const store = database.createObjectStore(vocabularyStoreName, {
          keyPath:"id"
        });

        store.createIndex("word", "word", { unique:false });
        store.createIndex("topic", "topic", { unique:false });
        store.createIndex("createdAt", "createdAt", { unique:false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function getVocabularyWords() {
  const database = await openVocabularyDatabase();

  return new Promise((resolve, reject) => {
    const transaction = database.transaction(vocabularyStoreName, "readonly");
    const request = transaction.objectStore(vocabularyStoreName).getAll();

    request.onsuccess = () => {
      const words = request.result || [];

      words.sort((first, second) =>
        String(first.word).localeCompare(String(second.word), "en", {
          sensitivity:"base"
        })
      );

      resolve(words);
    };

    request.onerror = () => reject(request.error);
    transaction.oncomplete = () => database.close();
  });
}

async function saveVocabularyWord(word) {
  const database = await openVocabularyDatabase();

  return new Promise((resolve, reject) => {
    const transaction = database.transaction(vocabularyStoreName, "readwrite");
    transaction.objectStore(vocabularyStoreName).put(word);

    transaction.oncomplete = () => {
      database.close();
      resolve(word);
    };

    transaction.onerror = () => {
      database.close();
      reject(transaction.error);
    };
  });
}

async function deleteVocabularyWord(id) {
  const database = await openVocabularyDatabase();

  return new Promise((resolve, reject) => {
    const transaction = database.transaction(vocabularyStoreName, "readwrite");
    transaction.objectStore(vocabularyStoreName).delete(id);

    transaction.oncomplete = () => {
      database.close();
      resolve();
    };

    transaction.onerror = () => {
      database.close();
      reject(transaction.error);
    };
  });
}

function createVocabularyWordId() {
  if (crypto?.randomUUID) return crypto.randomUUID();

  return "word-" + Date.now() + "-" + Math.random().toString(16).slice(2);
}
