'use strict';

/**
 * VoteWise — app.js
 * Frontend logic for chat, quiz, translation, and Google Charts
 */

// ─── APPLICATION STATE ────────────────────────────────────────────────────────
const state = {
  chatHistory: [],
  currentLanguage: 'en',
  isLoading: false,
  quiz: {
    questions: [],
    currentIndex: 0,
    score: 0,
    answered: false,
  },
  chartsReady: false,
  timelineRendered: false,
};

const CIVIC_FACTS = [
  'More than 150 million Americans voted in the 2020 presidential election — the highest turnout in over a century.',
  'The United States has held a presidential election every four years since 1788, without interruption.',
  'Oregon became the first U.S. state to conduct all elections entirely by mail in 1998.',
  'The Voting Rights Act of 1965 is considered one of the most transformative pieces of legislation in American history.',
  'There are over 10,000 distinct election jurisdictions across the United States.',
  'Early voting is now available in 47 states and Washington D.C.',
  'The Electoral College system was established by Article II of the U.S. Constitution in 1787.',
  'More than 775,000 poll workers serve during each national election in the United States.',
  'The 15th Amendment (1870) prohibits denying the right to vote based on race, color, or previous servitude.',
  'The Help America Vote Act (HAVA) of 2002 modernised federal election standards nationwide.',
];

// ─── DOM REFERENCES ───────────────────────────────────────────────────────────
const chatMessages  = document.getElementById('chat-messages');
const chatInput     = document.getElementById('chat-input');
const sendBtn       = document.getElementById('send-btn');
const topicsList    = document.getElementById('topics-list');
const factText      = document.getElementById('fact-text');
const langSelect    = document.getElementById('language-select');

// ─── TAB NAVIGATION ───────────────────────────────────────────────────────────
const navTabs    = document.querySelectorAll('.nav-tab');
const tabPanels  = document.querySelectorAll('.tab-content');

navTabs.forEach((tab) => {
  tab.addEventListener('click', () => {
    const target = tab.dataset.tab;

    navTabs.forEach((t) => {
      t.classList.remove('active');
      t.setAttribute('aria-selected', 'false');
    });

    tabPanels.forEach((p) => p.classList.remove('active'));

    tab.classList.add('active');
    tab.setAttribute('aria-selected', 'true');
    document.getElementById('tab-' + target).classList.add('active');

    // Lazy-render the timeline chart when learn tab is first opened
    if (target === 'learn' && !state.timelineRendered) {
      renderElectionTimeline();
    }
  });
});

// ─── CIVIC FACTS ROTATOR ──────────────────────────────────────────────────────
(function initFactRotator() {
  let index = 0;

  function showFact() {
    factText.style.opacity = '0';
    setTimeout(() => {
      factText.textContent = CIVIC_FACTS[index];
      factText.style.opacity = '1';
      index = (index + 1) % CIVIC_FACTS.length;
    }, 300);
  }

  showFact();
  setInterval(showFact, 8000);
})();

// ─── LOAD TOPICS ─────────────────────────────────────────────────────────────
async function loadTopics() {
  try {
    const res  = await fetch('/api/topics');
    const data = await res.json();

    topicsList.innerHTML = '';

    data.topics.forEach((topic) => {
      const btn = document.createElement('button');
      btn.className = 'topic-btn';
      btn.setAttribute('aria-label', 'Ask about: ' + topic.label);
      btn.innerHTML =
        '<span class="material-icons" aria-hidden="true">' + topic.icon + '</span>' +
        '<span>' + escapeHtml(topic.label) + '</span>';
      btn.addEventListener('click', () => sendMessage(topic.query));
      topicsList.appendChild(btn);
    });
  } catch (err) {
    topicsList.innerHTML = '<p class="loading-topics">Could not load topics.</p>';
    console.error('[topics]', err);
  }
}

// ─── CHAT ─────────────────────────────────────────────────────────────────────
chatInput.addEventListener('input', () => {
  chatInput.style.height = 'auto';
  chatInput.style.height = Math.min(chatInput.scrollHeight, 140) + 'px';
});

chatInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    handleSend();
  }
});

sendBtn.addEventListener('click', handleSend);

function handleSend() {
  const text = chatInput.value.trim();
  if (!text || state.isLoading) return;
  sendMessage(text);
}

async function sendMessage(text) {
  if (!text.trim()) return;

  chatInput.value = '';
  chatInput.style.height = 'auto';

  appendMessage('user', text);
  state.chatHistory.push({ role: 'user', content: text });

  const loadingId = showTypingIndicator();
  state.isLoading = true;
  sendBtn.disabled = true;

  try {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: text,
        history: state.chatHistory.slice(-10),
      }),
    });

    const data = await res.json();
    removeTypingIndicator(loadingId);

    if (!res.ok) throw new Error(data.error || 'Request failed');

    let responseText = data.response;
    state.chatHistory.push({ role: 'assistant', content: responseText });

    // Translate if a non-English language is selected
    if (state.currentLanguage !== 'en') {
      responseText = await translateText(responseText, state.currentLanguage);
    }

    appendMessage('assistant', responseText);
  } catch (err) {
    removeTypingIndicator(loadingId);
    appendMessage(
      'assistant',
      'I'm sorry, I encountered an error reaching the server. Please check your connection and try again.'
    );
    console.error('[chat]', err);
  } finally {
    state.isLoading = false;
    sendBtn.disabled = false;
    chatInput.focus();
  }
}

function appendMessage(role, text) {
  const article = document.createElement('article');
  article.className = 'message ' + (role === 'assistant' ? 'assistant-message' : 'user-message');

  const isAssistant = role === 'assistant';
  const avatarHtml  = '<div class="msg-avatar" aria-hidden="true">' + (isAssistant ? '🗳️' : '👤') + '</div>';

  article.innerHTML =
    (!isAssistant ? '' : avatarHtml) +
    '<div class="msg-body">' +
      '<div class="msg-bubble">' + formatMessage(text) + '</div>' +
      (isAssistant ? '<span class="msg-sender">VoteWise</span>' : '') +
    '</div>' +
    (isAssistant ? '' : avatarHtml);

  chatMessages.appendChild(article);
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

function showTypingIndicator() {
  const id  = 'typing-' + Date.now();
  const div = document.createElement('article');
  div.id        = id;
  div.className = 'message assistant-message';
  div.setAttribute('aria-label', 'VoteWise is typing');
  div.innerHTML =
    '<div class="msg-avatar" aria-hidden="true">🗳️</div>' +
    '<div class="msg-body"><div class="msg-bubble typing-indicator">' +
    '<span></span><span></span><span></span>' +
    '</div></div>';
  chatMessages.appendChild(div);
  chatMessages.scrollTop = chatMessages.scrollHeight;
  return id;
}

function removeTypingIndicator(id) {
  const el = document.getElementById(id);
  if (el) el.remove();
}

/**
 * Convert plain text (with basic Markdown) to safe HTML.
 */
function formatMessage(raw) {
  // 1. Escape HTML to prevent XSS
  let html = escapeHtml(raw);

  // 2. Headings
  html = html.replace(/^### (.+)$/gm, '<h4>$1</h4>');
  html = html.replace(/^## (.+)$/gm,  '<h3>$1</h3>');

  // 3. Bold / Italic
  html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/\*(.+?)\*/g,     '<em>$1</em>');

  // 4. Bullet lists
  html = html.replace(/^[•\-\*] (.+)$/gm, '<li>$1</li>');
  html = html.replace(/(<li>[\s\S]+?<\/li>)(\n|$)/g, (match) => '<ul>' + match + '</ul>');

  // 5. Paragraphs from double newlines
  html = html.replace(/\n{2,}/g, '</p><p>');

  // 6. Remaining single newlines
  html = html.replace(/\n/g, '<br>');

  return '<p>' + html + '</p>';
}

function escapeHtml(text) {
  const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' };
  return String(text).replace(/[&<>"']/g, (c) => map[c]);
}

// ─── LANGUAGE SELECTOR / GOOGLE TRANSLATE ────────────────────────────────────
langSelect.addEventListener('change', () => {
  state.currentLanguage = langSelect.value;
});

async function translateText(text, targetLang) {
  try {
    const res  = await fetch('/api/translate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: text, targetLanguage: targetLang }),
    });
    const data = await res.json();
    return data.translatedText || text;
  } catch (err) {
    console.warn('[translate] Falling back to original text:', err);
    return text;
  }
}

// ─── QUIZ ─────────────────────────────────────────────────────────────────────
async function loadQuiz() {
  try {
    const res  = await fetch('/api/quiz');
    const data = await res.json();
    state.quiz.questions = data.questions || [];
  } catch (err) {
    console.error('[quiz] Failed to load questions:', err);
  }
}

document.getElementById('start-quiz-btn').addEventListener('click', startQuiz);
document.getElementById('next-btn').addEventListener('click', nextQuestion);
document.getElementById('retake-quiz-btn').addEventListener('click', startQuiz);
document.getElementById('chat-from-quiz-btn').addEventListener('click', () => {
  navTabs[0].click(); // switch to chat tab
});

function startQuiz() {
  state.quiz.currentIndex = 0;
  state.quiz.score        = 0;
  state.quiz.answered     = false;

  document.getElementById('quiz-intro').style.display   = 'none';
  document.getElementById('quiz-results').style.display = 'none';
  document.getElementById('quiz-question').style.display = 'block';

  showQuestion();
}

function showQuestion() {
  if (!state.quiz.questions.length) {
    document.getElementById('question-text').textContent = 'Questions could not be loaded. Please refresh the page.';
    return;
  }

  const q     = state.quiz.questions[state.quiz.currentIndex];
  const total = state.quiz.questions.length;

  state.quiz.answered = false;

  // Progress bar
  const pct = Math.round((state.quiz.currentIndex / total) * 100);
  const fill = document.getElementById('progress-fill');
  fill.style.width = pct + '%';
  fill.setAttribute('aria-valuenow', pct);
  document.getElementById('progress-text').textContent =
    'Question ' + (state.quiz.currentIndex + 1) + ' of ' + total;

  // Question
  document.getElementById('question-text').textContent = q.question;

  // Reset UI
  document.getElementById('explanation-box').style.display = 'none';
  document.getElementById('next-btn').style.display         = 'none';

  // Options
  const container = document.getElementById('options-container');
  container.innerHTML = '';

  q.options.forEach((option, index) => {
    const btn = document.createElement('button');
    btn.className  = 'option-btn';
    btn.textContent = option;
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-checked', 'false');
    btn.addEventListener('click', () => selectAnswer(index));
    container.appendChild(btn);
  });
}

function selectAnswer(selectedIndex) {
  if (state.quiz.answered) return;
  state.quiz.answered = true;

  const q         = state.quiz.questions[state.quiz.currentIndex];
  const isCorrect = selectedIndex === q.correct;

  if (isCorrect) state.quiz.score++;

  // Style option buttons
  const buttons = document.querySelectorAll('.option-btn');
  buttons.forEach((btn, index) => {
    btn.disabled = true;
    btn.setAttribute('aria-checked', index === selectedIndex ? 'true' : 'false');
    if (index === q.correct)                       btn.classList.add('correct');
    else if (index === selectedIndex && !isCorrect) btn.classList.add('incorrect');
  });

  // Show explanation
  const box = document.getElementById('explanation-box');
  box.innerHTML =
    '<div class="explanation-header ' + (isCorrect ? 'correct' : 'incorrect') + '">' +
    (isCorrect ? '✅ Correct!' : '❌ Not quite.') +
    '</div><p>' + escapeHtml(q.explanation) + '</p>';
  box.style.display = 'block';

  // Next / Finish button
  const isLast  = state.quiz.currentIndex === state.quiz.questions.length - 1;
  const nextBtn = document.getElementById('next-btn');
  nextBtn.innerHTML = isLast
    ? 'See Results <span class="material-icons" aria-hidden="true">emoji_events</span>'
    : 'Next Question <span class="material-icons" aria-hidden="true">arrow_forward</span>';
  nextBtn.style.display = 'flex';
}

function nextQuestion() {
  state.quiz.currentIndex++;
  if (state.quiz.currentIndex >= state.quiz.questions.length) {
    showResults();
  } else {
    showQuestion();
  }
}

function showResults() {
  document.getElementById('quiz-question').style.display = 'none';
  document.getElementById('quiz-results').style.display  = 'block';

  const score   = state.quiz.score;
  const total   = state.quiz.questions.length;
  const pct     = Math.round((score / total) * 100);

  let message;
  if      (pct >= 90) message = 'Outstanding! You\'re an election knowledge expert! 🌟';
  else if (pct >= 70) message = 'Great work! You really know your civic facts! 👍';
  else if (pct >= 50) message = 'Good effort! A bit more study and you\'ll be a pro! 📚';
  else                message = 'Keep learning — the more you know, the more empowered you are! 💪';

  document.getElementById('results-text').innerHTML =
    'You scored <strong>' + score + ' out of ' + total + '</strong> (' + pct + '%)' +
    '<br><em>' + escapeHtml(message) + '</em>';

  // Draw Google Charts donut chart
  drawScoreChart(score, total - score);
}

// ─── GOOGLE CHARTS ────────────────────────────────────────────────────────────
google.charts.load('current', { packages: ['corechart', 'timeline'] });
google.charts.setOnLoadCallback(() => {
  state.chartsReady = true;
});

function drawScoreChart(correct, incorrect) {
  function draw() {
    const data = google.visualization.arrayToDataTable([
      ['Result', 'Count'],
      ['Correct ✅',   correct],
      ['Incorrect ❌', incorrect],
    ]);

    const options = {
      pieHole:     0.45,
      colors:      ['#2e7d32', '#c62828'],
      legend:      { position: 'bottom', textStyle: { fontSize: 13 } },
      chartArea:   { width: '90%', height: '75%' },
      backgroundColor: 'transparent',
      pieSliceTextStyle: { fontSize: 14, bold: true },
    };

    const chart = new google.visualization.PieChart(document.getElementById('score-chart'));
    chart.draw(data, options);
  }

  if (state.chartsReady) {
    draw();
  } else {
    google.charts.setOnLoadCallback(draw);
  }
}

function renderElectionTimeline() {
  function draw() {
    const container = document.getElementById('election-timeline');
    if (!container) return;

    const dataTable = new google.visualization.DataTable();
    dataTable.addColumn({ type: 'string', id: 'Phase' });
    dataTable.addColumn({ type: 'string', id: 'Activity' });
    dataTable.addColumn({ type: 'date',   id: 'Start' });
    dataTable.addColumn({ type: 'date',   id: 'End' });

    // Illustrative 2024 U.S. election year timeline
    dataTable.addRows([
      ['Registration',     'Voter Registration Opens',       new Date(2024, 0, 1),  new Date(2024, 9, 7)  ],
      ['Primaries',        'Primary Elections',              new Date(2024, 0, 15), new Date(2024, 5, 30) ],
      ['Campaigns',        'Campaign & Convention Period',   new Date(2024, 0, 1),  new Date(2024, 10, 4) ],
      ['Early Voting',     'Early & Absentee Voting',        new Date(2024, 8, 15), new Date(2024, 10, 4) ],
      ['Election Day',     'General Election Day',           new Date(2024, 10, 5), new Date(2024, 10, 5) ],
      ['Counting',         'Vote Counting & Certification',  new Date(2024, 10, 5), new Date(2024, 11, 15)],
      ['Electoral College','Electoral College Vote',         new Date(2024, 11, 17),new Date(2024, 11, 17)],
      ['Inauguration',     'Presidential Inauguration',      new Date(2025, 0, 20), new Date(2025, 0, 20) ],
    ]);

    const options = {
      timeline:        { colorByRowLabel: true, showRowLabels: true },
      backgroundColor: 'transparent',
      height:          380,
    };

    const chart = new google.visualization.Timeline(container);
    chart.draw(dataTable, options);
    state.timelineRendered = true;
  }

  if (state.chartsReady) {
    draw();
  } else {
    google.charts.setOnLoadCallback(draw);
  }
}

// ─── INIT ─────────────────────────────────────────────────────────────────────
async function init() {
  await Promise.all([loadTopics(), loadQuiz()]);
}

init();
