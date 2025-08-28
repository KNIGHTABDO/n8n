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

let answers = [];
let lastQuestion = null;
let latestWorkflow = null;

async function api(path, opts) {
	const res = await fetch(path, { headers: { 'Content-Type': 'application/json' }, ...opts });
	if (!res.ok) throw new Error('API error');
	return res.json();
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
	qaList.innerHTML = '';
	outputEl.textContent = '';
	await step();
}

async function step() {
	// Prefer SSE when API key is present; fallback to normal step otherwise
	try {
		await streamStep();
		return;
	} catch (e) {
		// Fallback to non-streaming
	}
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
	actions.appendChild(a);
})();

// Initial search to show something
(async () => {
	const data = await api('/api/search?q=');
	resultsEl.innerHTML = '';
	for (const hit of data.hits) {
		const li = document.createElement('li');
		li.innerHTML = `<div><strong>${hit.id}</strong></div><small>${hit.fileName}</small>`;
		resultsEl.appendChild(li);
	}
})();