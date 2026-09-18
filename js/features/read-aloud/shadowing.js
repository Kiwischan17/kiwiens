async function playSentence(index, button) {
  shadowToken++;

  selectSentence(index);

  if (originalAudioUrl) {
    await playOriginalSegment(index);
    return;
  }

  if (activeMode === "ai") {
    await generateAI(
      sentences[index],
      button
    );

    return;
  }

  await speakText(sentences[index]);
}

async function shadow() {
  if (!sentences.length) {
    analyze();
  }

  if (!sentences.length) return;

  const token = ++shadowToken;

  for (
    let index = 0;
    index < sentences.length;
    index++
  ) {
    if (token !== shadowToken) return;

    selectSentence(index);

    setStatus(
      `Shadowing · câu ${index + 1}/${sentences.length}: ` +
      "nghe rồi đọc lại trong khoảng nghỉ.",
      true
    );

    if (originalAudioUrl) {
      await playOriginalSegment(index);
    } else if (activeMode === "ai") {
      const duration = await generateAI(
        sentences[index],
        document.querySelector(
          `[data-play="${index}"]`
        )
      );

      if (duration) {
        await new Promise(resolve =>
          setTimeout(
            resolve,
            duration * 1000
          )
        );
      }
    } else {
      await utter(sentences[index]);
    }

    if (token !== shadowToken) return;

    await new Promise(resolve =>
      setTimeout(
        resolve,
        Number($("#gap").value)
      )
    );
  }

  setStatus(
    "Đã hoàn thành một lượt shadowing.",
    true
  );
}

