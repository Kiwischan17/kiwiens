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

    const recorderTitle =
      toggleButton?.querySelector(".recorder-title");

    if (recorderTitle) {
      recorderTitle.textContent = shouldOpen
      ? "Đóng Record & Compare"
      : "Record & Compare";
    }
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

