import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const SESSIONS_FILE = path.join(DATA_DIR, 'sessions.json');

function ensureDataDir() {
	if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
	if (!fs.existsSync(SESSIONS_FILE)) fs.writeFileSync(SESSIONS_FILE, JSON.stringify({ sessions: {} }, null, 2));
}

function loadAll() {
	ensureDataDir();
	try {
		return JSON.parse(fs.readFileSync(SESSIONS_FILE, 'utf-8'));
	} catch {
		return { sessions: {} };
	}
}

function saveAll(data) {
	ensureDataDir();
	fs.writeFileSync(SESSIONS_FILE, JSON.stringify(data, null, 2));
}

export function createSession({ prompt, answers, result }) {
	const db = loadAll();
	const id = crypto.randomUUID();
	db.sessions[id] = {
		id,
		createdAt: new Date().toISOString(),
		updatedAt: new Date().toISOString(),
		prompt: prompt || '',
		answers: answers || [],
		result: result || null
	};
	saveAll(db);
	return db.sessions[id];
}

export function updateSession(id, patch) {
	const db = loadAll();
	if (!db.sessions[id]) return null;
	db.sessions[id] = { ...db.sessions[id], ...patch, updatedAt: new Date().toISOString() };
	saveAll(db);
	return db.sessions[id];
}

export function getSession(id) {
	const db = loadAll();
	return db.sessions[id] || null;
}

export function listSessions() {
	const db = loadAll();
	return Object.values(db.sessions).sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
}

export function deleteSession(id) {
	const db = loadAll();
	if (!db.sessions[id]) return false;
	delete db.sessions[id];
	saveAll(db);
	return true;
}