const languageNames = {
  ar: 'Arabic',
  bn: 'Bengali',
  de: 'German',
  en: 'English',
  es: 'Spanish',
  fr: 'French',
  gu: 'Gujarati',
  hi: 'Hindi',
  it: 'Italian',
  ja: 'Japanese',
  kn: 'Kannada',
  ko: 'Korean',
  ml: 'Malayalam',
  mr: 'Marathi',
  pt: 'Portuguese',
  ru: 'Russian',
  ta: 'Tamil',
  te: 'Telugu',
  ur: 'Urdu',
  zh: 'Chinese'
};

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
  outputLanguage: document.querySelector('#output-language'),
  copyTranslation: document.querySelector('#copy-translation'),
  savePhrase: document.querySelector('#save-phrase'),
  lessonForm: document.querySelector('#lesson-form'),
  lessonLanguage: document.querySelector('#lesson-language'),
  lessonLevel: document.querySelector('#lesson-level'),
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
  clearPhrasebook: document.querySelector('#clear-phrasebook')
};

let currentTranslation = null;
let currentLesson = null;
let phrasebook = loadPhrasebook();
let stats = loadStats();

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

function loadPhrasebook() {
  const value = loadStored('hari.phrasebook', []);
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter(
    (phrase) =>
      phrase &&
      typeof phrase.id === 'string' &&
      typeof phrase.sourceText === 'string' &&
      typeof phrase.translation === 'string' &&
      typeof phrase.sourceLanguage === 'string' &&
      typeof phrase.targetLanguage === 'string'
  );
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

function populateLanguages(select, selected) {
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
    throw new Error(data.error || 'Something went wrong. Please try again.');
  }
  return data;
}

function updateCharacterCount() {
  elements.characterCount.textContent = `${elements.sourceText.value.length} / 2000`;
}

function renderTranslation(translation) {
  currentTranslation = translation;
  elements.translatedText.textContent = translation.translation;
  elements.outputLanguage.textContent = `${languageNames[translation.sourceLanguage]} → ${languageNames[translation.targetLanguage]}`;
  elements.translationOutput.hidden = false;
}

function renderPhrasebook() {
  elements.phrasebookList.replaceChildren();
  elements.phrasebookEmpty.hidden = phrasebook.length > 0;
  elements.clearPhrasebook.hidden = phrasebook.length === 0;

  for (const phrase of phrasebook) {
    const item = makeElement('li', 'phrase-item');
    const content = makeElement('div');
    const meta = makeElement(
      'div',
      'phrase-meta',
      `${languageNames[phrase.sourceLanguage] || phrase.sourceLanguage} → ${languageNames[phrase.targetLanguage] || phrase.targetLanguage}`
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

function renderLesson(lesson) {
  currentLesson = lesson;
  elements.lessonContent.hidden = false;
  elements.lessonQuestion.textContent = lesson.question;
  elements.lessonOptions.replaceChildren();
  elements.lessonFeedback.hidden = true;
  elements.lessonFeedback.replaceChildren();
  elements.nextLesson.hidden = true;
  elements.lessonButton.textContent = 'New lesson';

  for (const option of lesson.options) {
    const button = makeElement('button', 'lesson-option', option);
    button.type = 'button';
    button.addEventListener('click', () => answerLesson(option, button));
    elements.lessonOptions.append(button);
  }
}

function answerLesson(selectedOption, selectedButton) {
  if (!currentLesson || elements.lessonOptions.querySelector('button:disabled')) {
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

elements.translateForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const text = elements.sourceText.value.trim();
  if (!text) {
    setStatus(elements.translateStatus, 'Enter some text to translate.', 'error');
    elements.sourceText.focus();
    return;
  }
  if (elements.sourceLanguage.value === elements.targetLanguage.value) {
    setStatus(elements.translateStatus, 'Choose two different languages.', 'error');
    return;
  }

  const label = elements.translateButton.querySelector('span');
  elements.translateButton.disabled = true;
  if (label) {
    label.textContent = 'Translating...';
  }
  setStatus(elements.translateStatus, 'Finding the right words...');

  try {
    const translation = await apiRequest('/api/translate', {
      text,
      sourceLanguage: elements.sourceLanguage.value,
      targetLanguage: elements.targetLanguage.value
    });
    renderTranslation(translation);
    setStatus(elements.translateStatus, 'Translation ready.', 'success');
  } catch (error) {
    setStatus(elements.translateStatus, error.message, 'error');
  } finally {
    elements.translateButton.disabled = false;
    if (label) {
      label.textContent = 'Translate';
    }
  }
});

elements.sourceText.addEventListener('input', updateCharacterCount);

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
      targetLanguage: currentTranslation.sourceLanguage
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
  const phrase = {
    id: globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`,
    sourceText: currentTranslation.text,
    translation: currentTranslation.translation,
    sourceLanguage: currentTranslation.sourceLanguage,
    targetLanguage: currentTranslation.targetLanguage,
    createdAt: new Date().toISOString()
  };
  phrasebook = [phrase, ...phrasebook];
  store('hari.phrasebook', phrasebook);
  renderPhrasebook();
  setStatus(elements.translateStatus, 'Phrase saved to your phrasebook.', 'success');
});

elements.lessonForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  elements.lessonButton.disabled = true;
  elements.lessonButton.textContent = 'Creating lesson...';
  setStatus(elements.lessonStatus, 'Preparing a lesson just for you...');

  try {
    const lesson = await apiRequest('/api/lesson', {
      language: elements.lessonLanguage.value,
      level: elements.lessonLevel.value
    });
    renderLesson(lesson);
    setStatus(elements.lessonStatus, '');
  } catch (error) {
    setStatus(elements.lessonStatus, error.message, 'error');
    elements.lessonButton.textContent = 'Start a lesson';
  } finally {
    elements.lessonButton.disabled = false;
  }
});

elements.nextLesson.addEventListener('click', () => {
  elements.lessonForm.requestSubmit();
});

elements.clearPhrasebook.addEventListener('click', () => {
  if (phrasebook.length > 0 && window.confirm('Clear all saved phrases?')) {
    phrasebook = [];
    store('hari.phrasebook', phrasebook);
    renderPhrasebook();
  }
});

populateLanguages(elements.sourceLanguage, 'en');
populateLanguages(elements.targetLanguage, 'es');
populateLanguages(elements.lessonLanguage, 'es');
renderPhrasebook();
renderStats();
updateCharacterCount();
