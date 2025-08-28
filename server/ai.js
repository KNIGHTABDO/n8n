import dotenv from 'dotenv';
dotenv.config();

import { validateWorkflowJson } from './validator.js';

let useReal = false;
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

const envelopeInstructions = `Always respond in strict JSON with one of two envelopes:\n\n{"type":"ask","question":"<one specific missing detail>"}\n\nOR\n\n{"type":"final","workflow":{...full n8n workflow JSON...},"rationale":"<brief why>"}\n\nDo not include markdown fences or extra text.`;

async function callGemini({ systemPrompt, userPrompt, context }) {
	if (useReal && client) {
		const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
		const config = { thinkingConfig: { thinkingBudget: -1 }, tools: [] };
		const contents = [
			{ role: 'user', parts: [ { text: `${systemPrompt}\n\n${envelopeInstructions}\n\n${userPrompt}\n\nContext: ${JSON.stringify(context || {})}` } ] }
		];
		const resp = await client.models.generateContent({ model, config, contents });
		const raw = resp?.response?.text || resp?.text || '';
		const text = typeof raw === 'function' ? raw() : String(raw || '');
		try {
			const parsed = JSON.parse(text);
			if (parsed?.type === 'final' && parsed?.workflow) {
				const v = validateWorkflowJson(parsed.workflow);
				if (!v.ok) {
					return { type: 'ask', question: `Please clarify details to fix validation: ${v.errors?.[0]?.message || 'invalid json'}` };
				}
				return parsed;
			}
			if (parsed?.type === 'ask' && parsed?.question) return parsed;
		} catch {}
		return { type: 'ask', question: 'Please provide more details about triggers, nodes, credentials.' };
	}
	// Fallback strict envelopes
	if (userPrompt.length < 40) {
		return { type: 'ask', question: 'What is the trigger and which services/nodes are involved?' };
	}
	const workflow = {
		name: `Generated Workflow - ${new Date().toISOString()}`,
		nodes: [
			{ id: '1', name: 'Start', type: 'n8n-nodes-base.start', parameters: {} },
			{ id: '2', name: 'Function', type: 'n8n-nodes-base.function', parameters: { functionCode: 'return items;' } }
		],
		connections: { 'Start': { main: [[{ node: 'Function', type: 'main', index: 0 }]] } }
	};
	const v = validateWorkflowJson(workflow);
	if (!v.ok) {
		return { type: 'ask', question: 'Provide minimal required details to build a valid n8n workflow.' };
	}
	return { type: 'final', workflow, rationale: 'Basic skeleton created. Provide more specifics for production.' };
}

export async function aiStep({ prompt, answers, indexHits }) {
	const systemPrompt = [
		"You are an expert n8n workflow architect.",
		"Use provided workflow examples as inspiration only.",
		"Ask one question at a time when missing details.",
		"When enough info is gathered, output a valid n8n workflow JSON in full."
	].join(' ');

	const context = {
		examples: indexHits?.slice(0, 5)?.map(d => ({ id: d.id, snippet: d.text.substring(0, 800) })) || []
	};

	const userPrompt = `${prompt}\n\nAnswers so far: ${JSON.stringify(answers || [])}`;
	return await callGemini({ systemPrompt, userPrompt, context });
}