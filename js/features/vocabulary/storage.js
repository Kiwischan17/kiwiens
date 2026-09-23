const vocabularyDatabaseName = "kiwiEnglishVocabularyV1";
const vocabularyStoreName = "words";
const vocabularySetStoreName = "wordSets";

function openVocabularyDatabase() {
  return new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) {
      reject(new Error("IndexedDB is unavailable"));
      return;
    }

    const request = indexedDB.open(vocabularyDatabaseName, 2);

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

      if (!database.objectStoreNames.contains(vocabularySetStoreName)) {
        const setStore = database.createObjectStore(vocabularySetStoreName, {
          keyPath:"id"
        });

        setStore.createIndex("name", "name", { unique:false });
        setStore.createIndex("updatedAt", "updatedAt", { unique:false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function vocabularyGetAll(storeName) {
  const database = await openVocabularyDatabase();

  return new Promise((resolve, reject) => {
    const transaction = database.transaction(storeName, "readonly");
    const request = transaction.objectStore(storeName).getAll();

    request.onsuccess = () => resolve(request.result || []);
    request.onerror = () => reject(request.error);
    transaction.oncomplete = () => database.close();
  });
}

async function vocabularyPut(storeName, value) {
  const database = await openVocabularyDatabase();

  return new Promise((resolve, reject) => {
    const transaction = database.transaction(storeName, "readwrite");
    transaction.objectStore(storeName).put(value);

    transaction.oncomplete = () => {
      database.close();
      resolve(value);
    };

    transaction.onerror = () => {
      database.close();
      reject(transaction.error);
    };
  });
}

async function vocabularyDelete(storeName, id) {
  const database = await openVocabularyDatabase();

  return new Promise((resolve, reject) => {
    const transaction = database.transaction(storeName, "readwrite");
    transaction.objectStore(storeName).delete(id);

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

async function getVocabularyWords() {
  const words = await vocabularyGetAll(vocabularyStoreName);

  words.sort((first, second) =>
    String(first.word).localeCompare(String(second.word), "en", {
      sensitivity:"base"
    })
  );

  return words;
}

function saveVocabularyWord(word) {
  return vocabularyPut(vocabularyStoreName, word);
}

function deleteVocabularyWord(id) {
  return vocabularyDelete(vocabularyStoreName, id);
}

async function getVocabularySets() {
  const sets = await vocabularyGetAll(vocabularySetStoreName);

  sets.sort((first, second) =>
    Number(second.updatedAt || 0) - Number(first.updatedAt || 0)
  );

  return sets;
}

function saveVocabularySet(set) {
  return vocabularyPut(vocabularySetStoreName, set);
}

function deleteVocabularySet(id) {
  return vocabularyDelete(vocabularySetStoreName, id);
}

function createVocabularyWordId() {
  if (crypto?.randomUUID) return crypto.randomUUID();
  return "word-" + Date.now() + "-" + Math.random().toString(16).slice(2);
}

function createVocabularySetId() {
  if (crypto?.randomUUID) return crypto.randomUUID();
  return "set-" + Date.now() + "-" + Math.random().toString(16).slice(2);
}
