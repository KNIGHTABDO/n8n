const promptEl = document.getElementById('prompt');
const startBtn = document.getElementById('startBtn');
const qaPanel = document.getElementById('qaPanel');
const qaList = document.getElementById('qaList');
const answerInput = document.getElementById('answerInput');
const sendAnswerBtn = document.getElementById('sendAnswerBtn');
const resultsEl = document.getElementById('results');
const searchEl = document.getElementById('search');
const outputEl = document.getElementById('output');
const copyBtn = document.getElementById('copyBtn');
const saveSessionBtn = document.getElementById('saveSessionBtn');
const sessionsList = document.getElementById('sessionsList');
const exportZipBtn = document.getElementById('exportZipBtn');
const importN8nBtn = document.getElementById('importN8nBtn');

let answers = [];
let lastQuestion = null;
let latestWorkflow = null;
let lastRationale = '';
let currentSessionId = null;

async function api(path, opts) {
	const res = await fetch(path, { headers: { 'Content-Type': 'application/json' }, ...opts });
	if (!res.ok) throw new Error('API error');
	const ct = res.headers.get('content-type') || '';
	if (ct.includes('application/json')) return res.json();
	return res.text();
}

function appendQA(role, text) {
	const div = document.createElement('div');
	div.className = 'qa-item';
	div.innerHTML = `<strong>${role}:</strong> ${text}`;
	qaList.appendChild(div);
	qaList.scrollTop = qaList.scrollHeight;
	return div;
}

function setTyping(on) {
	let el = document.getElementById('typing');
	if (on) {
		if (!el) {
			el = document.createElement('div');
			el.id = 'typing';
			el.className = 'qa-item';
			el.textContent = 'AI is thinking…';
			qaList.appendChild(el);
		}
	} else if (el) {
		el.remove();
	}
}

async function startFlow() {
	answers = [];
	lastQuestion = null;
	latestWorkflow = null;
	lastRationale = '';
	currentSessionId = null;
	qaList.innerHTML = '';
	outputEl.textContent = '';
	await step();
}

async function step() {
	try {
		await streamStep();
		return;
	} catch (e) {}
	setTyping(true);
	const body = { prompt: promptEl.value.trim(), answers };
	const res = await api('/api/ai/step', { method: 'POST', body: JSON.stringify(body) });
	setTyping(false);
	handleAiResponse(res);
}

function handleAiResponse(res) {
	if (res.type === 'ask') {
		lastQuestion = res.question;
		appendQA('AI', res.question);
		qaPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });
	} else if (res.type === 'final') {
		lastRationale = res.rationale || '';
		appendQA('AI', res.rationale || 'Generated workflow.');
		latestWorkflow = res.workflow;
		outputEl.textContent = JSON.stringify(res.workflow, null, 2);
	}
}

async function streamStep() {
	setTyping(true);
	const resp = await fetch('/api/ai/stream', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ prompt: promptEl.value.trim(), answers })
	});
	if (!resp.ok) throw new Error('stream failed');
	const reader = resp.body.getReader();
	const dec = new TextDecoder();
	let buffer = '';
	let liveDiv = appendQA('AI', '');
	function appendLive(text) {
		liveDiv.innerHTML = `<strong>AI:</strong> ${liveDiv.textContent}${text}`;
	}
	while (true) {
		const { done, value } = await reader.read();
		if (done) break;
		buffer += dec.decode(value, { stream: true });
		const parts = buffer.split('\n\n');
		buffer = parts.pop();
		for (const part of parts) {
			if (!part.startsWith('event:')) continue;
			const lines = part.split('\n');
			const dataLine = lines.find(l => l.startsWith('data: '));
			if (!dataLine) continue;
			const payload = JSON.parse(dataLine.slice(6));
			if (payload.type === 'delta' && payload.text) {
				appendLive(payload.text);
			}
			if (payload.type === 'final') {
				setTyping(false);
				const res = payload.payload;
				liveDiv.remove();
				handleAiResponse(res);
			}
			if (payload.type === 'error') {
				setTyping(false);
				appendQA('AI', payload.text || 'Stream error');
			}
		}
	}
}

sendAnswerBtn.addEventListener('click', async () => {
	const text = answerInput.value.trim();
	if (!text) return;
	appendQA('You', text);
	answers.push({ question: lastQuestion, answer: text });
	answerInput.value = '';
	await step();
});

startBtn.addEventListener('click', startFlow);

searchEl.addEventListener('input', async (e) => {
	const q = e.target.value;
	const data = await api(`/api/search?q=${encodeURIComponent(q)}`);
	resultsEl.innerHTML = '';
	for (const hit of data.hits) {
		const li = document.createElement('li');
		li.innerHTML = `<div><strong>${hit.id}</strong></div><small>${hit.fileName}</small>`;
		resultsEl.appendChild(li);
	}
});

copyBtn.addEventListener('click', (e) => {
	e.preventDefault();
	if (!outputEl.textContent) return;
	navigator.clipboard.writeText(outputEl.textContent);
	copyBtn.textContent = 'Copied!';
	setTimeout(() => (copyBtn.textContent = 'Copy JSON'), 1200);
});

// Download button
(function addDownload() {
	const actions = copyBtn.parentElement;
	const a = document.createElement('a');
	a.href = '#';
	a.textContent = 'Download JSON';
	a.className = 'button';
	a.addEventListener('click', (e) => {
		e.preventDefault();
		if (!latestWorkflow) return;
		const blob = new Blob([JSON.stringify(latestWorkflow, null, 2)], { type: 'application/json' });
		const url = URL.createObjectURL(blob);
		const tmp = document.createElement('a');
		tmp.href = url;
		tmp.download = `${latestWorkflow.name || 'workflow'}.json`;
		document.body.appendChild(tmp);
		tmp.click();
		setTimeout(() => { URL.revokeObjectURL(url); tmp.remove(); }, 0);
	});
	a.style.marginLeft = '8px';
	const sessionsPanelActions = document.querySelector('section.panel:last-of-type .actions');
	if (sessionsPanelActions) sessionsPanelActions.appendChild(a);
})();

saveSessionBtn.addEventListener('click', async () => {
	const result = latestWorkflow ? { workflow: latestWorkflow, rationale: lastRationale } : null;
	const s = await api('/api/sessions', { method: 'POST', body: JSON.stringify({ prompt: promptEl.value.trim(), answers, result }) });
	currentSessionId = s.id;
	await refreshSessions();
});

exportZipBtn.addEventListener('click', async (e) => {
	e.preventDefault();
	if (!currentSessionId) return;
	window.location.href = `/api/sessions/${currentSessionId}/export.zip`;
});

importN8nBtn.addEventListener('click', async () => {
	if (!currentSessionId) return;
	const res = await api(`/api/sessions/${currentSessionId}/import-n8n`, { method: 'POST' });
	appendQA('System', res.ok ? 'Imported to n8n successfully.' : 'Import failed');
});

async function refreshSessions() {
	const data = await api('/api/sessions');
	sessionsList.innerHTML = '';
	for (const s of data.sessions) {
		const li = document.createElement('li');
		li.innerHTML = `<div><strong>${s.id}</strong> <small>${s.updatedAt}</small></div>`;
		li.style.cursor = 'pointer';
		li.addEventListener('click', async () => {
			const full = await api(`/api/sessions/${s.id}`);
			currentSessionId = s.id;
			promptEl.value = full.prompt || '';
			answers = full.answers || [];
			qaList.innerHTML = '';
			for (const a of answers) {
				appendQA('AI', a.question || '');
				appendQA('You', a.answer || '');
			}
			if (full.result?.workflow) {
				latestWorkflow = full.result.workflow;
				lastRationale = full.result.rationale || '';
				outputEl.textContent = JSON.stringify(latestWorkflow, null, 2);
			}
		});
		sessionsList.appendChild(li);
	}
}

// Initial boot
(async () => {
	await refreshSessions();
	const data = await api('/api/search?q=');
	resultsEl.innerHTML = '';
	for (const hit of data.hits) {
		const li = document.createElement('li');
		li.innerHTML = `<div><strong>${hit.id}</strong></div><small>${hit.fileName}</small>`;
		resultsEl.appendChild(li);
	}
})();