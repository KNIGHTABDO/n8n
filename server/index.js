import express from 'express';
import cors from 'cors';
import path from 'path';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import rateLimit from 'express-rate-limit';
import { loadWorkflows, buildIndex } from './indexer.js';
import { aiStep } from './ai.js';
import { createSession, updateSession, getSession, listSessions, deleteSession } from './sessions.js';
import archiver from 'archiver';
import { importToN8n } from './n8n.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(cors());
app.use(express.json({ limit: '2mb' }));

const limiter = rateLimit({ windowMs: 60_000, max: 60 });
app.use(limiter);

app.use(express.static(path.resolve(__dirname, '../public')));

// Build index at startup
const workflows = loadWorkflows();
const index = buildIndex(workflows);

app.get('/api/health', (req, res) => {
	res.json({ ok: true, workflows: workflows.length });
});

app.get('/api/search', (req, res) => {
	const q = String(req.query.q || '').slice(0, 2000);
	const hits = index.search(q).slice(0, 20);
	res.json({ hits });
});

app.post('/api/ai/step', async (req, res) => {
	try {
		const { prompt, answers } = req.body || {};
		const safePrompt = String(prompt || '').slice(0, 6000);
		const safeAnswers = Array.isArray(answers) ? answers.slice(-10) : [];
		const hits = index.search(safePrompt).slice(0, 5);
		const result = await aiStep({ prompt: safePrompt, answers: safeAnswers, indexHits: hits });
		res.json(result);
	} catch (err) {
		console.error(err);
		res.status(500).json({ error: 'AI step failed' });
	}
});

app.post('/api/ai/stream', async (req, res) => {
	try {
		const { prompt, answers } = req.body || {};
		const safePrompt = String(prompt || '').slice(0, 6000);
		const safeAnswers = Array.isArray(answers) ? answers.slice(-10) : [];
		const hits = index.search(safePrompt).slice(0, 5);

		res.writeHead(200, {
			'Content-Type': 'text/event-stream',
			'Cache-Control': 'no-cache',
			'Connection': 'keep-alive'
		});

		const { GoogleGenAI } = await import('@google/genai');
		if (!process.env.GEMINI_API_KEY) {
			res.write(`event: message\ndata: ${JSON.stringify({ type: 'error', text: 'Missing GEMINI_API_KEY' })}\n\n`);
			return res.end();
		}
		const client = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
		const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
		const system = [
			"You are an expert n8n workflow architect.",
			"Use provided workflow examples as inspiration only.",
			"Ask one question at a time when missing details.",
			"When enough info is gathered, output a valid n8n workflow JSON in full.",
			"Respond using strict JSON envelopes as specified."
		].join(' ');
		const envelope = `Always respond in strict JSON with one of two envelopes:\n\n{"type":"ask","question":"<one specific missing detail>"}\n\nOR\n\n{"type":"final","workflow":{...full n8n workflow JSON...},"rationale":"<brief why>"}`;
		const contents = [
			{ role: 'user', parts: [ { text: `${system}\n\n${envelope}\n\n${safePrompt}\n\nAnswers so far: ${JSON.stringify(safeAnswers)}\n\nContext: ${JSON.stringify({ examples: hits.slice(0,5).map(d => ({ id: d.id, snippet: d.text.substring(0, 800) })) })}` } ] }
		];
		const stream = await client.models.generateContentStream({ model, contents, config: { thinkingConfig: { thinkingBudget: -1 }, tools: [] } });
		let fullText = '';
		for await (const chunk of stream) {
			const text = chunk?.text || '';
			if (!text) continue;
			fullText += text;
			res.write(`event: message\ndata: ${JSON.stringify({ type: 'delta', text })}\n\n`);
		}
		let payload = null;
		try { payload = JSON.parse(fullText); } catch {}
		if (payload) {
			res.write(`event: message\ndata: ${JSON.stringify({ type: 'final', payload })}\n\n`);
		}
		res.end();
	} catch (err) {
		console.error(err);
		try {
			res.write(`event: message\ndata: ${JSON.stringify({ type: 'error', text: 'stream error' })}\n\n`);
		} catch {}
		res.end();
	}
});

// Sessions API
app.post('/api/sessions', (req, res) => {
	const { prompt, answers, result } = req.body || {};
	const s = createSession({ prompt: String(prompt || '').slice(0, 6000), answers: Array.isArray(answers) ? answers : [], result: result || null });
	res.json(s);
});
app.get('/api/sessions', (req, res) => {
	res.json({ sessions: listSessions() });
});
app.get('/api/sessions/:id', (req, res) => {
	const s = getSession(req.params.id);
	if (!s) return res.status(404).json({ error: 'not found' });
	res.json(s);
});
app.patch('/api/sessions/:id', (req, res) => {
	const s = updateSession(req.params.id, req.body || {});
	if (!s) return res.status(404).json({ error: 'not found' });
	res.json(s);
});
app.delete('/api/sessions/:id', (req, res) => {
	const ok = deleteSession(req.params.id);
	res.json({ ok });
});

// Export ZIP
app.get('/api/sessions/:id/export.zip', (req, res) => {
	const s = getSession(req.params.id);
	if (!s) return res.status(404).json({ error: 'not found' });
	res.setHeader('Content-Type', 'application/zip');
	res.setHeader('Content-Disposition', `attachment; filename="project-${s.id}.zip"`);
	const archive = archiver('zip', { zlib: { level: 9 } });
	archive.on('error', (err) => { throw err; });
	archive.pipe(res);
	archive.append(JSON.stringify(s.result?.workflow || {}, null, 2), { name: 'workflow.json' });
	const readme = `Prompt:\n${s.prompt}\n\nAnswers:\n${JSON.stringify(s.answers, null, 2)}\n\nRationale:\n${s.result?.rationale || ''}`;
	archive.append(readme, { name: 'README.txt' });
	archive.finalize();
});

// Import directly to n8n
app.post('/api/sessions/:id/import-n8n', async (req, res) => {
	try {
		const s = getSession(req.params.id);
		if (!s?.result?.workflow) return res.status(400).json({ error: 'no workflow to import' });
		const baseUrl = process.env.N8N_BASE_URL;
		const apiKey = process.env.N8N_API_KEY;
		if (!baseUrl || !apiKey) return res.status(400).json({ error: 'Missing N8N_BASE_URL or N8N_API_KEY' });
		const data = await importToN8n({ baseUrl, apiKey, workflow: s.result.workflow });
		res.json({ ok: true, data });
	} catch (err) {
		console.error(err);
		res.status(500).json({ error: 'n8n import failed' });
	}
});

const port = process.env.PORT || 3000;
app.listen(port, () => {
	console.log(`Server listening on http://localhost:${port}`);
});