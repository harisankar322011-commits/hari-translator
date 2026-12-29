import { languages as languageNames } from './languages.js';

const elements = {
  translateForm: document.querySelector('#translate-form'),
  sourceLanguage: document.querySelector('#source-language'),
  targetLanguage: document.querySelector('#target-language'),
  sourceText: document.querySelector('#source-text'),
  characterCount: document.querySelector('#character-count'),
  translateButton: document.querySelector('#translate-button'),
  clearTranslation: document.querySelector('#clear-translation'),
  swapLanguages: document.querySelector('#swap-languages'),
  translateStatus: document.querySelector('#translate-status'),
  translationOutput: document.querySelector('#translation-output'),
  translatedText: document.querySelector('#translated-text'),
  translationAlternatives: document.querySelector('#translation-alternatives'),
  alternativeList: document.querySelector('#alternative-list'),
  outputLanguage: document.querySelector('#output-language'),
  copyTranslation: document.querySelector('#copy-translation'),
  savePhrase: document.querySelector('#save-phrase'),
  lessonForm: document.querySelector('#lesson-form'),
  lessonLanguage: document.querySelector('#lesson-language'),
  lessonButton: document.querySelector('#lesson-button'),
  lessonStatus: document.querySelector('#lesson-status'),
  lessonContent: document.querySelector('#lesson-content'),
  lessonQuestion: document.querySelector('#lesson-question'),
  lessonOptions: document.querySelector('#lesson-options'),
  lessonFeedback: document.querySelector('#lesson-feedback'),
  nextLesson: document.querySelector('#next-lesson'),
  statScore: document.querySelector('#stat-score'),
  statTotal: document.querySelector('#stat-total'),
  statStreak: document.querySelector('#stat-streak'),
  phrasebookList: document.querySelector('#phrasebook-list'),
  phrasebookEmpty: document.querySelector('#phrasebook-empty'),
  phrasebookSearch: document.querySelector('#phrasebook-search'),
  phrasebookStatus: document.querySelector('#phrasebook-status'),
  clearPhrasebook: document.querySelector('#clear-phrasebook'),
  exportPhrasebook: document.querySelector('#export-phrasebook'),
  importPhrasebook: document.querySelector('#import-phrasebook'),
  importPhrasebookFile: document.querySelector('#import-phrasebook-file')
};

let currentTranslation = null;
let currentLesson = null;
let phrasebook = loadPhrasebook();
let translationCache = loadTranslationCache();
let stats = loadStats();

function createId() {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
}

function loadStored(key, fallback) {
  try {
    const value = window.localStorage.getItem(key);
    return value ? JSON.parse(value) : fallback;
  } catch {
    return fallback;
  }
}

function store(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    return false;
  }
  return true;
}

function normalizePhrase(value) {
  if (!value || typeof value !== 'object') {
    return null;
  }
  const sourceText = typeof value.sourceText === 'string' ? value.sourceText.trim() : '';
  const translation = typeof value.translation === 'string' ? value.translation.trim() : '';
  const { sourceLanguage, targetLanguage } = value;
  if (
    !sourceText ||
    !translation ||
    !Object.hasOwn(languageNames, sourceLanguage) ||
    !Object.hasOwn(languageNames, targetLanguage)
  ) {
    return null;
  }
  return {
    id: typeof value.id === 'string' && value.id ? value.id : createId(),
    sourceText,
    translation,
    sourceLanguage,
    targetLanguage,
    createdAt: typeof value.createdAt === 'string' ? value.createdAt : new Date().toISOString()
  };
}

function loadPhrasebook() {
  const value = loadStored('hari.phrasebook', []);
  if (!Array.isArray(value)) {
    return [];
  }
  return value.map(normalizePhrase).filter(Boolean).slice(0, 500);
}

function loadTranslationCache() {
  const value = loadStored('hari.translationCache', []);
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .filter(
      (entry) =>
        entry &&
        typeof entry.text === 'string' &&
        entry.text.trim() &&
        typeof entry.translation === 'string' &&
        entry.translation.trim() &&
        Object.hasOwn(languageNames, entry.sourceLanguage) &&
        Object.hasOwn(languageNames, entry.targetLanguage)
    )
    .map((entry) => ({
      text: entry.text.trim(),
      translation: entry.translation.trim(),
      sourceLanguage: entry.sourceLanguage,
      targetLanguage: entry.targetLanguage,
      alternatives: Array.isArray(entry.alternatives)
        ? entry.alternatives.filter((alternative) => typeof alternative === 'string' && alternative.trim()).slice(0, 3)
        : [],
      cachedAt: typeof entry.cachedAt === 'string' ? entry.cachedAt : new Date().toISOString()
    }))
    .slice(0, 100);
}

function loadStats() {
  const value = loadStored('hari.stats', {});
  const number = (key) => (Number.isFinite(value?.[key]) && value[key] >= 0 ? value[key] : 0);
  return {
    score: number('score'),
    total: number('total'),
    streak: number('streak'),
    bestStreak: number('bestStreak')
  };
}

function makeElement(tag, className, text) {
  const node = document.createElement(tag);
  if (className) {
    node.className = className;
  }
  if (text !== undefined) {
    node.textContent = text;
  }
  return node;
}

function setStatus(element, message, type = '') {
  element.textContent = message;
  element.className = `form-status${type ? ` ${type}` : ''}`;
}

function populateLanguages(select, selected, includeAuto = false) {
  if (includeAuto) {
    const option = document.createElement('option');
    option.value = 'auto';
    option.textContent = 'Detect language';
    select.append(option);
  }
  const options = Object.entries(languageNames).sort((a, b) => a[1].localeCompare(b[1]));
  for (const [code, name] of options) {
    const option = document.createElement('option');
    option.value = code;
    option.textContent = name;
    select.append(option);
  }
  select.value = selected;
}

async function apiRequest(url, body) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error('The server returned an unexpected response. Please try again.');
  }
  if (!response.ok) {
    const error = new Error(data.error || 'Something went wrong. Please try again.');
    error.status = response.status;
    error.code = data.code;
    throw error;
  }
  return data;
}

function updateCharacterCount() {
  elements.characterCount.textContent = `${elements.sourceText.value.length} / 2000`;
}

function renderAlternatives(alternatives) {
  elements.alternativeList.replaceChildren();
  elements.translationAlternatives.hidden = alternatives.length === 0;

  for (const alternative of alternatives) {
    const button = makeElement('button', 'alternative-option', alternative);
    button.type = 'button';
    button.classList.toggle('selected', currentTranslation?.translation === alternative);
    button.addEventListener('click', () => {
      if (!currentTranslation) {
        return;
      }
      currentTranslation = { ...currentTranslation, translation: alternative };
      elements.translatedText.textContent = alternative;
      for (const option of elements.alternativeList.querySelectorAll('button')) {
        option.classList.toggle('selected', option.textContent === alternative);
      }
      cacheTranslation(currentTranslation);
      setStatus(elements.translateStatus, 'Alternative selected. Save it to your phrasebook if you like it.', 'success');
    });
    elements.alternativeList.append(button);
  }
}

function renderTranslation(translation) {
  currentTranslation = {
    ...translation,
    alternatives: Array.isArray(translation.alternatives) ? translation.alternatives : []
  };
  elements.translatedText.textContent = translation.translation;
  elements.translatedText.lang = translation.targetLanguage;
  elements.outputLanguage.textContent = `${languageNames[translation.sourceLanguage]} → ${languageNames[translation.targetLanguage]}`;
  elements.translationOutput.hidden = false;
  renderAlternatives(currentTranslation.alternatives);
}

function cacheTranslation(translation) {
  const entry = {
    text: translation.text,
    translation: translation.translation,
    sourceLanguage: translation.sourceLanguage,
    targetLanguage: translation.targetLanguage,
    alternatives: Array.isArray(translation.alternatives) ? translation.alternatives.slice(0, 3) : [],
    cachedAt: new Date().toISOString()
  };
  translationCache = [
    entry,
    ...translationCache.filter(
      (cached) =>
        !(
          cached.text === entry.text &&
          cached.sourceLanguage === entry.sourceLanguage &&
          cached.targetLanguage === entry.targetLanguage
        )
    )
  ].slice(0, 100);
  store('hari.translationCache', translationCache);
}

function findCachedTranslation(text, sourceLanguage, targetLanguage) {
  return (
    translationCache.find(
      (entry) =>
        entry.text === text && entry.sourceLanguage === sourceLanguage && entry.targetLanguage === targetLanguage
    ) ?? null
  );
}

function phraseKey(phrase) {
  return `${phrase.sourceLanguage}\u0000${phrase.targetLanguage}\u0000${phrase.sourceText}\u0000${phrase.translation}`;
}

function renderPhrasebook() {
  const query = elements.phrasebookSearch.value.trim().toLocaleLowerCase();
  const visiblePhrases = phrasebook.filter((phrase) => {
    const searchable = `${phrase.sourceText} ${phrase.translation} ${languageNames[phrase.sourceLanguage]} ${languageNames[phrase.targetLanguage]}`.toLocaleLowerCase();
    return searchable.includes(query);
  });

  elements.phrasebookList.replaceChildren();
  elements.phrasebookEmpty.hidden = visiblePhrases.length > 0;
  elements.clearPhrasebook.hidden = phrasebook.length === 0;
  elements.exportPhrasebook.hidden = phrasebook.length === 0;
  elements.phrasebookEmpty.textContent = phrasebook.length
    ? 'No saved phrases match your search.'
    : 'Save a translation to build your personal phrasebook. It stays in this browser.';

  for (const phrase of visiblePhrases) {
    const item = makeElement('li', 'phrase-item');
    const content = makeElement('div');
    const meta = makeElement(
      'div',
      'phrase-meta',
      `${languageNames[phrase.sourceLanguage]} → ${languageNames[phrase.targetLanguage]}`
    );
    const source = makeElement('p', 'phrase-source', phrase.sourceText);
    const translation = makeElement('p', 'phrase-translation', phrase.translation);
    const remove = makeElement('button', 'remove-phrase', 'Remove');
    remove.type = 'button';
    remove.setAttribute('aria-label', `Remove saved phrase: ${phrase.translation}`);
    remove.addEventListener('click', () => {
      phrasebook = phrasebook.filter((entry) => entry.id !== phrase.id);
      store('hari.phrasebook', phrasebook);
      renderPhrasebook();
      setStatus(elements.phrasebookStatus, 'Phrase removed.', 'success');
    });
    content.append(meta, source, translation);
    item.append(content, remove);
    elements.phrasebookList.append(item);
  }
}

function renderStats() {
  elements.statScore.textContent = String(stats.score);
  elements.statTotal.textContent = String(stats.total);
  elements.statStreak.textContent = String(stats.streak);
}

function shuffle(items) {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const randomIndex = Math.floor(Math.random() * (index + 1));
    [result[index], result[randomIndex]] = [result[randomIndex], result[index]];
  }
  return result;
}

function randomItem(items) {
  return items[Math.floor(Math.random() * items.length)];
}

function practiceItems(language) {
  return phrasebook
    .filter((phrase) => phrase.sourceLanguage === language || phrase.targetLanguage === language)
    .map((phrase) => {
      const learningTarget = phrase.targetLanguage === language;
      return {
        phrase,
        prompt: learningTarget ? phrase.sourceText : phrase.translation,
        answer: learningTarget ? phrase.translation : phrase.sourceText
      };
    });
}

function renderLesson(lesson) {
  currentLesson = lesson;
  elements.lessonContent.hidden = false;
  elements.lessonQuestion.textContent = lesson.question;
  elements.lessonOptions.replaceChildren();
  elements.lessonFeedback.hidden = true;
  elements.lessonFeedback.replaceChildren();
  elements.nextLesson.hidden = true;
  elements.nextLesson.textContent = 'Next practice';
  elements.lessonButton.textContent = 'Practice again';

  for (const option of lesson.options) {
    const button = makeElement('button', 'lesson-option', option);
    button.type = 'button';
    button.addEventListener('click', () => answerLesson(option, button));
    elements.lessonOptions.append(button);
  }
}

function renderFlashcard(item) {
  currentLesson = { type: 'flashcard', item };
  elements.lessonContent.hidden = false;
  elements.lessonQuestion.textContent = `${languageNames[item.phrase.sourceLanguage]}: ${item.phrase.sourceText}`;
  elements.lessonOptions.replaceChildren();
  elements.lessonFeedback.hidden = true;
  elements.lessonFeedback.replaceChildren();
  elements.nextLesson.hidden = true;
  elements.nextLesson.textContent = 'Next phrase';
  elements.lessonButton.textContent = 'Practice again';

  const showAnswer = makeElement('button', 'lesson-option', 'Show answer');
  showAnswer.type = 'button';
  showAnswer.addEventListener('click', () => {
    showAnswer.disabled = true;
    showAnswer.classList.add('correct');
    const answer = makeElement('strong', '', item.phrase.translation);
    const source = makeElement('span', '', `  ${item.phrase.sourceText}`);
    elements.lessonFeedback.replaceChildren(answer, source);
    elements.lessonFeedback.hidden = false;
    elements.nextLesson.hidden = false;
    elements.nextLesson.focus();
  });
  elements.lessonOptions.append(showAnswer);
}

function renderQuiz(items, selected, language) {
  const distractors = shuffle([
    ...new Set(items.filter((item) => item !== selected).map((item) => item.answer))
  ])
    .filter((answer) => answer !== selected.answer)
    .slice(0, 3);
  const lesson = {
    type: 'quiz',
    question: `How do you say “${selected.prompt}” in ${languageNames[language]}?`,
    options: shuffle([selected.answer, ...distractors]),
    answer: selected.answer,
    explanation: `Saved phrase: ${selected.phrase.sourceText} → ${selected.phrase.translation}`
  };
  renderLesson(lesson);
}

function answerLesson(selectedOption, selectedButton) {
  if (!currentLesson || currentLesson.type !== 'quiz' || elements.lessonOptions.querySelector('button:disabled')) {
    return;
  }

  const correct = selectedOption === currentLesson.answer;
  for (const button of elements.lessonOptions.querySelectorAll('button')) {
    button.disabled = true;
    if (button.textContent === currentLesson.answer) {
      button.classList.add('correct');
    }
  }
  if (!correct) {
    selectedButton.classList.add('incorrect');
  }

  stats.total += 1;
  if (correct) {
    stats.score += 1;
    stats.streak += 1;
    stats.bestStreak = Math.max(stats.bestStreak, stats.streak);
  } else {
    stats.streak = 0;
  }
  store('hari.stats', stats);
  renderStats();

  const heading = makeElement('strong', '', correct ? 'Correct! ' : 'Not quite. ');
  elements.lessonFeedback.replaceChildren(heading, document.createTextNode(`${currentLesson.explanation} Answer: ${currentLesson.answer}.`));
  elements.lessonFeedback.hidden = false;
  elements.nextLesson.hidden = false;
  elements.nextLesson.focus();
}

function startLocalLesson() {
  const language = elements.lessonLanguage.value;
  const items = practiceItems(language);
  if (items.length === 0) {
    currentLesson = null;
    elements.lessonContent.hidden = true;
    setStatus(elements.lessonStatus, 'Save a translation in this language first, then come back to practice.', 'error');
    return;
  }

  const selected = randomItem(items);
  const uniqueAnswers = new Set(items.map((item) => item.answer));
  if (items.length < 4 || uniqueAnswers.size < 4) {
    renderFlashcard(selected);
    setStatus(elements.lessonStatus, 'Flashcard practice. Save at least four distinct phrases in this language to unlock quizzes.');
    return;
  }

  renderQuiz(items, selected, language);
  setStatus(elements.lessonStatus, '');
}

elements.translateForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const text = elements.sourceText.value.trim();
  const sourceLanguage = elements.sourceLanguage.value;
  const targetLanguage = elements.targetLanguage.value;
  if (!text) {
    setStatus(elements.translateStatus, 'Enter some text to translate.', 'error');
    elements.sourceText.focus();
    return;
  }
  if (sourceLanguage === targetLanguage) {
    setStatus(elements.translateStatus, 'Choose two different languages.', 'error');
    return;
  }

  const cached = findCachedTranslation(text, sourceLanguage, targetLanguage);
  const showCached = (message) => {
    if (!cached) {
      return false;
    }
    renderTranslation(cached);
    setStatus(elements.translateStatus, message, 'success');
    return true;
  };

  if (navigator.onLine === false && showCached('You appear to be offline. Showing a saved translation.')) {
    return;
  }

  const label = elements.translateButton.querySelector('span');
  elements.translateButton.disabled = true;
  if (label) {
    label.textContent = 'Translating...';
  }
  setStatus(elements.translateStatus, 'Looking up your custom dictionary...');

  try {
    const translation = await apiRequest('/api/translate', { text, sourceLanguage, targetLanguage });
    renderTranslation(translation);
    cacheTranslation(translation);
    setStatus(elements.translateStatus, 'Translation ready.', 'success');
  } catch (error) {
    const canUseCache = !error.status || error.status === 429 || error.status >= 500;
    if (!canUseCache || !showCached('Showing your saved translation because the online service is unavailable.')) {
      setStatus(elements.translateStatus, error.message, 'error');
    }
  } finally {
    elements.translateButton.disabled = false;
    if (label) {
      label.textContent = 'Translate';
    }
  }
});

elements.sourceText.addEventListener('input', updateCharacterCount);
elements.sourceText.addEventListener('keydown', (event) => {
  if (!event.isComposing && (event.ctrlKey || event.metaKey) && event.key === 'Enter') {
    event.preventDefault();
    elements.translateForm.requestSubmit();
  }
});

elements.phrasebookSearch.addEventListener('input', renderPhrasebook);

elements.clearTranslation.addEventListener('click', () => {
  elements.sourceText.value = '';
  currentTranslation = null;
  elements.translationOutput.hidden = true;
  setStatus(elements.translateStatus, '');
  updateCharacterCount();
  elements.sourceText.focus();
});

elements.swapLanguages.addEventListener('click', () => {
  const previousSource = elements.sourceLanguage.value;
  elements.sourceLanguage.value = elements.targetLanguage.value;
  elements.targetLanguage.value = previousSource;

  if (currentTranslation) {
    const swapped = {
      text: currentTranslation.translation,
      translation: currentTranslation.text,
      sourceLanguage: currentTranslation.targetLanguage,
      targetLanguage: currentTranslation.sourceLanguage,
      alternatives: []
    };
    elements.sourceText.value = swapped.text;
    renderTranslation(swapped);
    updateCharacterCount();
  }
});

elements.copyTranslation.addEventListener('click', async () => {
  if (!currentTranslation) {
    return;
  }
  try {
    await navigator.clipboard.writeText(currentTranslation.translation);
    setStatus(elements.translateStatus, 'Translation copied.', 'success');
  } catch {
    setStatus(elements.translateStatus, 'Could not access the clipboard. Select the translation to copy it.', 'error');
  }
});

elements.savePhrase.addEventListener('click', () => {
  if (!currentTranslation) {
    return;
  }
  const phrase = normalizePhrase({
    id: createId(),
    sourceText: currentTranslation.text,
    translation: currentTranslation.translation,
    sourceLanguage: currentTranslation.sourceLanguage,
    targetLanguage: currentTranslation.targetLanguage,
    createdAt: new Date().toISOString()
  });
  if (!phrase) {
    setStatus(elements.translateStatus, 'This phrase could not be saved.', 'error');
    return;
  }
  phrasebook = [phrase, ...phrasebook].slice(0, 500);
  store('hari.phrasebook', phrasebook);
  renderPhrasebook();
  setStatus(elements.translateStatus, 'Phrase saved to your phrasebook.', 'success');
});

elements.lessonForm.addEventListener('submit', (event) => {
  event.preventDefault();
  startLocalLesson();
});

elements.nextLesson.addEventListener('click', () => {
  elements.lessonForm.requestSubmit();
});

elements.exportPhrasebook.addEventListener('click', () => {
  if (phrasebook.length === 0) {
    return;
  }
  const blob = new Blob([JSON.stringify({ version: 1, phrases: phrasebook }, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'hari-phrasebook.json';
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  setStatus(elements.phrasebookStatus, `Exported ${phrasebook.length} phrase${phrasebook.length === 1 ? '' : 's'}.`, 'success');
});

elements.importPhrasebook.addEventListener('click', () => {
  elements.importPhrasebookFile.click();
});

elements.importPhrasebookFile.addEventListener('change', async () => {
  const [file] = elements.importPhrasebookFile.files;
  if (!file) {
    return;
  }

  try {
    if (file.size > 1_000_000) {
      throw new Error('Choose a JSON file smaller than 1 MB.');
    }
    const data = JSON.parse(await file.text());
    const incoming = Array.isArray(data) ? data : data?.phrases;
    if (!Array.isArray(incoming)) {
      throw new Error('The file does not contain a phrasebook array.');
    }
    const normalized = incoming.map(normalizePhrase).filter(Boolean).slice(0, 500);
    const existingKeys = new Set(phrasebook.map(phraseKey));
    const additions = [];
    for (const phrase of normalized) {
      const key = phraseKey(phrase);
      if (!existingKeys.has(key)) {
        existingKeys.add(key);
        additions.push(phrase);
      }
    }
    phrasebook = [...additions, ...phrasebook].slice(0, 500);
    store('hari.phrasebook', phrasebook);
    renderPhrasebook();
    setStatus(elements.phrasebookStatus, `Imported ${additions.length} new phrase${additions.length === 1 ? '' : 's'}.`, 'success');
  } catch (error) {
    setStatus(elements.phrasebookStatus, error.message || 'Could not import this phrasebook.', 'error');
  } finally {
    elements.importPhrasebookFile.value = '';
  }
});

elements.clearPhrasebook.addEventListener('click', () => {
  if (phrasebook.length > 0 && window.confirm('Clear all saved phrases?')) {
    phrasebook = [];
    currentLesson = null;
    elements.lessonContent.hidden = true;
    store('hari.phrasebook', phrasebook);
    renderPhrasebook();
    setStatus(elements.phrasebookStatus, 'Phrasebook cleared.', 'success');
  }
});

populateLanguages(elements.sourceLanguage, 'auto', true);
populateLanguages(elements.targetLanguage, 'es');
populateLanguages(elements.lessonLanguage, 'es');
renderPhrasebook();
renderStats();
updateCharacterCount();
