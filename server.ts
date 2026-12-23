import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

// Load .env.local first (documented location), then plain .env as fallback.
dotenv.config({ path: ['.env.local', '.env'], quiet: true });

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_FILE = path.join(__dirname, 'data_app_state.json');

const app = express();
app.use(express.json());

const AI_MODEL = 'gemini-3.5-flash-lite';

// Resolve the API key from any of the common env var spellings.
function resolveApiKey(): string | undefined {
  return (
    process.env.FREE_AI_API_KEY ||
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_API_KEY ||
    undefined
  );
}

const KEY_MISSING_MESSAGE =
  'AI is not configured. Set FREE_AI_API_KEY in .env.local (get a key at https://aistudio.google.com/apikey), then restart the server or rebuild the Docker container with the variable passed through.';

// Shared text generation with friendly, actionable error mapping.
async function generateText(prompt: string, systemInstruction: string, jsonMode = false): Promise<string> {
  const apiKey = resolveApiKey();
  if (!apiKey) {
    const err: any = new Error(KEY_MISSING_MESSAGE);
    err.status = 400;
    throw err;
  }

  try {
    const response = await getAi().models.generateContent({
      model: AI_MODEL,
      contents: prompt,
      config: {
        systemInstruction,
        ...(jsonMode ? { responseMimeType: 'application/json' } : {}),
      },
    });
    return (response.text || '').trim();
  } catch (err: any) {
    // The SDK surfaces Google API errors as a payload on err.cause.code or err.error.
    const g = err?.cause?.code?.error || err?.error?.error || err?.error || null;
    const gMessage = String(g?.message || '');
    const gReason = String(g?.details?.[0]?.reason || g?.status || '');
    const status = err?.status ?? err?.code ?? g?.code;
    let message = gMessage || err?.message || 'The AI request failed.';
    const detail = gMessage + ' ' + gReason + ' ' + message;
    if (err instanceof TypeError || /fetch failed|ENOTFOUND|ECONNREFUSED|UND_ERR_CONNECT/i.test(detail)) {
      message = 'Could not reach the AI service (network or DNS failure). Check internet connectivity and any proxy/firewall rules, then retry.';
    } else if (/API key not valid|API_KEY_INVALID|API key/i.test(detail) || String(status) === '401' || String(status) === '403') {
      message = 'The AI request was rejected: the API key is missing or invalid. Check FREE_AI_API_KEY in .env.local (note: Docker env files must not wrap the value in quotes).';
    } else if (String(status) === '429' || gReason === 'RESOURCE_EXHAUSTED' || /quota|rate/i.test(detail)) {
      message = 'The AI request hit a rate limit or quota. Wait a moment and try again.';
    } else if (/no longer available|is not found|NOT_FOUND/i.test(detail)) {
      message = `The configured AI model (${AI_MODEL}) is unavailable. Update AI_MODEL in server.ts to a currently supported model.`;
    }
    const wrapped: any = new Error(message);
    wrapped.status = typeof status === 'number' && status >= 400 ? status : 502;
    throw wrapped;
  }
}

// Initialize the Gemini client server-side (lazy so the app still boots
// and serves the timetable when no key is configured).
let ai: GoogleGenAI | null = null;
const getAi = (): GoogleGenAI => {
  if (!ai) {
    ai = new GoogleGenAI({ apiKey: resolveApiKey() || '' });
  }
  return ai;
};

// API Routes
app.get('/api/app-state', (req, res) => {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const content = fs.readFileSync(DATA_FILE, 'utf8');
      res.json(JSON.parse(content));
    } else {
      res.json(null);
    }
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/app-state', (req, res) => {
  try {
    const data = req.body;
    const dir = path.dirname(DATA_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), 'utf8');
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// AI availability check for the client UI.
app.get('/api/ai/status', (req, res) => {
  res.json({ configured: Boolean(resolveApiKey()), model: AI_MODEL });
});

// AI Study Coach Endpoint
app.post('/api/ai/coach', async (req, res) => {
  try {
    const { courseName, topic, promptType } = req.body || {};

    let prompt = '';
    if (promptType === 'quiz') {
      prompt = `Generate 3 challenging active recall practice questions with detailed answers for the course "${courseName}" focusing on "${topic || 'general core concepts'}". Format clearly with Question, Options/Prompt, and Answer/Explanation.`;
    } else if (promptType === 'summary') {
      prompt = `Provide a concise, high-yield study summary and mnemonic key points for mastering "${courseName}" (${topic || 'core modules'}).`;
    } else {
      prompt = `Act as an expert academic tutor in "${courseName}". Explain the key principles of "${topic || 'current chapter'}" using spaced repetition and interleaved problem-solving strategies.`;
    }

    const result = await generateText(
      prompt,
      'You are an expert university professor and learning scientist specializing in spaced repetition and active recall.'
    );
    res.json({ result: result || 'No response generated.' });
  } catch (err: any) {
    console.error('AI API Error:', err);
    res.status(err?.status || 500).json({ error: err?.message || 'Failed to generate AI study insights.' });
  }
});

// AI Flashcards Endpoint
app.post('/api/ai/flashcards', async (req, res) => {
  try {
    const { courseName, topic } = req.body || {};

    const prompt = `Generate 5 active recall study flashcards for the course "${courseName}" focusing on "${topic || 'core concepts'}". Return ONLY a JSON array. Each element must be an object with exactly these string fields: "question" (the flashcard question), "answer" (the detailed answer or explanation), and "hint" (a helpful mnemonic or hint).`;

    const jsonStr = await generateText(
      prompt,
      'You are an expert tutor creating high-yield active recall flashcards.',
      true
    );

    let flashcards: unknown[] = [];
    try {
      flashcards = JSON.parse(jsonStr);
    } catch {
      // Tolerate models that wrap JSON in markdown fences or prose.
      const match = jsonStr.match(/\[[\s\S]*\]/);
      flashcards = match ? JSON.parse(match[0]) : [];
    }
    res.json({ flashcards });
  } catch (err: any) {
    console.error('AI Flashcards API Error:', err);
    res.status(err?.status || 500).json({ error: err?.message || 'Failed to generate AI flashcards.' });
  }
});

// AI Code Sandbox Grader Endpoint
app.post('/api/ai/code-grade', async (req, res) => {
  try {
    const { language, code, taskDescription } = req.body || {};

    const prompt = `Review and grade the following ${language} code for the task/lab "${taskDescription || 'Python or Ethical Hacking Lab'}":\n\n\`\`\`${language}\n${code}\n\`\`\`\n\nProvide constructive feedback, identify any bugs or security vulnerabilities, estimate a grade (0-100), and give a corrected snippet if necessary.`;

    const feedback = await generateText(
      prompt,
      'You are an expert code reviewer, Python programming instructor, and senior penetration testing cybersecurity mentor.'
    );
    res.json({ feedback: feedback || 'No feedback generated.' });
  } catch (err: any) {
    console.error('Code Grader API Error:', err);
    res.status(err?.status || 500).json({ error: err?.message || 'Failed to grade code snippet.' });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  const port = Number(process.env.PORT) || 3000;

  if (isProd) {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Server running at http://localhost:${port}`);
  });
}

startServer();
