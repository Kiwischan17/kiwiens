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

