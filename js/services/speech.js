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

