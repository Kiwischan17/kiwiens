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
