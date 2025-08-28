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
}

async function startFlow() {
	answers = [];
	lastQuestion = null;
	qaList.innerHTML = '';
	outputEl.textContent = '';
	await step();
}

async function step() {
	const body = { prompt: promptEl.value.trim(), answers };
	const res = await api('/api/ai/step', { method: 'POST', body: JSON.stringify(body) });
	if (res.type === 'ask') {
		lastQuestion = res.question;
		appendQA('AI', res.question);
		qaPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });
	} else if (res.type === 'final') {
		appendQA('AI', res.rationale || 'Generated workflow.');
		outputEl.textContent = JSON.stringify(res.workflow, null, 2);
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