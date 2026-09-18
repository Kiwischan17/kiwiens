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

