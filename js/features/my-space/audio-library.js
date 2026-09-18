function openAudioLibraryDatabase() {
  return new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) {
      reject(new Error("IndexedDB is unavailable"));
      return;
    }

    const request = indexedDB.open(audioLibraryDatabaseName, 1);

    request.onupgradeneeded = event => {
      const database = event.target.result;

      if (!database.objectStoreNames.contains(audioLibraryStoreName)) {
        database.createObjectStore(audioLibraryStoreName, { keyPath:"id" });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("Audio library is blocked"));
  });
}

async function putAudioLibraryItem(item) {
  const database = await openAudioLibraryDatabase();

  return new Promise((resolve, reject) => {
    const transaction = database.transaction(audioLibraryStoreName, "readwrite");
    transaction.objectStore(audioLibraryStoreName).put(item);

    transaction.oncomplete = () => {
      database.close();
      resolve(item);
    };

    transaction.onerror = () => {
      const error = transaction.error;
      database.close();
      reject(error);
    };
  });
}

async function getAudioLibraryItems() {
  const database = await openAudioLibraryDatabase();

  return new Promise((resolve, reject) => {
    const transaction = database.transaction(audioLibraryStoreName, "readonly");
    const request = transaction.objectStore(audioLibraryStoreName).getAll();

    request.onsuccess = () => {
      const items = request.result || [];
      items.sort((first, second) =>
        (second.lastUsedAt || second.createdAt || 0) -
        (first.lastUsedAt || first.createdAt || 0)
      );
      resolve(items);
    };

    request.onerror = () => reject(request.error);
    transaction.oncomplete = () => database.close();
  });
}

async function getAudioLibraryItem(id) {
  const database = await openAudioLibraryDatabase();

  return new Promise((resolve, reject) => {
    const transaction = database.transaction(audioLibraryStoreName, "readonly");
    const request = transaction.objectStore(audioLibraryStoreName).get(id);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error);
    transaction.oncomplete = () => database.close();
  });
}

async function deleteAudioLibraryItem(id) {
  const database = await openAudioLibraryDatabase();

  return new Promise((resolve, reject) => {
    const transaction = database.transaction(audioLibraryStoreName, "readwrite");
    transaction.objectStore(audioLibraryStoreName).delete(id);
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

function createAudioLibraryId() {
  if (window.crypto?.randomUUID) return crypto.randomUUID();
  return `audio-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function formatAudioDuration(value) {
  const total = Math.max(0, Math.round(Number(value) || 0));
  const minutes = Math.floor(total / 60);
  const seconds = String(total % 60).padStart(2, "0");
  return `${minutes}:${seconds}`;
}

function audioSourceLabel(type) {
  return ({
    ai:"AI Voice",
    original:"Audio gốc",
    edited:"Đã chỉnh sửa"
  })[type] || "Audio";
}

async function saveAudioToLibrary(data) {
  const items = await getAudioLibraryItems();
  const duplicate = data.sourceKey
    ? items.find(item => item.sourceKey === data.sourceKey)
    : null;

  const now = Date.now();
  const item = {
    id:duplicate?.id || data.id || createAudioLibraryId(),
    name:data.name || duplicate?.name || "Untitled audio",
    blob:data.blob || duplicate?.blob,
    sourceType:data.sourceType || duplicate?.sourceType || "original",
    sourceKey:data.sourceKey || duplicate?.sourceKey || "",
    passage:data.passage ?? duplicate?.passage ?? "",
    voice:data.voice ?? duplicate?.voice ?? "",
    style:data.style ?? duplicate?.style ?? "",
    playbackRate:Number(data.playbackRate || duplicate?.playbackRate || 1),
    duration:Number(data.duration || duplicate?.duration || 0),
    createdAt:duplicate?.createdAt || data.createdAt || now,
    lastUsedAt:data.lastUsedAt || duplicate?.lastUsedAt || now,
    useCount:Number(duplicate?.useCount || data.useCount || 0)
  };

  await putAudioLibraryItem(item);
  await renderAudioLibrary();
  return item;
}

function clearMySpaceLibraryUrls() {
  mySpaceLibraryUrls.forEach(url => URL.revokeObjectURL(url));
  mySpaceLibraryUrls = [];
}

let currentAudioLibraryFilter = "all";

async function renderAudioLibrary(filter = currentAudioLibraryFilter) {
  const list = $("#myAudioLibraryList");
  const count = $("#audioLibraryCount");
  if (!list || !count) return;

  try {
    clearMySpaceLibraryUrls();
    const allItems = await getAudioLibraryItems();
    count.textContent = `${allItems.length} audio`;

    const items = filter === "all"
      ? allItems
      : allItems.filter(item => item.sourceType === filter);

    if (!items.length) {
      list.innerHTML = `
        <div class="my-recordings-empty">
          ${allItems.length
            ? "Chưa có audio thuộc nhóm này."
            : "Chưa có audio nào được lưu."}
        </div>
      `;
      return;
    }

    list.innerHTML = items.map(item => {
      const url = URL.createObjectURL(item.blob);
      mySpaceLibraryUrls.push(url);

      const timestamp = item.lastUsedAt || item.createdAt;
      const dateText = new Intl.DateTimeFormat("vi-VN", {
        dateStyle:"medium",
        timeStyle:"short"
      }).format(new Date(timestamp));

      const activityText = item.useCount > 0
        ? `Dùng gần nhất ${dateText} · ${item.useCount} lần`
        : `Đã lưu ${dateText}`;

      return `
        <article class="audio-library-card">
          <div class="audio-library-main">
            <div class="audio-library-heading">
              <div>
                <strong>${escapeHtml(item.name)}</strong>
                <span>${escapeHtml(activityText)}</span>
              </div>
              <span class="audio-source-tag">${escapeHtml(audioSourceLabel(item.sourceType))}</span>
            </div>

            <audio
              controls
              preload="metadata"
              src="${url}"
              data-library-rate="${Number(item.playbackRate || 1)}"
            ></audio>

            <div class="audio-library-meta">
              ${formatAudioDuration(item.duration)}
              ${item.playbackRate && item.playbackRate !== 1
                ? ` · tốc độ luyện ${item.playbackRate.toFixed(2)}×`
                : ""}
              ${item.voice ? ` · ${escapeHtml(item.voice)}` : ""}
            </div>
          </div>

          <div class="audio-library-actions">
            <button class="btn audio-library-use" type="button" data-use-library-audio="${escapeHtml(item.id)}">Sử dụng</button>
            <button class="btn" type="button" data-edit-library-audio="${escapeHtml(item.id)}">Chỉnh sửa</button>
            <button class="btn danger" type="button" data-delete-library-audio="${escapeHtml(item.id)}">Xóa</button>
          </div>
        </article>
      `;
    }).join("");

    list.querySelectorAll("audio[data-library-rate]").forEach(audio => {
      audio.playbackRate = Number(audio.dataset.libraryRate || 1);
    });
  } catch (error) {
    console.error("Could not load audio library:", error);
    count.textContent = "0 audio";
    list.innerHTML = `
      <div class="my-recordings-empty">
        Không thể mở Audio Library trên thiết bị này.
      </div>
    `;
  }
}

async function recordAudioLibraryUse(item) {
  if (!item?.id) return;
  await putAudioLibraryItem({
    ...item,
    lastUsedAt:Date.now(),
    useCount:Number(item.useCount || 0) + 1
  });
}

async function useAudioLibraryItem(id) {
  try {
    const item = await getAudioLibraryItem(id);
    if (!item) {
      setStatus("Không tìm thấy audio này.");
      return;
    }

    await applyAudioBlobToPractice(item);
    await recordAudioLibraryUse(item);
    renderAudioLibrary();
  } catch (error) {
    console.error("Could not use saved audio:", error);
    setStatus("Không thể sử dụng audio này.");
  }
}

async function saveCurrentOriginalToMySpace() {
  if (!currentOriginalBlob) {
    setStatus("Chưa có audio gốc để lưu.");
    return;
  }

  const button = $("#saveOriginalToSpace");
  button.disabled = true;
  button.textContent = "Đang lưu…";

  try {
    await saveAudioToLibrary({
      name:currentOriginalName || "Audio mẫu",
      blob:currentOriginalBlob,
      sourceType:practiceAudioType === "ai" ? "ai" : "original",
      passage:$("#text").value.trim(),
      playbackRate:currentOriginalPlaybackRate,
      duration:$("#originalAudio").duration || 0
    });

    button.textContent = "✓ Đã lưu My Space";
    button.classList.add("audio-save-confirmed");
    setStatus("Đã lưu audio vào My Space.", true);
  } catch (error) {
    console.error("Could not save original audio:", error);
    button.disabled = false;
    button.textContent = "Lưu vào My Space";
    setStatus("Không thể lưu audio trên thiết bị này.");
  }
}

