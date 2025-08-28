import dotenv from 'dotenv';
dotenv.config();

let useReal = false;
let genAI = null;
let client = null;

try {
	if (process.env.GEMINI_API_KEY) {
		const { GoogleGenAI } = await import('@google/genai');
		client = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
		useReal = true;
	}
} catch (e) {
	useReal = false;
}

async function callGemini({ systemPrompt, userPrompt, context }) {
	if (useReal && client) {
		const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
		const tools = [];
		const config = {
			thinkingConfig: { thinkingBudget: -1 },
			tools,
		};
		const contents = [
			{ role: 'user', parts: [ { text: `${systemPrompt}\n\n${userPrompt}\n\nContext: ${JSON.stringify(context || {})}` } ] }
		];
		const resp = await client.models.generateContent({ model, config, contents });
		const text = resp?.response?.text || resp?.text || '';
		const outputText = typeof text === 'function' ? text() : String(text || '');
		const jsonMatch = outputText.match(/\{[\s\S]*\}$/m);
		if (jsonMatch) {
			try {
				const workflow = JSON.parse(jsonMatch[0]);
				return { type: 'final', workflow, rationale: outputText.substring(0, 400) };
			} catch {}
		}
		return { type: 'ask', question: outputText || 'Please provide more details about triggers, nodes, credentials.' };
	}
	// Fallback stub
	const needsMore = /\b(more info|need|clarify|missing)\b/i.test(userPrompt) ? false : (userPrompt.length < 20);
	if (needsMore) {
		return { type: 'ask', question: 'Please provide more details about the trigger, nodes, and credentials needed.' };
	}
	const workflow = {
		name: `Generated Workflow - ${new Date().toISOString()}`,
		nodes: [
			{ id: '1', name: 'Start', type: 'n8n-nodes-base.start', parameters: {} },
			{ id: '2', name: 'Function', type: 'n8n-nodes-base.function', parameters: { functionCode: 'return items;' } }
		],
		connections: { 'Start': { main: [[{ node: 'Function', type: 'main', index: 0 }]] } }
	};
	return { type: 'final', workflow, rationale: 'Based on your prompt and similar workflows, a basic skeleton was generated.' };
}

export async function aiStep({ prompt, answers, indexHits }) {
	const systemPrompt = [
		"You are an expert n8n workflow architect.",
		"Use provided workflow examples as inspiration only.",
		"When missing critical details, ask a single, specific question.",
		"When enough info is gathered, produce a valid n8n workflow JSON in full."
	].join(' ');

	const context = {
		examples: indexHits?.slice(0, 5)?.map(d => ({ id: d.id, snippet: d.text.substring(0, 800) })) || []
	};

	const userPrompt = `${prompt}\n\nAnswers so far: ${JSON.stringify(answers || [])}`;
	const result = await callGemini({ systemPrompt, userPrompt, context });
	return result;
}