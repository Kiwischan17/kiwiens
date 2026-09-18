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

