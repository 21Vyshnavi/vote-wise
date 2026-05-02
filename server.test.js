'use strict';

const request = require('supertest');
const app = require('./server');

describe('VoteWise API', () => {

  describe('GET /health', () => {
    it('returns 200 with healthy status', async () => {
      const res = await request(app).get('/health');
      expect(res.status).toBe(200);
      expect(res.body.status).toBe('healthy');
      expect(res.body.service).toBe('VoteWise');
      expect(res.body.timestamp).toBeDefined();
    });
  });

  describe('GET /api/quiz', () => {
    it('returns 200 with an array of questions', async () => {
      const res = await request(app).get('/api/quiz');
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.questions)).toBe(true);
    });
    it('returns 8 questions', async () => {
      const res = await request(app).get('/api/quiz');
      expect(res.body.questions).toHaveLength(8);
    });
    it('each question has required fields', async () => {
      const res = await request(app).get('/api/quiz');
      res.body.questions.forEach((q) => {
        expect(q).toHaveProperty('id');
        expect(q).toHaveProperty('question');
        expect(Array.isArray(q.options)).toBe(true);
        expect(typeof q.correct).toBe('number');
        expect(q).toHaveProperty('explanation');
        expect(q.correct).toBeGreaterThanOrEqual(0);
        expect(q.correct).toBeLessThan(q.options.length);
      });
    });
  });

  describe('GET /api/topics', () => {
    it('returns 200 with an array of topics', async () => {
      const res = await request(app).get('/api/topics');
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.topics)).toBe(true);
    });
    it('returns 8 topics', async () => {
      const res = await request(app).get('/api/topics');
      expect(res.body.topics).toHaveLength(8);
    });
    it('each topic has id, icon, label, and query', async () => {
      const res = await request(app).get('/api/topics');
      res.body.topics.forEach((t) => {
        expect(t).toHaveProperty('id');
        expect(typeof t.icon).toBe('string');
        expect(typeof t.label).toBe('string');
        expect(typeof t.query).toBe('string');
      });
    });
  });

  describe('POST /api/chat — input validation', () => {
    it('returns 400 when message is missing', async () => {
      const res = await request(app).post('/api/chat').send({}).set('Content-Type', 'application/json');
      expect(res.status).toBe(400);
      expect(res.body.error).toBeDefined();
    });
    it('returns 400 when message is empty string', async () => {
      const res = await request(app).post('/api/chat').send({ message: '   ' }).set('Content-Type', 'application/json');
      expect(res.status).toBe(400);
      expect(res.body.error).toBeDefined();
    });
    it('returns error when GEMINI_API_KEY is not set', async () => {
      const original = process.env.GEMINI_API_KEY;
      delete process.env.GEMINI_API_KEY;
      const res = await request(app).post('/api/chat').send({ message: 'How do I register to vote?' }).set('Content-Type', 'application/json');
      expect([400, 500, 503]).toContain(res.status);
      process.env.GEMINI_API_KEY = original;
    });
    it('rejects oversized payloads', async () => {
      const bigMsg = 'a'.repeat(11 * 1024);
      const res = await request(app).post('/api/chat').send({ message: bigMsg }).set('Content-Type', 'application/json');
      expect([413, 500]).toContain(res.status);
    });
  });

  describe('POST /api/translate — input validation', () => {
    it('returns 400 when text is missing', async () => {
      const res = await request(app).post('/api/translate').send({ targetLanguage: 'es' }).set('Content-Type', 'application/json');
      expect(res.status).toBe(400);
    });
    it('returns 400 when targetLanguage is invalid', async () => {
      const res = await request(app).post('/api/translate').send({ text: 'Hello', targetLanguage: '../../etc/passwd' }).set('Content-Type', 'application/json');
      expect(res.status).toBe(400);
    });
    it('returns 200 with graceful fallback when API key is absent', async () => {
      const orig1 = process.env.TRANSLATE_API_KEY;
      const orig2 = process.env.GEMINI_API_KEY;
      delete process.env.TRANSLATE_API_KEY;
      delete process.env.GEMINI_API_KEY;
      const res = await request(app).post('/api/translate').send({ text: 'Hello', targetLanguage: 'es' }).set('Content-Type', 'application/json');
      expect(res.status).toBe(200);
      expect(res.body.translatedText).toBeDefined();
      process.env.TRANSLATE_API_KEY = orig1;
      process.env.GEMINI_API_KEY    = orig2;
    });
  });

  describe('Unknown routes', () => {
    it('returns 4xx for unknown endpoints', async () => {
      const res = await request(app).get('/api/nonexistent');
      expect(res.status).toBeGreaterThanOrEqual(400);
      expect(res.status).toBeLessThan(500);
    });
  });

});
