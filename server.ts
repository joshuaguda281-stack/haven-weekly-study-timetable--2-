import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_FILE = path.join(__dirname, 'data_app_state.json');

const app = express();
app.use(express.json());

// Resolve the API key from any of the common env var spellings.
function resolveApiKey(): string | undefined {
  return (
    process.env.FREE_AI_API_KEY ||
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_API_KEY ||
    undefined
  );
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

// AI Study Coach Endpoint
app.post('/api/ai/coach', async (req, res) => {
  try {
    const { courseName, topic, promptType } = req.body || {};
    const apiKey = resolveApiKey();
    if (!apiKey) {
      return res.status(400).json({ error: 'FREE_AI_API_KEY is not configured.' });
    }

    let prompt = '';
    if (promptType === 'quiz') {
      prompt = `Generate 3 challenging active recall practice questions with detailed answers for the course "${courseName}" focusing on "${topic || 'general core concepts'}". Format clearly with Question, Options/Prompt, and Answer/Explanation.`;
    } else if (promptType === 'summary') {
      prompt = `Provide a concise, high-yield study summary and mnemonic key points for mastering "${courseName}" (${topic || 'core modules'}).`;
    } else {
      prompt = `Act as an expert academic tutor in "${courseName}". Explain the key principles of "${topic || 'current chapter'}" using spaced repetition and interleaved problem-solving strategies.`;
    }

    const response = await getAi().models.generateContent({
      model: 'gemini-2.5-flash',
      contents: prompt,
      config: {
        systemInstruction:
          'You are an expert university professor and learning scientist specializing in spaced repetition and active recall.',
      },
    });

    res.json({ result: response.text || 'No response generated.' });
  } catch (err: any) {
    console.error('AI API Error:', err);
    res.status(500).json({ error: err?.message || 'Failed to generate AI study insights.' });
  }
});

// AI Flashcards Endpoint
app.post('/api/ai/flashcards', async (req, res) => {
  try {
    const { courseName, topic } = req.body || {};
    const apiKey = resolveApiKey();
    if (!apiKey) {
      return res.status(400).json({ error: 'FREE_AI_API_KEY is not configured.' });
    }

    const prompt = `Generate 5 active recall study flashcards for the course "${courseName}" focusing on "${topic || 'core concepts'}". Return ONLY a JSON array. Each element must be an object with exactly these string fields: "question" (the flashcard question), "answer" (the detailed answer or explanation), and "hint" (a helpful mnemonic or hint).`;

    const response = await getAi().models.generateContent({
      model: 'gemini-2.5-flash',
      contents: prompt,
      config: {
        systemInstruction: 'You are an expert tutor creating high-yield active recall flashcards.',
        responseMimeType: 'application/json',
      },
    });

    let flashcards: unknown[] = [];
    const jsonStr = (response.text || '').trim();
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
    res.status(500).json({ error: err?.message || 'Failed to generate AI flashcards.' });
  }
});

// AI Code Sandbox Grader Endpoint
app.post('/api/ai/code-grade', async (req, res) => {
  try {
    const { language, code, taskDescription } = req.body || {};
    const apiKey = resolveApiKey();
    if (!apiKey) {
      return res.status(400).json({ error: 'FREE_AI_API_KEY is not configured.' });
    }

    const prompt = `Review and grade the following ${language} code for the task/lab "${taskDescription || 'Python or Ethical Hacking Lab'}":\n\n\`\`\`${language}\n${code}\n\`\`\`\n\nProvide constructive feedback, identify any bugs or security vulnerabilities, estimate a grade (0-100), and give a corrected snippet if necessary.`;

    const response = await getAi().models.generateContent({
      model: 'gemini-2.5-flash',
      contents: prompt,
      config: {
        systemInstruction:
          'You are an expert code reviewer, Python programming instructor, and senior penetration testing cybersecurity mentor.',
      },
    });

    res.json({ feedback: response.text || 'No feedback generated.' });
  } catch (err: any) {
    console.error('Code Grader API Error:', err);
    res.status(500).json({ error: err?.message || 'Failed to grade code snippet.' });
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
