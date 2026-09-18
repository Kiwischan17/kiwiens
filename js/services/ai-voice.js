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

