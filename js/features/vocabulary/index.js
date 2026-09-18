let vocabularyWords = [];
let vocabularyEditingId = "";
let vocabularyCurrentCard = 0;
let vocabularyCardOrder = [];
let vocabularyCardFlipped = false;

function vocabularyElement(selector) {
  return document.querySelector(selector);
}

function vocabularyEscape(value) {
  return escapeHtml(String(value ?? ""));
}

function vocabularyNormalize(value) {
  return String(value ?? "").trim().toLocaleLowerCase("en");
}

function vocabularyFilteredWords() {
  const query = vocabularyNormalize(vocabularyElement("#vocabularySearch")?.value);
  const topic = vocabularyElement("#vocabularyTopicFilter")?.value || "all";

  return vocabularyWords.filter(item => {
    const matchesTopic = topic === "all" || item.topic === topic;
    const searchable = [
      item.word,
      item.meaning,
      item.example,
      item.topic
    ].map(vocabularyNormalize).join(" ");

    return matchesTopic && (!query || searchable.includes(query));
  });
}

function vocabularyUpdateStats() {
  const count = vocabularyWords.length;
  const topics = new Set(
    vocabularyWords
      .map(item => item.topic)
      .filter(Boolean)
  ).size;

  const countElement = vocabularyElement("#vocabularyWordCount");
  const topicElement = vocabularyElement("#vocabularyTopicCount");
  const flashcardCount = vocabularyElement("#flashcardCount");

  if (countElement) countElement.textContent = String(count);
  if (topicElement) topicElement.textContent = String(topics);
  if (flashcardCount) {
    flashcardCount.textContent =
      count ? count + " thẻ" : "Chưa có thẻ";
  }
}

function vocabularyRenderTopicFilter() {
  const select = vocabularyElement("#vocabularyTopicFilter");
  if (!select) return;

  const current = select.value || "all";
  const topics = [...new Set(
    vocabularyWords
      .map(item => item.topic)
      .filter(Boolean)
  )].sort((a, b) => a.localeCompare(b, "vi"));

  select.innerHTML = [
    '<option value="all">Tất cả chủ đề</option>',
    ...topics.map(topic =>
      '<option value="' + vocabularyEscape(topic) + '">' +
        vocabularyEscape(topic) +
      '</option>'
    )
  ].join("");

  select.value = topics.includes(current) ? current : "all";
}

function vocabularyRenderWordBank() {
  const list = vocabularyElement("#vocabularyWordList");
  if (!list) return;

  const words = vocabularyFilteredWords();

  if (!words.length) {
    list.innerHTML = `
      <div class="vocabulary-empty">
        <span aria-hidden="true">Aa</span>
        <strong>${vocabularyWords.length
          ? "Không tìm thấy từ phù hợp"
          : "Word Bank đang trống"}</strong>
        <p>${vocabularyWords.length
          ? "Thử đổi từ khóa hoặc chọn chủ đề khác."
          : "Thêm từ đầu tiên để bắt đầu xây bộ flashcards của riêng bạn."}</p>
      </div>
    `;
    return;
  }

  list.innerHTML = words.map(item => `
    <article class="vocabulary-word-card">
      <div class="vocabulary-word-main">
        <div class="vocabulary-word-heading">
          <h3>${vocabularyEscape(item.word)}</h3>
          ${item.topic
            ? `<span>${vocabularyEscape(item.topic)}</span>`
            : ""}
        </div>

        <p class="vocabulary-meaning">
          ${vocabularyEscape(item.meaning)}
        </p>

        ${item.example
          ? `<p class="vocabulary-example">“${vocabularyEscape(item.example)}”</p>`
          : ""}
      </div>

      <div class="vocabulary-word-actions">
        <button
          class="vocabulary-icon-button"
          type="button"
          data-vocabulary-speak="${vocabularyEscape(item.word)}"
          aria-label="Nghe phát âm ${vocabularyEscape(item.word)}"
        >▶</button>

        <button
          class="vocabulary-text-button"
          type="button"
          data-vocabulary-edit="${item.id}"
        >Sửa</button>

        <button
          class="vocabulary-text-button danger"
          type="button"
          data-vocabulary-delete="${item.id}"
        >Xóa</button>
      </div>
    </article>
  `).join("");
}

function vocabularyResetForm() {
  const form = vocabularyElement("#vocabularyForm");
  form?.reset();
  vocabularyEditingId = "";

  const submit = vocabularyElement("#vocabularySubmit");
  const cancel = vocabularyElement("#vocabularyCancelEdit");

  if (submit) submit.textContent = "Thêm vào Word Bank";
  cancel?.classList.add("hidden");
}

function vocabularyEditWord(id) {
  const item = vocabularyWords.find(word => word.id === id);
  if (!item) return;

  vocabularyEditingId = id;
  vocabularyElement("#vocabularyWord").value = item.word || "";
  vocabularyElement("#vocabularyMeaning").value = item.meaning || "";
  vocabularyElement("#vocabularyExample").value = item.example || "";
  vocabularyElement("#vocabularyTopic").value = item.topic || "";

  vocabularyElement("#vocabularySubmit").textContent = "Lưu thay đổi";
  vocabularyElement("#vocabularyCancelEdit").classList.remove("hidden");
  vocabularyElement("#vocabularyWord").focus();
}

async function vocabularySubmitWord(event) {
  event.preventDefault();

  const word = vocabularyElement("#vocabularyWord").value.trim();
  const meaning = vocabularyElement("#vocabularyMeaning").value.trim();
  const example = vocabularyElement("#vocabularyExample").value.trim();
  const topic = vocabularyElement("#vocabularyTopic").value.trim();

  if (!word || !meaning) {
    vocabularyShowMessage("Nhập từ và nghĩa trước khi lưu.");
    return;
  }

  const existing = vocabularyWords.find(item =>
    item.id === vocabularyEditingId
  );

  const item = {
    id: existing?.id || createVocabularyWordId(),
    word,
    meaning,
    example,
    topic,
    createdAt: existing?.createdAt || Date.now(),
    updatedAt: Date.now()
  };

  try {
    await saveVocabularyWord(item);
    await vocabularyRefresh();

    vocabularyResetForm();
    vocabularyShowMessage(
      existing ? "Đã cập nhật từ." : "Đã thêm từ vào Word Bank.",
      true
    );
  } catch (error) {
    console.error("Could not save vocabulary word:", error);
    vocabularyShowMessage("Không thể lưu từ này.");
  }
}

async function vocabularyRemoveWord(id) {
  const item = vocabularyWords.find(word => word.id === id);
  if (!item) return;

  if (!window.confirm(`Xóa “${item.word}” khỏi Word Bank?`)) return;

  try {
    await deleteVocabularyWord(id);
    await vocabularyRefresh();

    if (vocabularyEditingId === id) vocabularyResetForm();
    vocabularyShowMessage("Đã xóa từ khỏi Word Bank.", true);
  } catch (error) {
    console.error("Could not delete vocabulary word:", error);
    vocabularyShowMessage("Không thể xóa từ này.");
  }
}

function vocabularySpeak(word) {
  if (!("speechSynthesis" in window)) {
    vocabularyShowMessage("Trình duyệt chưa hỗ trợ phát âm.");
    return;
  }

  speechSynthesis.cancel();

  const utterance = new SpeechSynthesisUtterance(word);
  utterance.lang = "en-US";
  utterance.rate = 0.9;
  speechSynthesis.speak(utterance);
}

function vocabularyShowMessage(message, good = false) {
  const element = vocabularyElement("#vocabularyMessage");
  if (!element) return;

  element.textContent = message;
  element.className =
    "vocabulary-message" + (good ? " good" : "");

  window.clearTimeout(vocabularyShowMessage.timer);
  vocabularyShowMessage.timer = window.setTimeout(() => {
    element.textContent = "";
    element.className = "vocabulary-message";
  }, 2800);
}

function vocabularySwitchView(view) {
  const wordBank = vocabularyElement("#vocabularyWordBankView");
  const flashcards = vocabularyElement("#vocabularyFlashcardsView");

  wordBank?.classList.toggle("hidden", view !== "word-bank");
  flashcards?.classList.toggle("hidden", view !== "flashcards");

  document
    .querySelectorAll("[data-vocabulary-view]")
    .forEach(button => {
      const active = button.dataset.vocabularyView === view;
      button.classList.toggle("active", active);
      button.setAttribute("aria-selected", String(active));
    });

  if (view === "flashcards") {
    vocabularyPrepareCards();
  }
}

function vocabularyPrepareCards(shuffle = false) {
  vocabularyCardOrder = vocabularyWords.map(item => item.id);

  if (shuffle) {
    for (let index = vocabularyCardOrder.length - 1; index > 0; index--) {
      const target = Math.floor(Math.random() * (index + 1));
      [vocabularyCardOrder[index], vocabularyCardOrder[target]] =
        [vocabularyCardOrder[target], vocabularyCardOrder[index]];
    }
  }

  vocabularyCurrentCard = 0;
  vocabularyCardFlipped = false;
  vocabularyRenderFlashcard();
}

function vocabularyCurrentWord() {
  const id = vocabularyCardOrder[vocabularyCurrentCard];
  return vocabularyWords.find(item => item.id === id);
}

function vocabularyRenderFlashcard() {
  const stage = vocabularyElement("#vocabularyFlashcardStage");
  const counter = vocabularyElement("#vocabularyCardCounter");
  if (!stage || !counter) return;

  const item = vocabularyCurrentWord();
  const hasCards = Boolean(item);

  document
    .querySelectorAll("[data-vocabulary-card-action]")
    .forEach(button => {
      button.disabled = !hasCards;
    });

  if (!item) {
    counter.textContent = "0 / 0";
    stage.innerHTML = `
      <div class="vocabulary-empty flashcard-empty">
        <span aria-hidden="true">Aa</span>
        <strong>Chưa có flashcard</strong>
        <p>Thêm một vài từ trong Word Bank rồi quay lại đây để ôn tập.</p>
        <button
          class="btn"
          type="button"
          data-vocabulary-go-word-bank
        >Mở Word Bank</button>
      </div>
    `;
    return;
  }

  counter.textContent =
    (vocabularyCurrentCard + 1) + " / " + vocabularyCardOrder.length;

  stage.innerHTML = `
    <button
      class="vocabulary-flashcard ${vocabularyCardFlipped ? "flipped" : ""}"
      type="button"
      data-vocabulary-flip
      aria-label="Lật flashcard"
    >
      <span class="vocabulary-flashcard-side front">
        <small>${vocabularyEscape(item.topic || "My Vocabulary")}</small>
        <strong>${vocabularyEscape(item.word)}</strong>
        <em>Nhấn để xem nghĩa</em>
      </span>

      <span class="vocabulary-flashcard-side back">
        <small>${vocabularyEscape(item.word)}</small>
        <strong>${vocabularyEscape(item.meaning)}</strong>
        ${item.example
          ? `<p>“${vocabularyEscape(item.example)}”</p>`
          : "<p>Thêm ví dụ trong Word Bank để ghi nhớ tốt hơn.</p>"}
        <em>Nhấn để xem lại từ</em>
      </span>
    </button>
  `;
}

function vocabularyMoveCard(direction) {
  if (!vocabularyCardOrder.length) return;

  vocabularyCurrentCard =
    (vocabularyCurrentCard + direction + vocabularyCardOrder.length) %
    vocabularyCardOrder.length;

  vocabularyCardFlipped = false;
  vocabularyRenderFlashcard();
}

async function vocabularyRefresh() {
  vocabularyWords = await getVocabularyWords();
  vocabularyRenderTopicFilter();
  vocabularyRenderWordBank();
  vocabularyUpdateStats();

  if (!vocabularyElement("#vocabularyFlashcardsView")?.classList.contains("hidden")) {
    vocabularyPrepareCards();
  }
}

function initVocabulary() {
  const screen = vocabularyElement("#screenVocabulary");
  if (!screen || screen.dataset.initialized === "true") return;

  screen.dataset.initialized = "true";

  vocabularyElement("#vocabularyForm")
    ?.addEventListener("submit", vocabularySubmitWord);

  vocabularyElement("#vocabularyCancelEdit")
    ?.addEventListener("click", vocabularyResetForm);

  vocabularyElement("#vocabularySearch")
    ?.addEventListener("input", vocabularyRenderWordBank);

  vocabularyElement("#vocabularyTopicFilter")
    ?.addEventListener("change", vocabularyRenderWordBank);

  document.addEventListener("click", event => {
    const viewButton = event.target.closest("[data-vocabulary-view]");
    if (viewButton) {
      vocabularySwitchView(viewButton.dataset.vocabularyView);
      return;
    }

    const editButton = event.target.closest("[data-vocabulary-edit]");
    if (editButton) {
      vocabularyEditWord(editButton.dataset.vocabularyEdit);
      return;
    }

    const deleteButton = event.target.closest("[data-vocabulary-delete]");
    if (deleteButton) {
      vocabularyRemoveWord(deleteButton.dataset.vocabularyDelete);
      return;
    }

    const speakButton = event.target.closest("[data-vocabulary-speak]");
    if (speakButton) {
      vocabularySpeak(speakButton.dataset.vocabularySpeak);
      return;
    }

    if (event.target.closest("[data-vocabulary-flip]")) {
      vocabularyCardFlipped = !vocabularyCardFlipped;
      vocabularyRenderFlashcard();
      return;
    }

    if (event.target.closest("[data-vocabulary-go-word-bank]")) {
      vocabularySwitchView("word-bank");
      return;
    }

    const cardAction = event.target.closest("[data-vocabulary-card-action]");
    if (!cardAction) return;

    const action = cardAction.dataset.vocabularyCardAction;

    if (action === "previous") vocabularyMoveCard(-1);
    if (action === "next") vocabularyMoveCard(1);
    if (action === "shuffle") vocabularyPrepareCards(true);
    if (action === "speak") {
      const item = vocabularyCurrentWord();
      if (item) vocabularySpeak(item.word);
    }
  });

  vocabularyRefresh().catch(error => {
    console.error("Could not load vocabulary:", error);
    vocabularyShowMessage("Không thể mở dữ liệu Vocabulary.");
  });
}
