import fetch from 'node-fetch';

export async function importToN8n({ baseUrl, apiKey, workflow }) {
	if (!baseUrl || !apiKey) throw new Error('Missing n8n baseUrl or apiKey');
	const url = `${baseUrl.replace(/\/$/, '')}/rest/workflows`; // n8n v1+ endpoint
	const res = await fetch(url, {
		method: 'POST',
		headers: {
			'Content-Type': 'application/json',
			'X-N8N-API-KEY': apiKey
		},
		body: JSON.stringify({ name: workflow.name || 'Imported Workflow', nodes: workflow.nodes || [], connections: workflow.connections || {} })
	});
	if (!res.ok) {
		const text = await res.text();
		throw new Error(`n8n import failed: ${res.status} ${text}`);
	}
	return res.json();
}