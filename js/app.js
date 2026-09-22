const $ = selector => document.querySelector(selector);

const appRoutes = {
  home:"screenHome",
  exams:"screenExams",
  skills:"screenSkills",
  speaking:"screenSpeaking",
  listening:"screenListening",
  dictation:"screenDictation",
  practice:"screenPractice",
  practiceLab:"screenPracticeLab",
  vocabulary:"screenVocabulary",
  mySpace:"screenMySpace"
};

const routeTitles = {
  home:"Kiwi's English · Learning Workspace",
  exams:"Khóa học · Kiwi's English",
  skills:"TOEIC · Kiwi's English",
  speaking:"TOEIC Speaking · Kiwi's English",
  listening:"TOEIC Listening · Kiwi's English",
  dictation:"Dictation Studio · Kiwi's English",
  practice:"Read Aloud Studio · Kiwi's English",
  practiceLab:"Practice Lab · Kiwi's English",
  vocabulary:"Vocabulary Lab · Kiwi's English",
  mySpace:"My Space · Kiwi's English"
};

const routeGroups = {
  home:"home",
  exams:"exams",
  skills:"exams",
  speaking:"exams",
  listening:"exams",
  dictation:"exams",
  practice:"practiceLab",
  practiceLab:"practiceLab",
  vocabulary:"practiceLab",
  mySpace:"mySpace"
};

function showMySpaceOverview() {
  const overview = $("#mySpaceOverview");
  const recordingsView = $("#mySpaceRecordingsView");
  const audioView = $("#mySpaceAudioView");

  overview?.classList.remove("hidden");
  recordingsView?.classList.add("hidden");
  audioView?.classList.add("hidden");
}

async function showRecordingsLibrary() {
  const overview = $("#mySpaceOverview");
  const recordingsView = $("#mySpaceRecordingsView");
  const audioView = $("#mySpaceAudioView");

  overview?.classList.add("hidden");
  recordingsView?.classList.remove("hidden");
  audioView?.classList.add("hidden");

  await renderMySpaceRecordings();
  window.scrollTo({ top:0, behavior:"smooth" });
}

async function showAudioLibrary() {
  const overview = $("#mySpaceOverview");
  const recordingsView = $("#mySpaceRecordingsView");
  const audioView = $("#mySpaceAudioView");

  overview?.classList.add("hidden");
  recordingsView?.classList.add("hidden");
  audioView?.classList.remove("hidden");

  await renderAudioLibrary();
  window.scrollTo({ top:0, behavior:"smooth" });
}

function showScreen(route, updateHistory = true) {
  if (!appRoutes[route]) route = "home";

  const leavingPractice =
    $("#screenPractice").classList.contains("active") &&
    route !== "practice";

  const leavingDictation =
    $("#screenDictation")?.classList.contains("active") &&
    route !== "dictation";

  if (leavingPractice) {
    stopPlayback();

    if (sentenceRecorder?.state === "recording") {
      sentenceRecorder.stop();
    }

    setRecordPanelOpen(false);
  }

  if (leavingDictation && typeof dictationStopAudio === "function") {
    dictationStopAudio();
  }

  document
    .querySelectorAll(".app-screen")
    .forEach(screen => {
      screen.classList.toggle(
        "active",
        screen.id === appRoutes[route]
      );
    });

  document
    .querySelectorAll(".topbar .nav-button")
    .forEach(button => {
      const active =
        button.dataset.route === routeGroups[route];

      button.classList.toggle("active", active);
    });

  document.title = routeTitles[route];

  if (route === "mySpace") {
    showMySpaceOverview();
    renderMySpaceRecordings();
    renderAudioLibrary();
  }

  if (route === "dictation" && typeof initDictation === "function") {
    initDictation();
  }

  if (
    updateHistory &&
    window.location.hash !== `#${route}`
  ) {
    history.pushState({ route }, "", `#${route}`);
  }

  window.scrollTo({ top:0, behavior:"smooth" });
}

document.addEventListener("click", event => {
  const routeButton =
    event.target.closest("[data-route]");

  if (!routeButton) return;

  event.preventDefault();
  showScreen(routeButton.dataset.route);
});

window.addEventListener("popstate", () => {
  showScreen(
    window.location.hash.slice(1) || "home",
    false
  );
});
const sample = `Next week, local school children will show off their singing skills at the Maple County Fair. School choirs and glee clubs from Riverdale, Oakton and Lakeview will perform. Afterwards, viewers will vote for the best performance. The winning singers will receive a trip to Chicago, where they'll compete in the state championships. Good luck to all!`;

let voices = [];
let sentences = [];
let guides = [];
let current = 0;
const sentenceRecordings = new Map();
let recordPanelOpen = false;

let sentenceRecorder = null;
let sentenceRecordStream = null;
let sentenceRecordChunks = [];
let sentenceRecordIndex = -1;
let activeMode = "free";

let originalAudioUrl = "";
let aiObjectUrl = "";
let currentOriginalBlob = null;
let currentOriginalName = "";
let currentOriginalPlaybackRate = 1;

let lastWholeAiBlob = null;
let lastWholeAiText = "";
let lastGeneratedAiBlob = null;
let lastGeneratedAiText = "";
let lastGeneratedAiLibraryId = "";
let practiceAudioType = "";

let segmentTimer = null;
let shadowToken = 0;
let aiRetryTimer = null;
let aiCooldownUntil = 0;
let aiAbortController = null;
let aiAdminPassword = (() => {
  try {
    return sessionStorage.getItem("kiwiAiAdminPassword") || "";
  } catch {
    return "";
  }
})();
let aiUnlimitedMode = Boolean(aiAdminPassword);
let segments = [];

const aiCache = new Map();
const audioDatabaseName = "kiwiEnglishAudioV1";
const audioStoreName = "generatedAudio";
const savedKeyName = "toeicCoachGeminiKeyV1";
const recordingDatabaseName = "kiwiEnglishRecordingsV1";
const recordingStoreName = "practiceRecordings";
const audioLibraryDatabaseName = "kiwiEnglishAudioLibraryV1";
const audioLibraryStoreName = "audioItems";
let mySpaceRecordingUrls = [];
let mySpaceLibraryUrls = [];
let audioEditorItem = null;
let audioEditorUrl = "";
let audioEditorPreviewTimer = null;

const stopWords = new Set(`
  a an the and or but so yet for nor of to in on at by from with
  as into onto over under is am are was were be been being do does
  did have has had will would shall should can could may might must
  this that these those it its they them their we our you your he
  his she her i my me who whom whose where when why how than then
  if since while during about after before all any some many much
  more most very also just not no
`.trim().split(/\s+/));

function escapeHtml(value) {
  return String(value ?? "").replace(
    /[&<>'"]/g,
    character => ({
      "&":"&amp;",
      "<":"&lt;",
      ">":"&gt;",
      "'":"&#39;",
      '"':"&quot;"
    })[character]
  );
}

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

function encodeAudioBufferToWav(audioBuffer, startSeconds, endSeconds) {
  const sampleRate = audioBuffer.sampleRate;
  const channels = audioBuffer.numberOfChannels;
  const startFrame = Math.max(0, Math.floor(startSeconds * sampleRate));
  const endFrame = Math.min(audioBuffer.length, Math.ceil(endSeconds * sampleRate));
  const frameCount = Math.max(1, endFrame - startFrame);
  const bytesPerSample = 2;
  const dataSize = frameCount * channels * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeText = (offset, value) => {
    for (let index = 0; index < value.length; index++) {
      view.setUint8(offset + index, value.charCodeAt(index));
    }
  };

  writeText(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeText(8, "WAVE");
  writeText(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * channels * bytesPerSample, true);
  view.setUint16(32, channels * bytesPerSample, true);
  view.setUint16(34, 16, true);
  writeText(36, "data");
  view.setUint32(40, dataSize, true);

  const channelData = Array.from(
    { length:channels },
    (_, channel) => audioBuffer.getChannelData(channel)
  );
  let offset = 44;

  for (let frame = startFrame; frame < endFrame; frame++) {
    for (let channel = 0; channel < channels; channel++) {
      const sample = Math.max(-1, Math.min(1, channelData[channel][frame] || 0));
      view.setInt16(
        offset,
        sample < 0 ? sample * 0x8000 : sample * 0x7fff,
        true
      );
      offset += bytesPerSample;
    }
  }

  return new Blob([buffer], { type:"audio/wav" });
}

async function buildEditedAudioBlob() {
  if (!audioEditorItem?.blob) throw new Error("Không có audio để chỉnh sửa");

  const player = $("#audioEditorPlayer");
  const start = Number($("#audioEditorStart").value);
  const end = Number($("#audioEditorEnd").value);
  const duration = Number(player.duration || audioEditorItem.duration || 0);

  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start) {
    throw new Error("Mốc bắt đầu và kết thúc chưa hợp lệ.");
  }

  if (duration && end > duration + 0.05) {
    throw new Error("Mốc kết thúc vượt quá thời lượng audio.");
  }

  if (start <= 0.01 && (!duration || end >= duration - 0.05)) {
    return audioEditorItem.blob;
  }

  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) throw new Error("Trình duyệt chưa hỗ trợ cắt audio.");

  const context = new AudioContextClass();
  try {
    const arrayBuffer = await audioEditorItem.blob.arrayBuffer();
    const decoded = await context.decodeAudioData(arrayBuffer.slice(0));
    return encodeAudioBufferToWav(decoded, start, end);
  } finally {
    await context.close();
  }
}

function closeAudioEditor() {
  const player = $("#audioEditorPlayer");
  player.pause();

  if (audioEditorPreviewTimer) {
    clearInterval(audioEditorPreviewTimer);
    audioEditorPreviewTimer = null;
  }

  player.removeAttribute("src");
  player.load();

  if (audioEditorUrl) URL.revokeObjectURL(audioEditorUrl);
  audioEditorUrl = "";
  audioEditorItem = null;
  $("#audioEditorOverlay").classList.add("hidden");
  document.body.style.overflow = "";
}

function openAudioEditor(item) {
  if (!item?.blob) {
    setStatus("Không có audio để chỉnh sửa.");
    return;
  }

  audioEditorItem = { ...item };
  const player = $("#audioEditorPlayer");

  if (audioEditorUrl) URL.revokeObjectURL(audioEditorUrl);
  audioEditorUrl = URL.createObjectURL(item.blob);
  player.src = audioEditorUrl;
  player.playbackRate = Number(item.playbackRate || 1);
  $("#audioEditorRate").value = String(item.playbackRate || 1);
  $("#audioEditorStart").value = "0";
  $("#audioEditorEnd").value = String(Number(item.duration || 0).toFixed(1));
  $("#audioEditorTitle").textContent = item.name || "Chỉnh sửa audio";
  $("#audioEditorMessage").textContent = "";
  $("#saveEditedAudio").disabled = false;
  $("#saveEditedAudio").textContent = "Lưu thành bản mới";
  $("#useEditedAudio").disabled = false;
  $("#useEditedAudio").textContent = "Sử dụng ngay";
  $("#audioEditorOverlay").classList.remove("hidden");
  document.body.style.overflow = "hidden";

  player.onloadedmetadata = () => {
    const duration = Number(player.duration || item.duration || 0);
    $("#audioEditorEnd").value = duration.toFixed(1);
    $("#audioEditorStart").max = duration.toFixed(1);
    $("#audioEditorEnd").max = duration.toFixed(1);
  };

  player.load();
}

async function openSavedAudioEditor(id) {
  try {
    const item = await getAudioLibraryItem(id);
    if (!item) throw new Error("Audio not found");
    openAudioEditor(item);
  } catch (error) {
    console.error("Could not open audio editor:", error);
    setStatus("Không thể mở audio này để chỉnh sửa.");
  }
}

async function saveEditedAudioCopy() {
  const button = $("#saveEditedAudio");
  button.disabled = true;
  button.textContent = "Đang xử lý…";

  try {
    const blob = await buildEditedAudioBlob();
    const start = Number($("#audioEditorStart").value);
    const end = Number($("#audioEditorEnd").value);
    const rate = Number($("#audioEditorRate").value);

    await saveAudioToLibrary({
      name:`Clip · ${audioEditorItem.name || "Audio"}`,
      blob,
      sourceType:"edited",
      passage:audioEditorItem.passage || $("#text").value.trim(),
      playbackRate:rate,
      duration:(end - start),
      voice:audioEditorItem.voice || "",
      style:audioEditorItem.style || ""
    });

    $("#audioEditorMessage").textContent =
      "Đã lưu thành một bản mới trong My Space → Audio Library.";
    button.textContent = "✓ Đã lưu";
    setStatus("Đã lưu bản audio đã chỉnh sửa.", true);
  } catch (error) {
    $("#audioEditorMessage").textContent = error.message || "Không thể chỉnh sửa audio.";
    button.disabled = false;
    button.textContent = "Lưu thành bản mới";
  }
}

async function useEditedAudioNow() {
  const button = $("#useEditedAudio");
  button.disabled = true;
  button.textContent = "Đang xử lý…";

  try {
    const blob = await buildEditedAudioBlob();
    const start = Number($("#audioEditorStart").value);
    const end = Number($("#audioEditorEnd").value);

    const item = {
      ...audioEditorItem,
      id:"",
      blob,
      name:`Clip · ${audioEditorItem.name || "Audio"}`,
      sourceType:"edited",
      playbackRate:Number($("#audioEditorRate").value),
      duration:end - start
    };

    closeAudioEditor();
    await applyAudioBlobToPractice(item);
  } catch (error) {
    $("#audioEditorMessage").textContent = error.message || "Không thể sử dụng đoạn audio.";
  } finally {
    button.disabled = false;
    button.textContent = "Sử dụng ngay";
  }
}

async function applyAudioBlobToPractice(item) {
  if (!item?.blob) return;

  if (item.passage) $("#text").value = item.passage;
  showScreen("practice");

  if ($("#text").value.trim()) analyze();

  stopPlayback();
  if (originalAudioUrl) URL.revokeObjectURL(originalAudioUrl);

  currentOriginalBlob = item.blob;
  currentOriginalName = item.name || "Audio Library";
  currentOriginalPlaybackRate = Number(item.playbackRate || 1);
  practiceAudioType = item.sourceType === "ai" ? "ai" : "uploaded";
  originalAudioUrl = URL.createObjectURL(item.blob);

  const audio = $("#originalAudio");
  audio.src = originalAudioUrl;
  audio.playbackRate = currentOriginalPlaybackRate;
  audio.classList.remove("hidden");
  audio.load();

  $("#originalAudioFile").value = "";
  $("#originalAudioName").textContent = currentOriginalName;
  $("#originalBadge").textContent = item.sourceType === "ai"
    ? "Đang sử dụng AI"
    : item.sourceType === "edited"
      ? "Đang dùng bản chỉnh sửa"
      : "Đang ưu tiên";
  $("#originalBadge").classList.remove("hidden");
  $("#removeOriginalAudio").classList.remove("hidden");
  $("#saveOriginalToSpace").classList.remove("hidden");
  $("#editOriginalAudio").classList.remove("hidden");

  if (item.id) {
    $("#saveOriginalToSpace").disabled = true;
    $("#saveOriginalToSpace").textContent = "✓ Đã lưu My Space";
    $("#saveOriginalToSpace").classList.add("audio-save-confirmed");
  } else {
    $("#saveOriginalToSpace").disabled = false;
    $("#saveOriginalToSpace").textContent = "Lưu vào My Space";
    $("#saveOriginalToSpace").classList.remove("audio-save-confirmed");
  }
  $("#segmentPanel").classList.remove("hidden");

  audio.onloadedmetadata = () => {
    audio.playbackRate = currentOriginalPlaybackRate;
    estimateSegments();
    setStatus(
      `Đã sử dụng “${currentOriginalName}” trong Read Aloud.`,
      true
    );
  };
}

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

function createRecordingId() {
  if (window.crypto?.randomUUID) {
    return crypto.randomUUID();
  }

  return `recording-${Date.now()}-${Math.random()
    .toString(16)
    .slice(2)}`;
}

async function saveCurrentRecordingToMySpace() {
  const recording = sentenceRecordings.get(current);

  if (!recording?.blob) {
    setStatus("Chưa có bản thu để lưu.");
    return;
  }

  if (recording.savedId) {
    setStatus("Bản thu này đã có trong My Space.", true);
    return;
  }

  const recordingData = {
    id:createRecordingId(),
    blob:recording.blob,
    sentence:sentences[current] || "",
    passage:$("#text").value.trim(),
    sentenceNumber:current + 1,
    mimeType:recording.blob.type || "audio/webm",
    createdAt:Date.now()
  };

  const saveButton = $("#saveRecordingToSpace");

  if (saveButton) {
    saveButton.disabled = true;
    saveButton.textContent = "Đang lưu…";
  }

  try {
    await savePracticeRecording(recordingData);

    sentenceRecordings.set(current, {
      ...recording,
      savedId:recordingData.id
    });

    renderRecordCompare();
    await renderMySpaceRecordings();
    setStatus("Đã lưu bản thu vào My Space.", true);
  } catch (error) {
    console.error("Could not save recording:", error);
    renderRecordCompare();
    setStatus("Không thể lưu bản thu trên thiết bị này.");
  }
}

function clearMySpaceAudioUrls() {
  mySpaceRecordingUrls.forEach(url => {
    URL.revokeObjectURL(url);
  });

  mySpaceRecordingUrls = [];
}

async function renderMySpaceRecordings() {
  const list = $("#myRecordingsList");
  const count = $("#recordingCount");

  if (!list || !count) return;

  try {
    clearMySpaceAudioUrls();

    const recordings = await getPracticeRecordings();
    count.textContent = `${recordings.length} bản`;

    if (!recordings.length) {
      list.innerHTML = `
        <div class="my-recordings-empty">
          Chưa có bản thu nào được lưu.
        </div>
      `;
      return;
    }

    list.innerHTML = recordings.map(recording => {
      const audioUrl = URL.createObjectURL(recording.blob);
      mySpaceRecordingUrls.push(audioUrl);

      const dateText = new Intl.DateTimeFormat(
        "vi-VN",
        {
          dateStyle:"medium",
          timeStyle:"short"
        }
      ).format(new Date(recording.createdAt));

      return `
        <article class="my-recording-card">
          <div class="my-recording-top">
            <div class="my-recording-info">
              <strong>${escapeHtml(recording.sentence)}</strong>
              <span>Đã lưu lúc ${escapeHtml(dateText)}</span>
            </div>

            <i class="my-recording-number">
              Câu ${recording.sentenceNumber}
            </i>
          </div>

          <audio
            controls
            preload="metadata"
            src="${audioUrl}"
          ></audio>

          <div class="my-recording-actions">
            <button
              class="btn my-recording-open"
              type="button"
              data-open-recording="${escapeHtml(recording.id)}"
            >
              Luyện lại
            </button>

            <button
              class="btn my-recording-delete"
              type="button"
              data-delete-recording="${escapeHtml(recording.id)}"
            >
              Xóa
            </button>
          </div>
        </article>
      `;
    }).join("");
  } catch (error) {
    console.error("Could not load recordings:", error);
    count.textContent = "0 bản";
    list.innerHTML = `
      <div class="my-recordings-empty">
        Không thể mở danh sách bản thu trên thiết bị này.
      </div>
    `;
  }
}

async function openSavedRecording(id) {
  try {
    const savedRecording = await getPracticeRecording(id);

    if (!savedRecording) {
      setStatus("Không tìm thấy bản thu này.");
      return;
    }

    $("#text").value =
      savedRecording.passage || savedRecording.sentence;

    showScreen("practice");
    analyze();
    setRecordPanelOpen(true);

    let targetIndex = sentences.findIndex(
      sentence =>
        sentence.trim() === savedRecording.sentence.trim()
    );

    if (targetIndex < 0) {
      targetIndex = Math.max(
        0,
        Math.min(
          savedRecording.sentenceNumber - 1,
          sentences.length - 1
        )
      );
    }

    const oldRecording = sentenceRecordings.get(targetIndex);

    if (oldRecording?.url) {
      URL.revokeObjectURL(oldRecording.url);
    }

    sentenceRecordings.set(targetIndex, {
      blob:savedRecording.blob,
      url:URL.createObjectURL(savedRecording.blob),
      savedId:savedRecording.id
    });

    selectSentence(targetIndex);
    setStatus("Đã mở bản thu từ My Space.", true);
  } catch (error) {
    console.error("Could not open recording:", error);
    setStatus("Không thể mở bản thu này.");
  }
}

function splitSentences(text) {
  const marker = "∯";

  const protectedText = text
    .replace(
      /\b([AP])\.M\./gi,
      (_, letter) => `${letter}${marker}M${marker}`
    )
    .replace(
      /\b(Mr|Mrs|Ms|Dr|Prof|St)\./gi,
      (_, title) => `${title}${marker}`
    )
    .replace(
      /\b(\d+)\.(\d+)\b/g,
      (_, left, right) => `${left}${marker}${right}`
    );

  return (
    protectedText.match(/[^.!?]+(?:[.!?]+|$)/g) || []
  )
    .map(sentence =>
      sentence.replaceAll(marker, ".").trim()
    )
    .filter(Boolean);
}

function isVowel(character) {
  return /[aeiou]/i.test(character);
}

function isConsonant(character) {
  return /[bcdfghjklmnpqrstvwxyz]/i.test(character);
}

function wordsOf(text) {
  return (
    text.match(
      /[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g
    ) || []
  );
}

function classify(sentence) {
  const question = /\?$/.test(sentence);

  const yesNoQuestion =
    /^(am|is|are|was|were|do|does|did|have|has|can|could|will|would|should|may|might|must)\b/i
      .test(sentence);

  const hasList =
    (sentence.match(/,/g) || []).length &&
    /\b(and|or)\b/i.test(sentence);

  if (question) {
    return {
      label:yesNoQuestion
        ? "Câu hỏi Yes/No"
        : "Câu hỏi thông tin",
      end:yesNoQuestion ? "↗" : "↘"
    };
  }

  if (
    /^(join us|come|visit|discover|enjoy|don't miss)\b/i
      .test(sentence)
  ) {
    return { label:"Lời mời", end:"↘" };
  }

  if (
    /^(please|remember to|be sure to|make sure to)\b/i
      .test(sentence)
  ) {
    return { label:"Lời đề nghị", end:"↘" };
  }

  if (/!$/.test(sentence)) {
    return { label:"Cảm thán", end:"↘!" };
  }

  if (hasList) {
    return { label:"Liệt kê", end:"↘" };
  }

  if (
    /\b(but|however|although|yet|instead)\b/i
      .test(sentence)
  ) {
    return { label:"Tương phản", end:"↘" };
  }

  if (
    /^(next|today|tomorrow|this|on |at |starting|afterwards|later|soon)\b/i
      .test(sentence)
  ) {
    return { label:"Thông báo", end:"↘" };
  }

  return { label:"Thông tin", end:"↘" };
}

function stressSet(sentence) {
  const words = wordsOf(sentence);

  const actionWords = new Set(`
    join show vote win receive compete offer register expect start
    perform visit call order save discover attend bring return open
    close submit contact reserve
  `.trim().split(/\s+/));

  const ranking = words.map((word, index) => {
    const lower = word
      .toLowerCase()
      .replace(/['’]s$/, "");

    let score = stopWords.has(lower) ? 0 : 2;

    if (word.length >= 7) score++;
    if (/[A-Z]/.test(word[0]) && index > 0) score += 2;
    if (/\d/.test(word)) score += 3;

    if (
      actionWords.has(
        lower.replace(/s$|ed$|ing$/, "")
      )
    ) {
      score += 2;
    }

    return { index, score };
  });

  const amount = Math.max(
    2,
    Math.min(
      7,
      Math.round(words.length / 3.5)
    )
  );

  return new Set(
    ranking
      .sort((a,b) => b.score - a.score)
      .slice(0, amount)
      .map(item => item.index)
  );
}

function renderMarked(sentence, index) {
  const stressedWords = stressSet(sentence);
  const guide = guides[index];

  let wordIndex = 0;

  const chunks = sentence.split(
    /(?<=[,;:])\s+/
  );

  return chunks.map((chunk, chunkIndex) => {
    const tokens =
      chunk.match(
        /[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*|[^A-Za-z0-9]+/g
      ) || [];

    let html = "";

    for (
      let tokenIndex = 0;
      tokenIndex < tokens.length;
      tokenIndex++
    ) {
      const token = tokens[tokenIndex];

      const isWord =
        /^[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*$/
          .test(token);

      if (!isWord) {
        html += escapeHtml(token);
        continue;
      }

      const lower = token.toLowerCase();

      const className =
        stressedWords.has(wordIndex++)
          ? "stress"
          : stopWords.has(lower)
            ? "weak"
            : "";

      const canLookUp = /[A-Za-z]/.test(token);

      if (canLookUp) {
        const dictionaryWord = lower.replace(/’/g, "'");

        html += `
          <button
            class="dictionary-word ${className}"
            type="button"
            data-dictionary-word="${escapeHtml(dictionaryWord)}"
            title="Tra ${escapeHtml(token)} trên Cambridge Dictionary"
          >${escapeHtml(token)}</button>
        `;
      } else {
        html += `
          <span class="${className}">
            ${escapeHtml(token)}
          </span>
        `;
      }

      // Tìm từ tiếp theo
      let nextWord = "";
      let separator = "";

      for (
        let nextIndex = tokenIndex + 1;
        nextIndex < tokens.length;
        nextIndex++
      ) {
        const nextToken = tokens[nextIndex];

        const nextIsWord =
          /^[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*$/
            .test(nextToken);

        if (nextIsWord) {
          nextWord = nextToken;
          break;
        }

        separator += nextToken;
      }

      if (!nextWord) continue;

      const lastCharacter =
        token.replace(/[^A-Za-z]/g, "").slice(-1);

      const firstCharacter =
        nextWord.replace(/[^A-Za-z]/g, "").charAt(0);

      // Chỉ nối khi hai từ cách nhau bằng khoảng trắng,
      // không nối qua dấu phẩy, chấm, hai chấm...
      const noPunctuation =
        /^\s+$/.test(separator);

      if (
        noPunctuation &&
        isConsonant(lastCharacter) &&
        isVowel(firstCharacter)
      ) {
        html += '<b class="linking">‿</b>';
      }
    }

    const isLastChunk =
      chunkIndex === chunks.length - 1;

    const arrow = isLastChunk
      ? guide.end
      : guide.label === "Liệt kê"
        ? "↗"
        : "→";

    const pause = isLastChunk
      ? ""
      : ' <b class="slash">/</b> ';

    return `
      ${html}
      <span class="tone">${arrow}</span>
      ${pause}
    `;
  }).join("");
}

function openCambridgeDictionary(word) {
  const cleanWord = String(word || "")
    .trim()
    .toLowerCase()
    .replace(/’/g, "'");

  if (!cleanWord) return;

  const dictionaryUrl =
    "https://dictionary.cambridge.org/dictionary/english/" +
    encodeURIComponent(cleanWord);

  const popupWidth = 940;
  const popupHeight = 760;
  const left = Math.max(
    0,
    Math.round((window.screen.width - popupWidth) / 2)
  );
  const top = Math.max(
    0,
    Math.round((window.screen.height - popupHeight) / 2)
  );

  const popup = window.open(
    dictionaryUrl,
    "kiwiCambridgeDictionary",
    `popup=yes,width=${popupWidth},height=${popupHeight},left=${left},top=${top},resizable=yes,scrollbars=yes`
  );

  if (popup) {
    popup.focus();
    return;
  }

  window.open(
    dictionaryUrl,
    "_blank",
    "noopener,noreferrer"
  );
}

function stopSentenceRecordStream() {
  if (!sentenceRecordStream) return;

  sentenceRecordStream
    .getTracks()
    .forEach(track => track.stop());

  sentenceRecordStream = null;
}

function setRecordPanelOpen(shouldOpen) {
  if (
    !shouldOpen &&
    sentenceRecorder?.state === "recording"
  ) {
    setStatus("Hãy dừng ghi âm trước khi đóng Record & Compare.");
    return;
  }

  recordPanelOpen = Boolean(shouldOpen);

  const panel = $("#recordPanel");
  const layout = $("#practiceFocusLayout");
  const toggleButton = $("#toggleRecordPanel");

  panel?.classList.toggle("hidden", !recordPanelOpen);
  layout?.classList.toggle("record-closed", !recordPanelOpen);

  if (toggleButton) {
    toggleButton.setAttribute(
      "aria-expanded",
      String(recordPanelOpen)
    );

    toggleButton.textContent = recordPanelOpen
      ? "Đóng Record & Compare"
      : "Mở Record & Compare";
  }

  if (recordPanelOpen) {
    renderRecordCompare();

    if (window.innerWidth <= 1050) {
      panel?.scrollIntoView({
        behavior:"smooth",
        block:"start"
      });
    }
  }
}

function renderRecordCompare() {
  const panel = $("#recordCompare");

  if (!sentences.length) {
    panel.classList.add("hidden");
    return;
  }

  panel.classList.remove("hidden");

  $("#recordSentenceTitle").textContent =
    `Luyện đọc câu ${current + 1}`;

  const sentenceText = $("#recordSentenceText");

  if (sentenceText) {
    sentenceText.innerHTML = guides[current]
      ? renderMarked(sentences[current], current)
      : escapeHtml(sentences[current] || "");
  }

  const idle = $("#recordIdle");
  const recordingState = $("#recordingState");
  const result = $("#recordResult");
  const startButton = $("#startSentenceRecording");
  const saveButton = $("#saveRecordingToSpace");

  const isRecording =
    sentenceRecorder?.state === "recording";

  const isCurrentRecording =
    isRecording &&
    sentenceRecordIndex === current;

  const savedRecording =
    sentenceRecordings.get(current);

  idle.classList.toggle(
    "hidden",
    isCurrentRecording || Boolean(savedRecording)
  );

  recordingState.classList.toggle(
    "hidden",
    !isCurrentRecording
  );

  result.classList.toggle(
    "hidden",
    !savedRecording
  );

  startButton.disabled =
    isRecording && !isCurrentRecording;

  if (savedRecording) {
    $("#userRecordingAudio").src =
      savedRecording.url;
  } else {
    $("#userRecordingAudio")
      .removeAttribute("src");
  }

  if (saveButton) {
    const isSaved = Boolean(savedRecording?.savedId);

    saveButton.disabled = !savedRecording || isSaved;
    saveButton.textContent = isSaved
      ? "Đã lưu vào My Space"
      : "Lưu vào My Space";
  }
}

async function startSentenceRecording() {
  if (!sentences.length) return;

  if (
    !navigator.mediaDevices?.getUserMedia ||
    !window.MediaRecorder
  ) {
    setStatus(
      "Trình duyệt này chưa hỗ trợ ghi âm. Hãy mở web bằng Chrome hoặc Edge."
    );

    return;
  }

  if (sentenceRecorder?.state === "recording") {
    setStatus(
      "Một câu khác đang được ghi âm."
    );

    return;
  }

  try {
    sentenceRecordStream =
      await navigator.mediaDevices.getUserMedia({
        audio:true
      });

    sentenceRecordIndex = current;
    sentenceRecordChunks = [];

    sentenceRecorder =
      new MediaRecorder(sentenceRecordStream);

    sentenceRecorder.ondataavailable = event => {
      if (event.data.size > 0) {
        sentenceRecordChunks.push(event.data);
      }
    };

    sentenceRecorder.onstop = () => {
      const recordedIndex =
        sentenceRecordIndex;

      const mimeType =
        sentenceRecorder.mimeType ||
        "audio/webm";

      const blob = new Blob(
        sentenceRecordChunks,
        { type:mimeType }
      );

      const oldRecording =
        sentenceRecordings.get(recordedIndex);

      if (oldRecording?.url) {
        URL.revokeObjectURL(
          oldRecording.url
        );
      }

      const url =
        URL.createObjectURL(blob);

      sentenceRecordings.set(
        recordedIndex,
        { blob, url }
      );

      stopSentenceRecordStream();

      sentenceRecorder = null;
      sentenceRecordChunks = [];
      sentenceRecordIndex = -1;

      renderRecordCompare();

      setStatus(
        `Đã ghi âm câu ${recordedIndex + 1}.`,
        true
      );
    };

    sentenceRecorder.start();

    renderRecordCompare();

    setStatus(
      `Đang ghi âm câu ${current + 1}…`
    );
  } catch (error) {
    stopSentenceRecordStream();

    setStatus(
      error?.name === "NotAllowedError"
        ? "Bạn chưa cho phép sử dụng microphone."
        : "Không mở được microphone."
    );
  }
}

function stopSentenceRecording() {
  if (
    sentenceRecorder?.state === "recording"
  ) {
    sentenceRecorder.stop();
  }
}

function deleteCurrentRecording() {
  const recording =
    sentenceRecordings.get(current);

  if (recording?.url) {
    URL.revokeObjectURL(recording.url);
  }

  sentenceRecordings.delete(current);

  renderRecordCompare();

  setStatus(
    `Đã xóa bản thu câu ${current + 1}.`
  );
}

function recordCurrentSentenceAgain() {
  deleteCurrentRecording();
  startSentenceRecording();
}

function renderGuide() {
  if (!sentences.length) {
    $("#guide").innerHTML =
      '<span class="empty">Chưa có câu nào.</span>';

    return;
  }

  $("#guide").innerHTML = sentences.map(
    (sentence, index) => `
      <div class="sentence" data-i="${index}">
        <div class="sentence-text">
          <span class="tone-badge">
            ${guides[index].label}
          </span>

          ${renderMarked(sentence, index)}
        </div>

        <div class="sentence-actions">
          <button
            class="btn sentence-play"
            data-play="${index}"
          >
            ▶ Nghe câu ${index + 1}
          </button>
        </div>
      </div>
    `
  ).join("");

  document
    .querySelectorAll(".sentence")
    .forEach(element => {
      element.onclick = event => {
        if (
          event.target.closest("[data-dictionary-word]")
        ) {
          return;
        }

        const playButton =
          event.target.closest("[data-play]");

        if (playButton) {
          event.stopPropagation();

          playSentence(
            Number(playButton.dataset.play),
            playButton
          );

          return;
        }

        selectSentence(
          Number(element.dataset.i)
        );
      };
    });

  selectSentence(
    Math.min(current, sentences.length - 1)
  );
}

function analyze() {
  const text = $("#text").value.trim();

  if (
    practiceAudioType === "ai" &&
    lastWholeAiText &&
    text !== lastWholeAiText
  ) {
    removeOriginalAudio();
  }
  
  if (
     lastWholeAiText &&
     text !== lastWholeAiText
  ) {
    $("#useAiAudio")
    .classList.add("hidden");

    $("#useAiAudio").disabled = false;

    $("#useAiAudio").textContent =
    "Sử dụng để luyện tập";
  }
  
  if (!text) {
    setStatus("Vui lòng nhập đoạn văn cần luyện.");
    return;
  }

  sentences = splitSentences(text);
  guides = sentences.map(classify);
  current = 0;

  renderGuide();

  const originalAudio = $("#originalAudio");

  if (
    originalAudioUrl &&
    Number.isFinite(originalAudio.duration)
  ) {
    estimateSegments();
  }

  setStatus(
    `Đã tách thành ${sentences.length} câu. `,
    true
  );
}

function selectSentence(index) {
  if (!sentences.length) return;

  current =
    (index + sentences.length) %
    sentences.length;

  document
    .querySelectorAll(".sentence")
    .forEach((element, position) => {
      element.classList.toggle(
        "active",
        position === current
      );
    });

  document
    .querySelectorAll(".segment-row")
    .forEach((element, position) => {
      element.classList.toggle(
        "active",
        position === current
      );
    });

  document
    .querySelector(".sentence.active")
    ?.scrollIntoView({
      behavior:"smooth",
      block:"nearest"
    });

  renderRecordCompare();

}

function setStatus(message, good = false) {
  const element = $("#status");

  element.textContent = message;
  element.className =
    "status" + (good ? " good" : "");

  element.classList.toggle(
    "hidden",
    !message
  );
}

function stopMedia() {
  speechSynthesis.cancel();

  $("#aiAudio").pause();
  $("#originalAudio").pause();

  if (segmentTimer) {
    clearInterval(segmentTimer);
    segmentTimer = null;
  }
}

function stopPlayback() {
  shadowToken++;
  stopMedia();
}

function loadOriginalAudio(file) {
  if (!file) return;

  practiceAudioType = "uploaded";
  currentOriginalBlob = file;
  currentOriginalName = file.name;
  currentOriginalPlaybackRate = 1;

  const useButton =
    $("#useAiAudio");

  if (
    lastWholeAiBlob &&
    lastWholeAiText === $("#text").value.trim()
  ) {
    useButton.classList.remove("hidden");
    useButton.disabled = false;
    useButton.textContent =
      "Sử dụng để luyện tập";
  }

  stopPlayback();

  if (originalAudioUrl) {
    URL.revokeObjectURL(originalAudioUrl);
  }

  originalAudioUrl =
    URL.createObjectURL(file);

  const audio = $("#originalAudio");

  audio.src = originalAudioUrl;
  audio.playbackRate = 1;
  audio.classList.remove("hidden");
  audio.load();

  $("#originalAudioName").textContent =
    file.name;

  $("#originalBadge").classList.remove("hidden");
  $("#removeOriginalAudio").classList.remove("hidden");
  $("#saveOriginalToSpace").classList.remove("hidden");
  $("#saveOriginalToSpace").classList.remove("audio-save-confirmed");
  $("#saveOriginalToSpace").disabled = false;
  $("#saveOriginalToSpace").textContent = "Lưu vào My Space";
  $("#editOriginalAudio").classList.remove("hidden");

  audio.onloadedmetadata = () => {
    if (!sentences.length) {
      analyze();
    }

    estimateSegments();

    $("#segmentPanel").classList.remove("hidden");

    setStatus(
      "Đã thêm audio mẫu và ước lượng mốc từng câu. " +
      "Nếu lệch, chỉnh số giây bên dưới.",
      true
    );
  };
}

function removeOriginalAudio() {
  stopPlayback();

  const audio = $("#originalAudio");

  audio.removeAttribute("src");
  audio.load();
  audio.classList.add("hidden");

  if (originalAudioUrl) {
    URL.revokeObjectURL(originalAudioUrl);
  }

  originalAudioUrl = "";
  currentOriginalBlob = null;
  currentOriginalName = "";
  currentOriginalPlaybackRate = 1;
  segments = [];
  practiceAudioType = "";

  const useButton =
    $("#useAiAudio");

  if (
    lastWholeAiBlob &&
    lastWholeAiText === $("#text").value.trim()
  ) {
    useButton.classList.remove("hidden");
    useButton.disabled = false;
    useButton.textContent =
      "Sử dụng để luyện tập";
  }

  $("#originalAudioFile").value = "";
  $("#originalAudioName").textContent =
    "Chưa thêm audio";

  $("#originalBadge").classList.add("hidden");
  $("#removeOriginalAudio").classList.add("hidden");
  $("#saveOriginalToSpace").classList.add("hidden");
  $("#saveOriginalToSpace").classList.remove("audio-save-confirmed");
  $("#saveOriginalToSpace").disabled = false;
  $("#saveOriginalToSpace").textContent = "Lưu vào My Space";
  $("#editOriginalAudio").classList.add("hidden");
  $("#segmentPanel").classList.add("hidden");

  setStatus("Đã xóa audio mẫu.");
}

function estimateSegments() {
  const audio = $("#originalAudio");

  if (
    !originalAudioUrl ||
    !sentences.length ||
    !Number.isFinite(audio.duration)
  ) {
    return;
  }

  const weights = sentences.map(sentence => {
    const wordCount =
      wordsOf(sentence).length;

    const pauseCount =
      (sentence.match(/[,;:]/g) || []).length;

    return Math.max(
      1,
      wordCount + pauseCount * 0.55 + 1
    );
  });

  const totalWeight = weights.reduce(
    (total, weight) => total + weight,
    0
  );

  let cursor = 0;

  segments = weights.map((weight, index) => {
    const start =
      cursor / totalWeight * audio.duration;

    cursor += weight;

    const end =
      index === weights.length - 1
        ? audio.duration
        : cursor / totalWeight * audio.duration;

    return {
      start:Number(start.toFixed(2)),
      end:Number(end.toFixed(2))
    };
  });

  renderSegments();
}

function renderSegments() {
  if (!segments.length) return;

  $("#segmentList").innerHTML =
    segments.map((segment, index) => `
      <div
        class="segment-row ${
          index === current ? "active" : ""
        }"
      >
        <div class="segment-title">
          <b>Câu ${index + 1}</b>
          · ${escapeHtml(sentences[index])}
        </div>

        <input
          type="number"
          min="0"
          step=".05"
          value="${segment.start.toFixed(2)}"
          data-start="${index}"
          title="Giây bắt đầu"
        >

        <input
          type="number"
          min="0"
          step=".05"
          value="${segment.end.toFixed(2)}"
          data-end="${index}"
          title="Giây kết thúc"
        >

        <button
          class="btn segment-play"
          data-segment-play="${index}"
        >
          ▶ Thử
        </button>
      </div>
    `).join("");

  document
    .querySelectorAll("[data-start]")
    .forEach(input => {
      input.onchange = () => {
        const index =
          Number(input.dataset.start);

        segments[index].start =
          Math.max(0, Number(input.value) || 0);
      };
    });

  document
    .querySelectorAll("[data-end]")
    .forEach(input => {
      input.onchange = () => {
        const index =
          Number(input.dataset.end);

        segments[index].end =
          Math.max(0, Number(input.value) || 0);
      };
    });

  document
    .querySelectorAll("[data-segment-play]")
    .forEach(button => {
      button.onclick = () => {
        const index =
          Number(button.dataset.segmentPlay);

        selectSentence(index);
        playOriginalSegment(index);
      };
    });
}

function playOriginalSegment(index, rate = currentOriginalPlaybackRate) {
  return new Promise(async resolve => {
    const audio = $("#originalAudio");
    const segment = segments[index];

    if (!originalAudioUrl || !segment) {
      setStatus(
        "Chưa có mốc audio cho câu này."
      );

      resolve();
      return;
    }

    stopMedia();
    selectSentence(index);

    audio.playbackRate = rate;
    audio.currentTime =
      Math.max(0, segment.start);

    try {
      await audio.play();
    } catch {
      setStatus(
        "Bấm ▶ trên thanh audio một lần rồi thử lại."
      );

      resolve();
      return;
    }

    setStatus(
      `Đang nghe audio mẫu · câu ${index + 1}/` +
      `${sentences.length}`,
      true
    );

    segmentTimer = setInterval(() => {
      if (
        audio.currentTime >= segment.end ||
        audio.ended
      ) {
        audio.pause();

        clearInterval(segmentTimer);
        segmentTimer = null;

        resolve();
      }
    }, 30);
  });
}

function playOriginalWhole() {
  stopPlayback();

  const audio = $("#originalAudio");

  audio.playbackRate = currentOriginalPlaybackRate;
  audio.currentTime = 0;

  audio.play()
    .then(() => {
      setStatus(
        "Đang phát toàn bộ audio mẫu.",
        true
      );
    })
    .catch(() => {
      setStatus(
        "Bấm ▶ trên thanh audio để cho phép phát."
      );
    });
}

function markBoundary(type) {
  if (!segments.length) return;

  const currentTime =
    Number(
      $("#originalAudio")
        .currentTime
        .toFixed(2)
    );

  if (type === "start") {
    segments[current].start =
      Math.min(
        currentTime,
        segments[current].end
      );
  } else {
    segments[current].end =
      Math.max(
        currentTime,
        segments[current].start
      );
  }

  renderSegments();
  selectSentence(current);

  setStatus(
    `Đã đặt ${
      type === "start" ? "đầu" : "cuối"
    } câu ${current + 1} tại ` +
    `${currentTime.toFixed(2)} giây.`,
    true
  );
}

function setMode(mode) {
  activeMode = mode;

  const usingAI = mode === "ai";

  $("#freePanel").classList.toggle(
    "hidden",
    usingAI
  );

  $("#aiPanel").classList.toggle(
    "hidden",
    !usingAI
  );

  $("#freeMode").classList.toggle(
    "active",
    !usingAI
  );

  $("#aiMode").classList.toggle(
    "active",
    usingAI
  );
}

function loadVoices() {
  voices = speechSynthesis.getVoices();

  const list = [
    ...voices.filter(
      voice => /^en-US/i.test(voice.lang)
    ),

    ...voices.filter(
      voice =>
        /^en/i.test(voice.lang) &&
        !/^en-US/i.test(voice.lang)
    )
  ];

  $("#voice").innerHTML = list.length
    ? list.map(voice => `
        <option value="${voices.indexOf(voice)}">
          ${escapeHtml(voice.name)}
          · ${voice.lang}
          ${
            /natural|online|neural/i.test(voice.name)
              ? " ★"
              : ""
          }
        </option>
      `).join("")
    : '<option value="">Không tìm thấy giọng English</option>';

  const bestVoice = [
    /ava.*online/i,
    /natural/i,
    /aria/i,
    /jenny/i,
    /google us english/i
  ]
    .map(pattern =>
      [...$("#voice").options].find(
        option =>
          pattern.test(option.textContent)
      )
    )
    .find(Boolean);

  if (bestVoice) {
    $("#voice").value = bestVoice.value;
  }
}

function chosenVoice() {
  return (
    voices[Number($("#voice").value)] ||
    voices.find(
      voice => /^en-US/i.test(voice.lang)
    ) ||
    null
  );
}

function utter(text, customRate) {
  return new Promise(resolve => {
    const speech =
      new SpeechSynthesisUtterance(text);

    speech.lang = "en-US";
    speech.voice = chosenVoice();

    speech.rate =
      customRate ?? Number($("#rate").value);

    speech.pitch =
      Number($("#pitch").value);

    speech.onend = resolve;
    speech.onerror = resolve;

    speechSynthesis.speak(speech);
  });
}

async function speakText(text, customRate) {
  stopPlayback();

  const token = shadowToken;
  const repeat =
    Number($("#repeat").value);

  for (let index = 0; index < repeat; index++) {
    if (token !== shadowToken) return;

    await utter(text, customRate);
  }
}

function aiStyleInstructions(style) {
  const instructions = {
    toeic:
      "Speak like a professional TOEIC Speaking model answer. " +
      "Use natural American English, moderate pace, clear consonants, " +
      "smooth connected speech, meaningful stress, short pauses, " +
      "and natural intonation.",

    announcer:
      "Speak like a friendly American event announcer. " +
      "Be energetic, confident and inviting without sounding theatrical.",

    warm:
      "Speak in a warm, approachable American English voice " +
      "with conversational rhythm and gentle emphasis.",

    slow:
      "Speak in a natural American accent at a slow practice pace, " +
      "with slightly longer pauses between thought groups."
  };

  return instructions[style];
}

function pcmBase64ToWav(
  base64,
  sampleRate = 24000
) {
  const raw = atob(base64);
  const pcm = new Uint8Array(raw.length);

  for (let index = 0; index < raw.length; index++) {
    pcm[index] = raw.charCodeAt(index);
  }

  const buffer =
    new ArrayBuffer(44 + pcm.length);

  const view = new DataView(buffer);

  const writeText = (offset, text) => {
    for (
      let index = 0;
      index < text.length;
      index++
    ) {
      view.setUint8(
        offset + index,
        text.charCodeAt(index)
      );
    }
  };

  writeText(0, "RIFF");
  view.setUint32(4, 36 + pcm.length, true);

  writeText(8, "WAVE");
  writeText(12, "fmt ");

  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);

  writeText(36, "data");
  view.setUint32(40, pcm.length, true);

  new Uint8Array(buffer, 44).set(pcm);

  return new Blob(
    [buffer],
    { type:"audio/wav" }
  );
}

function setAiStatus(message, good = false) {
  if (aiRetryTimer) {
    clearInterval(aiRetryTimer);
    aiRetryTimer = null;
  }

  $("#aiStatus").textContent = message;

  $("#aiStatus").className =
    "status" + (good ? " good" : "");
}

function rememberAiPassword(password) {
  aiAdminPassword = password;
  aiUnlimitedMode = Boolean(password);

  try {
    if (password) {
      sessionStorage.setItem("kiwiAiAdminPassword", password);
    } else {
      sessionStorage.removeItem("kiwiAiAdminPassword");
    }
  } catch {}
}

function setAiAccessDisplay({ used = 0, limit = 2, unlimited = false } = {}) {
  aiUnlimitedMode = Boolean(unlimited && aiAdminPassword);

  if (aiUnlimitedMode) {
    $("#aiAccessTitle").textContent = "AI Voice không giới hạn";
    $("#aiUsageText").textContent =
      "Chế độ quản trị đang bật trong tab này.";
    $("#openAiPassword").textContent = "Khóa lại";
    return;
  }

  const safeLimit = Number.isFinite(Number(limit)) ? Number(limit) : 2;
  const safeUsed = Math.min(
    Number.isFinite(Number(used)) ? Number(used) : 0,
    safeLimit
  );

  $("#aiAccessTitle").textContent = "Free AI Voice";
  $("#aiUsageText").textContent =
    `Còn ${Math.max(safeLimit - safeUsed, 0)}/${safeLimit} lượt tạo trên trình duyệt này.`;
  $("#openAiPassword").textContent = "Mở không giới hạn";
}

function updateAiUsageFromHeaders(response) {
  const usedHeader =
    response.headers.get("X-AI-Free-Used");

  const limitHeader =
    response.headers.get("X-AI-Free-Limit");

  const unlimitedHeader =
    response.headers.get("X-AI-Unlimited");

  if (
    usedHeader === null ||
    limitHeader === null
  ) {
    return;
  }

  const used = Number(usedHeader);
  const limit = Number(limitHeader);
  const unlimited =
    unlimitedHeader === "true";

  if (
    Number.isFinite(used) &&
    Number.isFinite(limit)
  ) {
    setAiAccessDisplay({
      used,
      limit,
      unlimited
    });
  }
}

async function verifyAiAccess(password, quiet = false) {
  const response = await fetch("/api/generate-audio", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      action: "verify-password",
      adminPassword: password
    })
  });

  if (!response.ok) {
    rememberAiPassword("");
    setAiAccessDisplay();
    if (!quiet) {
      $("#aiPasswordMessage").textContent = "Password không đúng.";
      $("#aiPasswordMessage").className = "ai-password-message";
    }
    return false;
  }

  rememberAiPassword(password);
  updateAiUsageFromHeaders(response);
  $("#aiPasswordPanel").classList.add("hidden");
  $("#aiAdminPassword").value = "";
  $("#aiPasswordMessage").textContent = "";
  setAiStatus("Đã mở chế độ tạo AI Voice không giới hạn.", true);
  return true;
}

async function refreshAiUsage() {
  try {
    if (aiAdminPassword) {
      const verified = await verifyAiAccess(aiAdminPassword, true);
      if (verified) return;
    }

    const response = await fetch("/api/generate-audio", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "status" })
    });

    if (!response.ok) throw new Error("Không kiểm tra được lượt AI");
    const data = await response.json();
    setAiAccessDisplay(data);
  } catch {
    $("#aiUsageText").textContent =
      "Chưa thể kiểm tra số lượt. Thử lại sau.";
  }
}

function showFriendlyAiError(
  error,
  retryAction = null
) {
  if (aiRetryTimer) {
    clearInterval(aiRetryTimer);
    aiRetryTimer = null;
  }

  const rawMessage =
    String(error?.message || "");

  const isFreeLimit =
    error?.code === "AI_FREE_LIMIT";

  const isQuotaError =
    !isFreeLimit && (error?.status === 429 ||
    /quota|rate.?limit|resource_exhausted|too many requests/i
      .test(rawMessage));

  const isKeyError =
    error?.status === 401 ||
    error?.status === 403 ||
    /api key|permission|unauthorized|forbidden/i
      .test(rawMessage);

  const isNetworkError =
    /failed to fetch|network|internet/i
      .test(rawMessage);

  let title = "Chưa tạo được audio";
  let description =
    "Có một lỗi nhỏ khi tạo giọng đọc. Thử lại sau nhé.";
  let kind = "other";

  if (isFreeLimit) {
    title = "Đã dùng hết lượt AI Voice miễn phí";
    description =
      "Nhập password để tiếp tục, hoặc dùng giọng miễn phí.";
    kind = "free-limit";
  } else if (isQuotaError) {
    title = "AI Voice tạm đạt giới hạn";
    description =
      "Lượt tạo giọng miễn phí sẽ sớm khả dụng trở lại. " +
      "Audio đã tạo trước đó vẫn được giữ nguyên.";
    kind = "quota";
  } else if (isKeyError) {
    title = "Không kết nối được AI Voice";
    description =
      "API key chưa đúng, đã hết hiệu lực hoặc chưa được cấp quyền.";
    kind = "key";
  } else if (isNetworkError) {
    title = "Mất kết nối Internet";
    description =
      "Kiểm tra mạng rồi thử tạo audio lại nhé.";
    kind = "network";
  }

  const retryMatch =
    rawMessage.match(
      /retry in\s+([\d.]+)s/i
    );

  let seconds = retryMatch
    ? Math.ceil(Number(retryMatch[1]))
    : isQuotaError
      ? 60
      : 0;

  if (isQuotaError) {
    aiCooldownUntil = Math.max(
      aiCooldownUntil,
      Date.now() + seconds * 1000
    );
  }

  const canRetry =
    typeof retryAction === "function" &&
    kind !== "key" &&
    kind !== "free-limit";

  const status = $("#aiStatus");

  status.className = "status ai-error";

  status.innerHTML = `
    <div class="ai-error-content">
      <div class="ai-error-mark" aria-hidden="true">
        <i></i><i></i><i></i><i></i><i></i>
      </div>

      <div>
        <div class="ai-error-title">
          ${escapeHtml(title)}
        </div>

        <div class="ai-error-text">
          ${escapeHtml(description)}
        </div>

        <div class="ai-error-actions">
          ${
            canRetry
              ? `
                <button
                  class="retry-pill"
                  id="retryAiButton"
                  type="button"
                  ${seconds > 0 ? "disabled" : ""}
                ></button>
              `
              : ""
          }

          <button
            class="retry-pill fallback"
            id="useFreeVoiceFromError"
            type="button"
          >
            Chuyển sang giọng miễn phí
          </button>
        </div>
      </div>
    </div>
  `;

  const freeButton =
    $("#useFreeVoiceFromError");

  freeButton.onclick = () => {
    setMode("free");

    setAiStatus(
      "Đã chuyển sang giọng miễn phí. Có thể tiếp tục luyện ngay.",
      true
    );

    setStatus(
      "Đã chuyển sang giọng đọc miễn phí.",
      true
    );
  };

  const retryButton =
    $("#retryAiButton");

  if (retryButton) {
    retryButton.onclick = async () => {
      if (retryButton.disabled) return;

      setAiStatus("Đang thử tạo lại audio…");
      await retryAction();
    };

    const updateCountdown = () => {
      if (seconds <= 0) {
        retryButton.disabled = false;
        retryButton.textContent =
          "↻ Thử tạo lại audio";
        retryButton.classList.add("ready");
        aiCooldownUntil = 0;

        if (aiRetryTimer) {
          clearInterval(aiRetryTimer);
          aiRetryTimer = null;
        }

        return;
      }

      retryButton.disabled = true;
      retryButton.textContent =
        `Thử lại sau ${seconds} giây`;
      seconds--;
    };

    updateCountdown();

    if (retryButton.disabled) {
      aiRetryTimer =
        setInterval(updateCountdown, 1000);
    }
  }

  return kind;
}

function waitMetadata(audio) {
  return new Promise((resolve, reject) => {
    if (
      audio.readyState >= 1 &&
      Number.isFinite(audio.duration)
    ) {
      resolve();
      return;
    }

    const success = () => {
      cleanup();
      resolve();
    };

    const failure = () => {
      cleanup();
      reject(
        new Error("Không đọc được audio")
      );
    };

    const timer =
      setTimeout(failure, 10000);

    const cleanup = () => {
      clearTimeout(timer);

      audio.removeEventListener(
        "loadedmetadata",
        success
      );

      audio.removeEventListener(
        "error",
        failure
      );
    };

    audio.addEventListener(
      "loadedmetadata",
      success
    );

    audio.addEventListener(
      "error",
      failure
    );

    audio.load();
  });
}

async function generateAI(text, button = null) {

  text = (text || "").trim();

  if (!text) return false;

  const remainingCooldown = Math.ceil(
    (aiCooldownUntil - Date.now()) / 1000
  );

  if (remainingCooldown > 0) {
    const cooldownError = new Error(
      `Please retry in ${remainingCooldown}s`
    );

    cooldownError.status = 429;

    showFriendlyAiError(
      cooldownError,
      () => generateAI(text, button)
    );

    return false;
  }

  const voice = $("#aiVoice").value;
  const style = $("#aiStyle").value;

  const instructions = `
${aiStyleInstructions(style)}

${$("#aiInstructions").value.trim()}

Read exactly the transcript below.
Do not add, omit, explain, or paraphrase any words.

TRANSCRIPT:
${text}
  `.trim();

  const cacheKey = [
    text,
    voice,
    instructions
  ].join("\n§\n");

  const oldButtonText =
    button?.innerHTML;

  if (button) {
    button.disabled = true;

    button.innerHTML =
      '<span class="spinner"></span>Đang tạo…';
  }

  setAiStatus("Đang tạo audio…");

  let requestController = null;

  try {
    let audioBlob =
      aiCache.get(cacheKey);

    let storedOnDevice =
      Boolean(audioBlob);

    if (!audioBlob) {
      audioBlob =
        await getStoredAudio(cacheKey);

      if (audioBlob) {
        aiCache.set(cacheKey, audioBlob);
        storedOnDevice = true;
      }
    }

    if (!audioBlob) {
      if (aiAbortController) {
        aiAbortController.abort();
      }

      requestController = new AbortController();
      aiAbortController = requestController;
      $("#cancelAi").classList.remove("hidden");
    
      const response = await fetch(
        "/api/generate-audio",
        {
          method: "POST",
          signal: requestController.signal,

          headers: {
            "Content-Type": "application/json"
          },

          body: JSON.stringify({
            instructions,
            voice,
            adminPassword:
              aiUnlimitedMode ? aiAdminPassword : ""
          })
        }   
      );

      updateAiUsageFromHeaders(response);

      if (!response.ok) {
        let message =
          `Lỗi ${response.status}`;
        let errorCode = "";

        try {
          const errorData =
            await response.json();

          message =
            errorData?.error?.message ||
            message;
          errorCode =
            errorData?.error?.code || "";
        } catch {}

        const apiError = new Error(message);
        apiError.status = response.status;
        apiError.code = errorCode;

        if (errorCode === "AI_FREE_LIMIT") {
          $("#aiPasswordPanel").classList.remove("hidden");
          $("#aiAdminPassword").focus();
        }

        if (errorCode === "INVALID_ADMIN_PASSWORD") {
          rememberAiPassword("");
          setAiAccessDisplay({ used: 2, limit: 2 });
        }

        throw apiError;
      }

      const result =
        await response.json();

      const part =
        result?.candidates?.[0]
          ?.content?.parts
          ?.find(item =>
            item.inlineData ||
            item.inline_data
          );

      const audioData =
        part?.inlineData ||
        part?.inline_data;

      const base64 =
        audioData?.data;

      if (!base64) {
        throw new Error(
          "Gemini không trả về âm thanh"
        );
      }

      const mime =
        audioData?.mimeType ||
        audioData?.mime_type ||
        "";

      const sampleRate =
        Number(
          mime.match(/rate=(\d+)/i)?.[1] ||
          24000
        );

      audioBlob = pcmBase64ToWav(
        base64,
        sampleRate
      );

      aiCache.set(
        cacheKey,
        audioBlob
      );

      storedOnDevice =
        await saveStoredAudio(
          cacheKey,
          audioBlob
        );
    }
    const currentPassage =
      $("#text").value.trim();

     const isWholePassage =
      text === currentPassage;

    if (isWholePassage) {
      lastWholeAiBlob = audioBlob;
      lastWholeAiText = text;

      const useButton =
        $("#useAiAudio");

      useButton.classList.remove("hidden");
      useButton.disabled = false;
      useButton.textContent =
        "Sử dụng để luyện tập";
    }

    lastGeneratedAiBlob = audioBlob;
    lastGeneratedAiText = text;
    lastGeneratedAiLibraryId = "";

    $("#saveAiAudio").classList.remove("hidden");
    $("#saveAiAudio").disabled = true;
    $("#saveAiAudio").classList.remove("audio-save-confirmed");
    $("#saveAiAudio").textContent = "Đang lưu My Space…";
    $("#editAiAudio").classList.remove("hidden");

    stopMedia();

    if (aiObjectUrl) {
      URL.revokeObjectURL(aiObjectUrl);
    }

    aiObjectUrl =
      URL.createObjectURL(audioBlob);

    const player = $("#aiAudio");

    player.src = aiObjectUrl;
    player.classList.remove("hidden");

    $("#downloadAudio").href =
      aiObjectUrl;

    $("#downloadAudio")
      .classList.add("ready");

    await waitMetadata(player);

    try {
      const savedItem = await saveAudioToLibrary({
        name:isWholePassage
          ? "AI Voice · Audio toàn bài"
          : `AI Voice · ${text.slice(0, 54)}${text.length > 54 ? "…" : ""}`,
        blob:audioBlob,
        sourceType:"ai",
        sourceKey:`ai:${cacheKey}`,
        passage:isWholePassage ? currentPassage : text,
        voice,
        style,
        playbackRate:1,
        duration:player.duration || 0
      });

      lastGeneratedAiLibraryId = savedItem.id;
      $("#saveAiAudio").textContent = "✓ Đã lưu My Space";
      $("#saveAiAudio").classList.add("audio-save-confirmed");
    } catch (libraryError) {
      console.error("Could not save generated audio:", libraryError);
      $("#saveAiAudio").disabled = false;
      $("#saveAiAudio").textContent = "Lưu vào My Space";
    }

    await player.play();

    setAiStatus(
      `Đang phát · ${Math.round(player.duration)} giây ` +
      (
        storedOnDevice
          ? "· đã lưu trên thiết bị"
          : "· đã lưu trong phiên"
      ),
      true
    );

    return player.duration || true;
  } catch (error) {
    if (error?.name === "AbortError") {
      setAiStatus("Đã dừng tạo audio.");
      setStatus("Quá trình tạo AI Voice đã được dừng.");
      return false;
    }

    const errorKind =
      showFriendlyAiError(
        error,
        () => generateAI(text, button)
      );

  setStatus(
    errorKind === "quota"
      ? "AI Voice đã tạm hết lượt. Có thể dùng giọng miễn phí hoặc audio mẫu trong lúc chờ."
      : "Chưa tạo được AI Voice. Vui lòng kiểm tra hướng dẫn tại phần chọn giọng."
  );

  return false;
  } finally {
    if (
      requestController &&
      aiAbortController === requestController
    ) {
      aiAbortController = null;
      $("#cancelAi").classList.add("hidden");
    }

    if (button) {
      button.disabled = false;
      button.innerHTML = oldButtonText;
    }
  }
}

async function saveLastAiAudioToMySpace() {
  if (!lastGeneratedAiBlob) {
    setAiStatus("Chưa có audio AI để lưu.");
    return;
  }

  const player = $("#aiAudio");
  const button = $("#saveAiAudio");
  button.disabled = true;
  button.textContent = "Đang lưu…";

  try {
    const item = await saveAudioToLibrary({
      id:lastGeneratedAiLibraryId || undefined,
      name:lastGeneratedAiText === $("#text").value.trim()
        ? "AI Voice · Audio toàn bài"
        : `AI Voice · ${lastGeneratedAiText.slice(0, 54)}${lastGeneratedAiText.length > 54 ? "…" : ""}`,
      blob:lastGeneratedAiBlob,
      sourceType:"ai",
      passage:lastGeneratedAiText,
      voice:$("#aiVoice").value,
      style:$("#aiStyle").value,
      duration:player.duration || 0
    });

    lastGeneratedAiLibraryId = item.id;
    button.textContent = "✓ Đã lưu My Space";
    button.classList.add("audio-save-confirmed");
    setAiStatus("Đã lưu audio vào My Space.", true);
  } catch (error) {
    console.error("Could not save AI audio:", error);
    button.disabled = false;
    button.textContent = "Lưu vào My Space";
    setAiStatus("Không thể lưu audio trên thiết bị này.");
  }
}

function useAiAudioForPractice() {
  if (!lastWholeAiBlob) {
    setStatus(
      "Vui lòng tạo audio AI toàn bài trước."
    );

    return;
  }

  const currentPassage =
    $("#text").value.trim();

  if (currentPassage !== lastWholeAiText) {
    setStatus(
      "Nội dung bài đã thay đổi. Vui lòng tạo lại audio AI toàn bài."
    );

    $("#useAiAudio")
      .classList.add("hidden");

    return;
  }

  stopPlayback();

  practiceAudioType = "ai";
  currentOriginalBlob = lastWholeAiBlob;
  currentOriginalName = "AI Voice · Audio toàn bài";
  currentOriginalPlaybackRate = 1;

  // Xóa nguồn luyện tập cũ nếu đang có
  if (originalAudioUrl) {
    URL.revokeObjectURL(
      originalAudioUrl
    );
  }

  // Tạo một đường dẫn riêng cho audio luyện tập
  originalAudioUrl =
    URL.createObjectURL(
      lastWholeAiBlob
    );

  const practiceAudio =
    $("#originalAudio");

  practiceAudio.src =
    originalAudioUrl;

  practiceAudio.playbackRate = 1;

  practiceAudio.classList.remove(
    "hidden"
  );

  practiceAudio.load();

  $("#originalAudioFile").value = "";

  $("#originalAudioName").textContent =
    "AI Voice · Audio toàn bài";

  $("#originalBadge").textContent =
    "Đang sử dụng AI";

  $("#originalBadge")
    .classList.remove("hidden");

  $("#removeOriginalAudio")
    .classList.remove("hidden");

  $("#saveOriginalToSpace")
    .classList.remove("hidden");

  if (lastGeneratedAiLibraryId) {
    $("#saveOriginalToSpace").disabled = true;
    $("#saveOriginalToSpace").textContent = "✓ Đã lưu My Space";
    $("#saveOriginalToSpace").classList.add("audio-save-confirmed");
  } else {
    $("#saveOriginalToSpace").disabled = false;
    $("#saveOriginalToSpace").textContent = "Lưu vào My Space";
    $("#saveOriginalToSpace").classList.remove("audio-save-confirmed");
  }

  $("#editOriginalAudio")
    .classList.remove("hidden");

  $("#segmentPanel")
    .classList.remove("hidden");

  practiceAudio.onloadedmetadata = () => {
    estimateSegments();

    setStatus(
      "Đã sử dụng audio AI cho bài luyện tập. " +
      "Có thể nghe từng câu hoặc shadowing mà không cần gọi lại API.",
      true
    );

    $("#useAiAudio").textContent =
      "✓ Đang sử dụng";

    $("#useAiAudio").disabled = true;
  };
}

async function playSentence(index, button) {
  shadowToken++;

  selectSentence(index);

  if (originalAudioUrl) {
    await playOriginalSegment(index);
    return;
  }

  if (activeMode === "ai") {
    await generateAI(
      sentences[index],
      button
    );

    return;
  }

  await speakText(sentences[index]);
}

async function shadow() {
  if (!sentences.length) {
    analyze();
  }

  if (!sentences.length) return;

  const token = ++shadowToken;

  for (
    let index = 0;
    index < sentences.length;
    index++
  ) {
    if (token !== shadowToken) return;

    selectSentence(index);

    setStatus(
      `Shadowing · câu ${index + 1}/${sentences.length}: ` +
      "nghe rồi đọc lại trong khoảng nghỉ.",
      true
    );

    if (originalAudioUrl) {
      await playOriginalSegment(index);
    } else if (activeMode === "ai") {
      const duration = await generateAI(
        sentences[index],
        document.querySelector(
          `[data-play="${index}"]`
        )
      );

      if (duration) {
        await new Promise(resolve =>
          setTimeout(
            resolve,
            duration * 1000
          )
        );
      }
    } else {
      await utter(sentences[index]);
    }

    if (token !== shadowToken) return;

    await new Promise(resolve =>
      setTimeout(
        resolve,
        Number($("#gap").value)
      )
    );
  }

  setStatus(
    "Đã hoàn thành một lượt shadowing.",
    true
  );
}

$("#analyze").onclick = analyze;

$("#freeMode").onclick =
  () => setMode("free");

$("#aiMode").onclick =
  () => setMode("ai");

$("#originalAudioFile").onchange =
  event =>
    loadOriginalAudio(
      event.target.files?.[0]
    );

$("#removeOriginalAudio").onclick =
  removeOriginalAudio;

$("#saveOriginalToSpace").onclick =
  saveCurrentOriginalToMySpace;

$("#editOriginalAudio").onclick = () => {
  if (!currentOriginalBlob) {
    setStatus("Chưa có audio gốc để chỉnh sửa.");
    return;
  }

  openAudioEditor({
    blob:currentOriginalBlob,
    name:currentOriginalName || "Audio mẫu",
    sourceType:practiceAudioType === "ai" ? "ai" : "original",
    passage:$("#text").value.trim(),
    playbackRate:currentOriginalPlaybackRate,
    duration:$("#originalAudio").duration || 0
  });
};

$("#estimateSegments").onclick =
  estimateSegments;

$("#markStart").onclick =
  () => markBoundary("start");

$("#markEnd").onclick =
  () => markBoundary("end");

$("#speak").onclick = () => {
  if (originalAudioUrl) {
    playOriginalWhole();
    return;
  }

  if (!sentences.length) {
    analyze();
  }

  if (!sentences.length) return;

  if (activeMode === "ai") {
    stopPlayback();

    generateAI(
      $("#text").value,
      $("#aiWhole")
    );
  } else {
    speakText(
      $("#text").value
    );
  }
};

$("#stop").onclick = () => {
  stopPlayback();
  setStatus("Đã dừng.");
};

$("#shadow").onclick = shadow;

$("#toggleRecordPanel").onclick = () => {
  setRecordPanelOpen(!recordPanelOpen);
};

$("#openRecordingsLibrary").onclick =
  showRecordingsLibrary;

$("#closeRecordingsLibrary").onclick =
  showMySpaceOverview;

$("#openAudioLibrary").onclick =
  showAudioLibrary;

$("#closeAudioLibrary").onclick =
  showMySpaceOverview;

$("#startSentenceRecording").onclick =
  startSentenceRecording;

$("#stopSentenceRecording").onclick =
  stopSentenceRecording;

$("#playCompareSample").onclick = () => {
  playSentence(
    current,
    $("#playCompareSample")
  );
};

$("#recordAgain").onclick =
  recordCurrentSentenceAgain;

$("#saveRecordingToSpace").onclick =
  saveCurrentRecordingToMySpace;

$("#deleteRecording").onclick =
  deleteCurrentRecording;

document.addEventListener("click", async event => {
  const dictionaryWord = event.target.closest(
    "[data-dictionary-word]"
  );

  if (dictionaryWord) {
    event.preventDefault();
    event.stopPropagation();

    openCambridgeDictionary(
      dictionaryWord.dataset.dictionaryWord
    );
    return;
  }

  const audioFilter = event.target.closest(
    "[data-audio-filter]"
  );

  if (audioFilter) {
    currentAudioLibraryFilter = audioFilter.dataset.audioFilter || "all";
    document.querySelectorAll("[data-audio-filter]").forEach(button => {
      button.classList.toggle("active", button === audioFilter);
    });
    await renderAudioLibrary(currentAudioLibraryFilter);
    return;
  }

  const useLibraryAudio = event.target.closest(
    "[data-use-library-audio]"
  );

  if (useLibraryAudio) {
    await useAudioLibraryItem(useLibraryAudio.dataset.useLibraryAudio);
    return;
  }

  const editLibraryAudio = event.target.closest(
    "[data-edit-library-audio]"
  );

  if (editLibraryAudio) {
    await openSavedAudioEditor(editLibraryAudio.dataset.editLibraryAudio);
    return;
  }

  const deleteLibraryAudio = event.target.closest(
    "[data-delete-library-audio]"
  );

  if (deleteLibraryAudio) {
    const confirmed = window.confirm("Xóa audio này khỏi My Space?");
    if (!confirmed) return;

    try {
      await deleteAudioLibraryItem(deleteLibraryAudio.dataset.deleteLibraryAudio);
      await renderAudioLibrary();
      setStatus("Đã xóa audio khỏi My Space.", true);
    } catch (error) {
      console.error("Could not delete library audio:", error);
      setStatus("Không thể xóa audio này.");
    }
    return;
  }

  const openButton = event.target.closest(
    "[data-open-recording]"
  );

  if (openButton) {
    await openSavedRecording(
      openButton.dataset.openRecording
    );
    return;
  }

  const deleteButton = event.target.closest(
    "[data-delete-recording]"
  );

  if (!deleteButton) return;

  const confirmed = window.confirm(
    "Xóa bản thu này khỏi My Space?"
  );

  if (!confirmed) return;

  try {
    await deletePracticeRecording(
      deleteButton.dataset.deleteRecording
    );

    await renderMySpaceRecordings();
    setStatus("Đã xóa bản thu khỏi My Space.", true);
  } catch (error) {
    console.error("Could not delete recording:", error);
    setStatus("Không thể xóa bản thu.");
  }
});

$("#prev").onclick =
  () => selectSentence(current - 1);

$("#next").onclick =
  () => selectSentence(current + 1);

  $("#useAiAudio").onclick =
  useAiAudioForPractice;

$("#saveAiAudio").onclick =
  saveLastAiAudioToMySpace;

$("#editAiAudio").onclick = () => {
  if (!lastGeneratedAiBlob) {
    setAiStatus("Chưa có audio AI để chỉnh sửa.");
    return;
  }

  openAudioEditor({
    id:lastGeneratedAiLibraryId,
    blob:lastGeneratedAiBlob,
    name:lastGeneratedAiText === $("#text").value.trim()
      ? "AI Voice · Audio toàn bài"
      : "AI Voice · Câu đang chọn",
    sourceType:"ai",
    passage:lastGeneratedAiText,
    voice:$("#aiVoice").value,
    style:$("#aiStyle").value,
    playbackRate:1,
    duration:$("#aiAudio").duration || 0
  });
};

$("#closeAudioEditor").onclick = closeAudioEditor;

$("#audioEditorOverlay").addEventListener("click", event => {
  if (event.target === $("#audioEditorOverlay")) closeAudioEditor();
});

$("#audioEditorRate").onchange = event => {
  $("#audioEditorPlayer").playbackRate = Number(event.target.value || 1);
};

$("#editorSetStart").onclick = () => {
  $("#audioEditorStart").value = $("#audioEditorPlayer").currentTime.toFixed(1);
};

$("#editorSetEnd").onclick = () => {
  $("#audioEditorEnd").value = $("#audioEditorPlayer").currentTime.toFixed(1);
};

$("#previewAudioSelection").onclick = async () => {
  const player = $("#audioEditorPlayer");
  const start = Number($("#audioEditorStart").value);
  const end = Number($("#audioEditorEnd").value);

  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
    $("#audioEditorMessage").textContent = "Mốc bắt đầu và kết thúc chưa hợp lệ.";
    return;
  }

  if (audioEditorPreviewTimer) clearInterval(audioEditorPreviewTimer);
  player.currentTime = start;
  player.playbackRate = Number($("#audioEditorRate").value || 1);
  await player.play();

  audioEditorPreviewTimer = setInterval(() => {
    if (player.currentTime >= end || player.paused) {
      player.pause();
      clearInterval(audioEditorPreviewTimer);
      audioEditorPreviewTimer = null;
    }
  }, 40);
};

$("#saveEditedAudio").onclick = saveEditedAudioCopy;
$("#useEditedAudio").onclick = useEditedAudioNow;

document.addEventListener("keydown", event => {
  if (event.key === "Escape" && !$("#audioEditorOverlay").classList.contains("hidden")) {
    closeAudioEditor();
  }
});

$("#cancelAi").onclick = () => {
  if (!aiAbortController) return;

  setAiStatus("Đang dừng quá trình tạo audio…");
  aiAbortController.abort();
};

$("#openAiPassword").onclick = () => {
  if (aiUnlimitedMode) {
    rememberAiPassword("");
    setAiAccessDisplay();
    refreshAiUsage();
    setAiStatus("Đã khóa chế độ vô hạn.", true);
    return;
  }

  $("#aiPasswordPanel").classList.remove("hidden");
  $("#aiPasswordMessage").textContent = "";
  $("#aiAdminPassword").focus();
};

$("#cancelAiPassword").onclick = () => {
  $("#aiPasswordPanel").classList.add("hidden");
  $("#aiAdminPassword").value = "";
  $("#aiPasswordMessage").textContent = "";
};

$("#verifyAiPassword").onclick = async () => {
  const password = $("#aiAdminPassword").value;

  if (!password) {
    $("#aiPasswordMessage").textContent = "Vui lòng nhập password.";
    return;
  }

  $("#verifyAiPassword").disabled = true;
  $("#aiPasswordMessage").textContent = "Đang kiểm tra…";

  try {
    await verifyAiAccess(password);
  } catch {
    $("#aiPasswordMessage").textContent =
      "Không kết nối được server. Vui lòng thử lại.";
  } finally {
    $("#verifyAiPassword").disabled = false;
  }
};

$("#aiAdminPassword").addEventListener("keydown", event => {
  if (event.key !== "Enter") return;
  event.preventDefault();
  $("#verifyAiPassword").click();
});

  $("#aiWhole").onclick = () => {
  stopPlayback();

  generateAI(
    $("#text").value,
    $("#aiWhole")
  );
};

$("#aiCurrent").onclick = () => {
  if (!sentences.length) {
    analyze();
  }

  if (sentences.length) {
    stopPlayback();

    generateAI(
      sentences[current],
      $("#aiCurrent")
    );
  }
};

$("#rate").oninput = event => {
  $("#rateVal").textContent =
    Number(event.target.value)
      .toFixed(2) + "×";
};

$("#pitch").oninput = event => {
  $("#pitchVal").textContent =
    Number(event.target.value)
      .toFixed(2);
};

window.addEventListener(
  "beforeunload",
  () => {
    if (aiObjectUrl) {
      URL.revokeObjectURL(aiObjectUrl);
    }

    if (originalAudioUrl) {
      URL.revokeObjectURL(originalAudioUrl);
    }

    clearMySpaceAudioUrls();
    clearMySpaceLibraryUrls();

    if (audioEditorUrl) {
      URL.revokeObjectURL(audioEditorUrl);
    }

    sentenceRecordings.forEach(recording => {
      if (recording?.url) {
        URL.revokeObjectURL(recording.url);
      }
    });
  }
);

speechSynthesis.onvoiceschanged =
  loadVoices;

loadVoices();
setTimeout(loadVoices, 500);
refreshAiUsage();

$("#text").value = sample;
analyze();
showScreen(
  window.location.hash.slice(1) || "home",
  false
);
