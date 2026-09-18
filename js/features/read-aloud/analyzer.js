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

