import express from 'express';
import cors from 'cors';
import path from 'path';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { loadWorkflows, buildIndex } from './indexer.js';
import { aiStep } from './ai.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(cors());
app.use(express.json({ limit: '2mb' }));
app.use(express.static(path.resolve(__dirname, '../public')));

// Build index at startup
const workflows = loadWorkflows();
const index = buildIndex(workflows);

app.get('/api/health', (req, res) => {
	res.json({ ok: true, workflows: workflows.length });
});

app.get('/api/search', (req, res) => {
	const q = String(req.query.q || '');
	const hits = index.search(q).slice(0, 20);
	res.json({ hits });
});

app.post('/api/ai/step', async (req, res) => {
	try {
		const { prompt, answers } = req.body || {};
		const hits = index.search(prompt).slice(0, 5);
		const result = await aiStep({ prompt, answers, indexHits: hits });
		res.json(result);
	} catch (err) {
		console.error(err);
		res.status(500).json({ error: 'AI step failed' });
	}
});

const port = process.env.PORT || 3000;
app.listen(port, () => {
	console.log(`Server listening on http://localhost:${port}`);
});