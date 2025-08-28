import dotenv from 'dotenv';
dotenv.config();

// Placeholder Gemini client. Replace with official client when available in this env.
async function callGemini({ systemPrompt, userPrompt, context }) {
	// In production, integrate Google Generative AI SDK or REST.
	// Here we simulate a response shaping: either ask or produce.
	const needsMore = /\b(more info|need|clarify|missing)\b/i.test(userPrompt) ? false : (userPrompt.length < 20);
	if (needsMore) {
		return { type: 'ask', question: 'Please provide more details about the trigger, nodes, and credentials needed.' };
	}
	// Produce a simple n8n-like workflow skeleton as JSON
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