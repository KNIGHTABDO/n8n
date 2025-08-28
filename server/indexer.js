import fs from 'fs';
import path from 'path';

const WORKFLOWS_DIR = path.resolve(process.cwd(), 'workflows');

export function loadWorkflows() {
	if (!fs.existsSync(WORKFLOWS_DIR)) {
		return [];
	}
	const files = fs.readdirSync(WORKFLOWS_DIR).filter(f => f.endsWith('.json'));
	const workflows = [];
	for (const fileName of files) {
		try {
			const fullPath = path.join(WORKFLOWS_DIR, fileName);
			const raw = fs.readFileSync(fullPath, 'utf-8');
			const json = JSON.parse(raw);
			workflows.push({ fileName, path: fullPath, json });
		} catch (err) {
			console.error('Failed to parse workflow', fileName, err);
		}
	}
	return workflows;
}

export function buildIndex(workflows) {
	const docs = [];
	for (const wf of workflows) {
		const name = wf?.json?.name || wf.fileName;
		const nodes = Array.isArray(wf?.json?.nodes) ? wf.json.nodes : [];
		const connections = wf?.json?.connections || {};
		const text = JSON.stringify({ name, nodes, connections });
		docs.push({ id: name, fileName: wf.fileName, text, meta: { path: wf.path } });
	}
	return {
		all: docs,
		search: (query) => {
			if (!query) return docs;
			const q = query.toLowerCase();
			return docs.filter(d => d.text.toLowerCase().includes(q));
		}
	};
}