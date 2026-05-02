# 🗳️ VoteWise — Election Process Education Assistant

> 🌐 **Live Demo:** https://vote-wise-production.up.railway.app

> A smart, nonpartisan AI assistant that makes election education accessible to everyone.

![VoteWise Screenshot](screenshots/screenshot.png)

[![Node.js](https://img.shields.io/badge/Node.js-20-green)](https://nodejs.org)
[![Google Gemini](https://img.shields.io/badge/Powered%20by-Google%20Gemini-blue)](https://ai.google.dev)
[![Cloud Run](https://img.shields.io/badge/Deploy-Cloud%20Run-orange)](https://cloud.google.com/run)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow)](LICENSE)

---

## 🎯 Chosen Vertical

**Election Process Education**

VoteWise educates citizens — regardless of political affiliation — on how democratic elections work, from voter registration to inauguration.

---

## 🌟 Features

| Feature | Description |
|---|---|
| 💬 **AI Chat** | Ask any election question, answered by Google Gemini AI |
| 🌐 **Multilingual** | Translate responses via Google Cloud Translation API (8 languages) |
| 📊 **Quiz** | 8-question interactive quiz with Google Charts results visualization |
| 🗓️ **Election Timeline** | Visual Google Charts Timeline of the full election lifecycle |
| 📚 **Election Guide** | Six topic cards covering key civic concepts |
| ♿ **Accessible** | WCAG 2.1 AA — skip links, ARIA, keyboard navigation, high-contrast |
| 📱 **Responsive** | Works on desktop, tablet, and mobile |

---

## 🏗️ Architecture

```
┌─────────────────────────────────────────────┐
│                  Browser                    │
│  index.html + style.css + app.js            │
│  ┌──────────┐ ┌─────────┐ ┌─────────────┐  │
│  │ Chat Tab │ │Quiz Tab │ │ Learn Tab   │  │
│  │ (Gemini) │ │(Charts) │ │ (Timeline)  │  │
│  └────┬─────┘ └─────────┘ └─────────────┘  │
└───────┼─────────────────────────────────────┘
        │ HTTP (fetch)
┌───────▼──────────────────────────────────────┐
│          Express.js Server (Cloud Run)        │
│  POST /api/chat      → Google Gemini 1.5 Flash│
│  POST /api/translate → Google Translate API   │
│  GET  /api/quiz      → Static question bank   │
│  GET  /api/topics    → Quick-access prompts   │
│  GET  /health        → Cloud Run health check │
└──────────────────────────────────────────────┘
```

---

## 🔧 Google Services Used

| Service | How It's Used |
|---|---|
| **Google Gemini 1.5 Flash** | Powers the AI chat assistant with election-specific system prompt |
| **Google Cloud Translation API** | Translates AI responses into 8 languages for accessibility |
| **Google Charts (Timeline)** | Visualizes the full U.S. election year timeline |
| **Google Charts (Donut)** | Displays quiz score breakdown |
| **Google Cloud Run** | Hosts the containerised Node.js application |
| **Google Fonts** | Inter typeface + Material Icons for the UI |

---

## 🚀 Local Development

### Prerequisites
- Node.js 20+
- A Google Gemini API key ([get one free](https://aistudio.google.com/app/apikey))

### Setup

```bash
# 1. Clone the repository
git clone https://github.com/YOUR_USERNAME/vote-wise.git
cd vote-wise

# 2. Install dependencies
npm install

# 3. Configure environment
cp .env.example .env
# Edit .env — add your GEMINI_API_KEY

# 4. Start the server
npm start
# → http://localhost:8080
```

### Run Tests

```bash
npm test
```

Tests cover:
- Health check endpoint
- Quiz question structure validation
- Topics endpoint schema
- Chat input validation (empty message, missing key, oversized payload)
- Translation graceful fallback
- Unknown route 404 handling

---

## ☁️ Deploy to Google Cloud Run

```bash
# Authenticate
gcloud auth login
gcloud config set project YOUR_PROJECT_ID

# Build and deploy in one command
gcloud run deploy vote-wise \
  --source . \
  --platform managed \
  --region us-central1 \
  --allow-unauthenticated \
  --set-env-vars GEMINI_API_KEY=your_key_here,NODE_ENV=production
```

The deploy command uses Cloud Build to build the Docker image and push it to Cloud Run automatically.

---

## 🔒 Security

- **Helmet.js** — sets secure HTTP headers (CSP, HSTS, etc.)
- **Rate limiting** — 20 chat requests/min per IP via `express-rate-limit`
- **Input sanitisation** — all user input is trimmed and capped at 2,000 characters
- **HTML escaping** — XSS prevention in all dynamically rendered content
- **API keys server-side** — never exposed to the browser
- **Non-root Docker user** — container runs as an unprivileged `appuser`
- **Language code validation** — only BCP-47 codes accepted for translation

---

## 🧠 Approach & Logic

### System Prompt Design
The Gemini system prompt is carefully crafted to:
1. Enforce nonpartisanship — no partisan advocacy ever
2. Define a clear knowledge domain (elections, voting rights, civic processes)
3. Encourage civic participation across all political affiliations
4. Direct users to official sources (vote.gov, usa.gov)

### Conversation Context
Chat history is maintained client-side and sent with each request (up to last 10 turns). This allows contextual follow-up questions while keeping token usage efficient.

### Graceful Degradation
If the Translation API is unavailable (e.g., key not configured), the server returns the original English text with a notice rather than breaking the UI.

---

## 📐 Assumptions

1. Target audience is U.S. voters, though the assistant can discuss international electoral systems at a general level.
2. The Google Gemini API key must have access to `gemini-1.5-flash`.
3. The Google Translation API key must have the Cloud Translation API enabled in your GCP project.
4. A single-branch repository (`main`) as required by the challenge rules.

---

## 📁 Project Structure

```
vote-wise/
├── server.js           # Express server — all API routes
├── public/
│   ├── index.html      # Accessible single-page UI
│   ├── style.css       # Responsive, WCAG 2.1 AA styles
│   └── app.js          # Frontend logic (chat, quiz, charts)
├── tests/
│   └── server.test.js  # Jest + Supertest integration tests
├── Dockerfile          # Multi-stage Docker build for Cloud Run
├── .dockerignore
├── .gitignore
├── .env.example        # Environment variable template
└── package.json
```

---

## 📄 License

MIT © 2025 VoteWise
