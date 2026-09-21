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
initVocabulary();

showScreen(
  window.location.hash.slice(1) || "home",
  false
);


/* Global KIWI dropdown chevrons ------------------------------------------ */
function kiwiMakeChevron() {
  const icon=document.createElement("span");
  icon.className="kiwi-chevron";
  icon.setAttribute("aria-hidden","true");
  return icon;
}

function kiwiUpgradeDropdownChevrons(root=document) {
  const scope=root?.querySelectorAll ? root : document;

  scope.querySelectorAll("select").forEach(select=>{
    if(select.closest(".kiwi-select-shell"))return;
    const shell=document.createElement("span");
    shell.className="kiwi-select-shell";
    select.parentNode.insertBefore(shell,select);
    shell.appendChild(select);
    select.classList.add("kiwi-native-select");
    shell.appendChild(kiwiMakeChevron());
    select.addEventListener("focus",()=>shell.classList.add("is-open"));
    select.addEventListener("blur",()=>shell.classList.remove("is-open"));
    select.addEventListener("change",()=>shell.classList.remove("is-open"));
  });

  scope.querySelectorAll("details > summary").forEach(summary=>{
    const oldIcon=[...summary.children].find(node=>
      node.matches?.("i,.chevron,.caret,.arrow") &&
      /^[⌄▼▾∨vV]?\s*$/.test((node.textContent||"").trim())
    );
    if(oldIcon){
      oldIcon.textContent="";
      oldIcon.classList.add("kiwi-chevron");
      oldIcon.setAttribute("aria-hidden","true");
      return;
    }
    if(!summary.querySelector(":scope > .kiwi-chevron"))summary.appendChild(kiwiMakeChevron());
  });

  scope.querySelectorAll(".recorder-arrow").forEach(icon=>{
    icon.classList.add("kiwi-chevron");
    icon.setAttribute("aria-hidden","true");
  });

  scope.querySelectorAll("[data-kiwi-dropdown],[data-dropdown-trigger],.dropdown-trigger,.select-trigger").forEach(trigger=>{
    if(!trigger.querySelector(".kiwi-chevron"))trigger.appendChild(kiwiMakeChevron());
  });

  scope.querySelectorAll("button,span,i").forEach(node=>{
    if(node.classList.contains("kiwi-chevron"))return;
    const text=(node.textContent||"").trim();
    if(!["⌄","▼","▾","∨"].includes(text))return;
    if(node.children.length)return;
    node.textContent="";
    node.classList.add("kiwi-chevron");
    node.setAttribute("aria-hidden","true");
  });
}

kiwiUpgradeDropdownChevrons();

/* Global KIWI close buttons --------------------------------------------- */
function kiwiUpgradeCloseButtons(root=document) {
  const scope=root?.querySelectorAll ? root : document;
  const selector='button[aria-label*="Đóng" i],button[aria-label*="Close" i],.audio-editor-close,.vocabulary-fc-close,.vocabulary-plan-close-v2,.vocabulary-add-direct-close';
  const buttons=new Set([
    ...scope.querySelectorAll(selector),
    ...(scope.matches?.(selector)?[scope]:[])
  ]);

  scope.querySelectorAll("button").forEach(button=>{
    const text=(button.textContent||"").trim();
    if(["×","✕","✖","X"].includes(text) && !button.matches("[data-close-vocabulary-modal]:not(.vocabulary-add-direct-close)"))buttons.add(button);
  });

  buttons.forEach(button=>{
    if(button.matches("[data-close-vocabulary-modal]:not(.vocabulary-add-direct-close)"))return;
    button.classList.add("kiwi-close-button");
    button.textContent="×";
    if(!button.getAttribute("aria-label"))button.setAttribute("aria-label","Close");
  });

  scope.querySelectorAll('button[data-close-vocabulary-modal]:not(.vocabulary-add-direct-close)').forEach(button=>{
    button.classList.remove("kiwi-close-button");
    if(["×","✕","✖","X"].includes((button.textContent||"").trim()))button.textContent="Cancel";
    if((button.getAttribute("aria-label")||"").toLowerCase()==="close")button.removeAttribute("aria-label");
  });
}

kiwiUpgradeCloseButtons();


const kiwiChevronObserver=new MutationObserver(records=>{
  for(const record of records){
    record.addedNodes.forEach(node=>{
      if(node.nodeType!==1)return;
      kiwiUpgradeDropdownChevrons(node);
      kiwiUpgradeCloseButtons(node);
      if(node.matches?.("select,details,summary,.recorder-arrow,[data-kiwi-dropdown],[data-dropdown-trigger],.dropdown-trigger,.select-trigger")){
        kiwiUpgradeDropdownChevrons(node.parentElement||document);
      }
      if(node.matches?.('button[aria-label*="Đóng" i],button[aria-label*="Close" i],button[data-close-vocabulary-modal],.audio-editor-close,.vocabulary-fc-close,.vocabulary-plan-close-v2')){
        kiwiUpgradeCloseButtons(node.parentElement||document);
      }
    });
  }
});
kiwiChevronObserver.observe(document.body,{childList:true,subtree:true});
