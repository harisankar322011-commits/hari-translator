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
  elements.translatedText.lang = translation.targetLanguage;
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
  setStatus(elements.translateStatus, 'Contacting the free public translation service...');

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

elements.lessonForm.addEventListener('submit', (event) => {
  event.preventDefault();
  startLocalLesson();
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
