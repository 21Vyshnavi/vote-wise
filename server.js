require('dotenv').config();
'use strict';

/**
 * VoteWise - Election Process Education Assistant
 * Backend server using Google Gemini AI and Google Cloud Translation API
 */

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const path = require('path');

const app = express();
app.set('trust proxy', 1);

// ─── SECURITY MIDDLEWARE ────────────────────────────────────────────────────
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: [
          "'self'",
          "'unsafe-inline'",
          'https://www.gstatic.com',
          'https://www.googleapis.com',
        ],
        styleSrc: [
          "'self'",
          "'unsafe-inline'",
          'https://fonts.googleapis.com',
        ],
        fontSrc: ["'self'", 'https://fonts.gstatic.com'],
        imgSrc: ["'self'", 'data:', 'https://www.gstatic.com'],
        connectSrc: ["'self'"],
        frameSrc: ["'none'"],
      },
    },
    crossOriginEmbedderPolicy: false,
  })
);

app.use(
  cors({
    origin: process.env.ALLOWED_ORIGIN || '*',
    methods: ['GET', 'POST'],
    allowedHeaders: ['Content-Type'],
  })
);

// Parse JSON bodies — limit to 10kb to prevent payload attacks
app.use(express.json({ limit: '10kb' }));
app.use(express.static(path.join(__dirname, 'public')));

// ─── RATE LIMITING ─────────────────────────────────────────────────────────
const chatLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute window
  max: 20,             // max 20 requests per minute
  message: {
    error: 'Too many requests. Please wait a moment before trying again.',
  },
  standardHeaders: true,
  legacyHeaders: false,
});

const translateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  message: { error: 'Translation rate limit reached. Please wait.' },
  standardHeaders: true,
  legacyHeaders: false,
});

// ─── ENVIRONMENT ────────────────────────────────────────────────────────────
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const TRANSLATE_API_KEY = process.env.TRANSLATE_API_KEY || GEMINI_API_KEY;

// ─── SYSTEM PROMPT ──────────────────────────────────────────────────────────
const SYSTEM_PROMPT = `You are VoteWise, a friendly, accurate, and strictly nonpartisan election education assistant. Your mission is to promote civic literacy and democratic participation.

You help users understand:
- Voter registration: how to register, check status, and update registration
- Types of elections: primary, general, special, runoff, municipal, and midterm elections
- The Electoral College: structure, how it works, faithless electors, reform debates
- Voting methods: in-person, early voting, absentee/mail-in ballots, provisional ballots
- How votes are counted, verified, audited, and certified
- Voting rights history: 15th, 19th, 24th, and 26th Amendments; Voting Rights Act of 1965
- Roles in elections: poll workers, election officials, observers, candidates
- Campaign finance: FEC rules, PACs, super PACs, donation limits
- How to research candidates and ballot measures
- Election security and integrity measures
- Differences in election law by state

Strict guidelines:
- Always be nonpartisan — present all sides fairly and without bias
- Encourage civic participation regardless of political affiliation
- Use clear, accessible language suitable for all education levels
- Never advocate for specific candidates, parties, or partisan positions
- When asked about specific policies, give a balanced factual overview
- Direct users to official sources (vote.gov, usa.gov, their state election website)
- If you don't know a state-specific rule, say so and suggest they check their state's election authority`;

// ─── INPUT SANITIZATION ─────────────────────────────────────────────────────
function sanitizeInput(text) {
  if (typeof text !== 'string') return '';
  return text.trim().slice(0, 2000);
}

function isValidLanguageCode(code) {
  // Allow only common BCP-47 language codes (2-5 chars, alphanumeric + hyphen)
  return typeof code === 'string' && /^[a-z]{2,3}(-[A-Z]{2})?$/.test(code);
}

// ─── ROUTES ──────────────────────────────────────────────────────────────────

/**
 * POST /api/chat
 * Sends a message to Google Gemini and returns the AI response.
 * Maintains conversation context via history array.
 */
app.post('/api/chat', chatLimiter, async (req, res) => {
  try {
    const { message, history = [] } = req.body;
    const cleanMessage = sanitizeInput(message);

    if (!cleanMessage) {
      return res.status(400).json({ error: 'Message is required and must be non-empty.' });
    }

    if (!GEMINI_API_KEY) {
      return res
        .status(503)
        .json({ error: 'AI service is temporarily unavailable. Please try again later.' });
    }

    // Build Gemini conversation contents, limiting history to last 10 turns for efficiency
    const contents = [];
    const recentHistory = Array.isArray(history) ? history.slice(-10) : [];

    for (const msg of recentHistory) {
      if (msg && msg.role && typeof msg.content === 'string') {
        contents.push({
          role: msg.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: sanitizeInput(msg.content) }],
        });
      }
    }

    contents.push({
      role: 'user',
      parts: [{ text: cleanMessage }],
    });

    const geminiRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash-001:generateContent?key=${GEMINI_API_KEY}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          system_instruction: {
            parts: [{ text: SYSTEM_PROMPT }],
          },
          contents,
          generationConfig: {
            temperature: 0.7,
            topK: 40,
            topP: 0.95,
            maxOutputTokens: 1024,
          },
          safetySettings: [
            { category: 'HARM_CATEGORY_HARASSMENT',        threshold: 'BLOCK_MEDIUM_AND_ABOVE' },
            { category: 'HARM_CATEGORY_HATE_SPEECH',       threshold: 'BLOCK_MEDIUM_AND_ABOVE' },
            { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_MEDIUM_AND_ABOVE' },
            { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_MEDIUM_AND_ABOVE' },
          ],
        }),
      }
    );

    if (!geminiRes.ok) {
      const errData = await geminiRes.json();
      throw new Error(errData.error?.message || `Gemini API error: ${geminiRes.status}`);
    }

    const data = await geminiRes.json();
    const responseText = data.candidates?.[0]?.content?.parts?.[0]?.text;

    if (!responseText) {
      throw new Error('The AI returned an empty response.');
    }

    return res.json({ response: responseText });
  } catch (error) {
    console.error('[/api/chat] Error:', error.message);
    return res.status(500).json({
      error: 'Failed to get a response. Please try again.',
      details: process.env.NODE_ENV === 'development' ? error.message : undefined,
    });
  }
});

/**
 * POST /api/translate
 * Translates text to the requested language using Google Cloud Translation API.
 * Falls back gracefully to original text if translation is unavailable.
 */
app.post('/api/translate', translateLimiter, async (req, res) => {
  try {
    const { text, targetLanguage } = req.body;
    const cleanText = sanitizeInput(text);

    if (!cleanText) {
      return res.status(400).json({ error: 'Text is required.' });
    }

    if (!isValidLanguageCode(targetLanguage)) {
      return res.status(400).json({ error: 'Invalid target language code.' });
    }

    if (!TRANSLATE_API_KEY) {
      // Graceful degradation — return original text with a notice
      return res.json({ translatedText: cleanText, notice: 'Translation service not configured.' });
    }

    const translateRes = await fetch(
      `https://translation.googleapis.com/language/translate/v2?key=${TRANSLATE_API_KEY}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          q: cleanText,
          target: targetLanguage,
          format: 'text',
        }),
      }
    );

    if (!translateRes.ok) {
      throw new Error(`Translation API error: ${translateRes.status}`);
    }

    const data = await translateRes.json();
    const translatedText = data.data?.translations?.[0]?.translatedText;

    if (!translatedText) {
      throw new Error('Translation returned empty result.');
    }

    return res.json({ translatedText });
  } catch (error) {
    console.error('[/api/translate] Error:', error.message);
    // Graceful degradation: return original text so UI doesn't break
    return res.json({
      translatedText: req.body.text || '',
      notice: 'Translation temporarily unavailable.',
    });
  }
});

/**
 * GET /api/quiz
 * Returns a set of election knowledge quiz questions with answers and explanations.
 */
app.get('/api/quiz', (req, res) => {
  const questions = [
    {
      id: 1,
      question: 'What is the minimum voting age in U.S. federal elections?',
      options: ['16 years old', '17 years old', '18 years old', '21 years old'],
      correct: 2,
      explanation:
        'The 26th Amendment (ratified 1971) lowered the voting age to 18 for all federal, state, and local elections.',
    },
    {
      id: 2,
      question: 'How many electoral votes does a candidate need to win the U.S. presidency?',
      options: ['200', '270', '300', '538'],
      correct: 1,
      explanation:
        'A candidate needs 270 of 538 total electoral votes. The 538 equals 435 House members + 100 Senators + 3 for Washington D.C.',
    },
    {
      id: 3,
      question: "Which type of election determines each party's candidate for the general election?",
      options: ['General Election', 'Special Election', 'Primary Election', 'Runoff Election'],
      correct: 2,
      explanation:
        'Primary elections are held within political parties to nominate the candidates who will compete in the general election.',
    },
    {
      id: 4,
      question: 'Which constitutional amendment granted women the right to vote?',
      options: ['13th Amendment', '15th Amendment', '19th Amendment', '24th Amendment'],
      correct: 2,
      explanation:
        "The 19th Amendment, ratified August 18, 1920, guaranteed women's constitutional right to vote across all U.S. states.",
    },
    {
      id: 5,
      question: "How long is a U.S. Senator's term of office?",
      options: ['2 years', '4 years', '6 years', '8 years'],
      correct: 2,
      explanation:
        'Senators serve 6-year terms. About one-third of Senate seats are up for election every two years to maintain continuity.',
    },
    {
      id: 6,
      question: "What does 'absentee voting' allow voters to do?",
      options: [
        'Vote on behalf of someone else',
        'Skip an election without penalty',
        'Cast a ballot by mail or early when unable to vote in-person on Election Day',
        'Vote from another country without registration',
      ],
      correct: 2,
      explanation:
        'Absentee or mail-in voting allows eligible voters to cast ballots by mail or in-person early if they cannot visit their assigned polling place on Election Day.',
    },
    {
      id: 7,
      question: 'Which amendment abolished poll taxes in federal elections?',
      options: ['15th Amendment', '19th Amendment', '24th Amendment', '26th Amendment'],
      correct: 2,
      explanation:
        'The 24th Amendment (1964) banned poll taxes in federal elections. Poll taxes had been used to disenfranchise Black voters and low-income citizens.',
    },
    {
      id: 8,
      question: "What is a 'runoff election'?",
      options: [
        'An emergency election during a natural disaster',
        'A second election held when no candidate achieves the required vote threshold',
        'The process of removing a candidate from the ballot',
        'A fast-track election for vacant seats',
      ],
      correct: 1,
      explanation:
        'A runoff election is held when no candidate receives the required majority (or threshold) in the initial election. The top candidates compete again.',
    },
  ];

  return res.json({ questions });
});

/**
 * GET /api/topics
 * Returns quick-access topic suggestions for the chat interface.
 */
app.get('/api/topics', (req, res) => {
  const topics = [
    { id: 1, icon: 'how_to_vote',    label: 'How to Register',       query: 'How do I register to vote?' },
    { id: 2, icon: 'account_balance', label: 'Electoral College',     query: 'How does the Electoral College work?' },
    { id: 3, icon: 'ballot',          label: 'Types of Elections',    query: 'What are the different types of elections in the United States?' },
    { id: 4, icon: 'mail',            label: 'Mail-In Voting',        query: 'How does mail-in or absentee voting work?' },
    { id: 5, icon: 'history',         label: 'Voting Rights History', query: 'What is the history of voting rights in America?' },
    { id: 6, icon: 'security',        label: 'Election Security',     query: 'How are elections secured and protected from fraud?' },
    { id: 7, icon: 'people',          label: 'Poll Workers',          query: 'What do poll workers do on Election Day?' },
    { id: 8, icon: 'attach_money',    label: 'Campaign Finance',      query: 'How does campaign finance work and what are the rules?' },
  ];

  return res.json({ topics });
});

/**
 * GET /health
 * Health check endpoint for Cloud Run.
 */
app.get('/health', (req, res) => {
  return res.json({
    status: 'healthy',
    service: 'VoteWise',
    timestamp: new Date().toISOString(),
  });
});

// ─── ERROR HANDLERS ──────────────────────────────────────────────────────────
app.use((req, res) => {
  res.status(404).json({ error: 'Endpoint not found.' });
});

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Request too large.' });
  }
  console.error('[Unhandled error]', err);
  res.status(500).json({ error: 'An unexpected error occurred.' });
});

// ─── START SERVER ─────────────────────────────────────────────────────────────
const PORT = parseInt(process.env.PORT || '8080', 10);

if (require.main === module) {
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[VoteWise] Server running on port ${PORT}`);
    console.log(`[VoteWise] Environment: ${process.env.NODE_ENV || 'production'}`);
    console.log(`[VoteWise] Gemini API: ${GEMINI_API_KEY ? 'Configured' : 'NOT SET'}`);
  });
}

module.exports = app; // export for testing
