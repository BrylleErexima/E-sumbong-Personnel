import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import worker from './dist/server/index.js';

const project = process.env.FIRESTORE_PROJECT || 'baryolink-9d2ed';
const integrationEmail = 'esumbong-firestore@personnel.e-sumbong.invalid';
const integrationPassword = process.env.FIRESTORE_INTEGRATION_PASSWORD;
const firebaseConfig = readFirebaseConfig();
const firebaseApiKey = process.env.FIREBASE_API_KEY || firebaseConfig?.apiKey;
const firebaseStorageBucket = process.env.FIREBASE_STORAGE_BUCKET || firebaseConfig?.storageBucket;

function readFirebaseConfig() {
  const configPaths = [
    process.env.MOBILE_REPOSITORY_PATH && resolve(process.env.MOBILE_REPOSITORY_PATH, 'android', 'app', 'google-services.json'),
    resolve(new URL('../android/app/google-services.json', import.meta.url).pathname),
  ].filter(Boolean);
  for (const configPath of configPaths) {
    if (!existsSync(configPath)) continue;
    try {
      const config = JSON.parse(readFileSync(configPath, 'utf8'));
      const apiKey = config.client?.[0]?.api_key?.[0]?.current_key;
      const storageBucket = config.project_info?.storage_bucket;
      if (apiKey || storageBucket) return { apiKey, storageBucket };
    } catch {
      // Try the next configured mobile checkout.
    }
  }
  return undefined;
}

mkdirSync('data', { recursive: true });
const db = new DatabaseSync('data/personnel.sqlite');
db.exec('CREATE TABLE IF NOT EXISTS _migrations(name TEXT PRIMARY KEY)');
if (!db.prepare('SELECT name FROM _migrations WHERE name=?').get('initial')) {
  db.exec(readFileSync('drizzle/0000_initial.sql', 'utf8'));
  db.prepare('INSERT INTO _migrations VALUES(?)').run('initial');
}

const DB = {
  prepare(sql) {
    return {
      bind(...args) {
        return {
          async first() { return db.prepare(sql).get(...args) || null; },
          async all() { return { results: db.prepare(sql).all(...args) }; },
          async run() { return db.prepare(sql).run(...args); },
        };
      },
    };
  },
};

let firebaseSession;

async function getFirebaseAccessToken() {
  if (firebaseSession?.expiresAt > Date.now() + 60_000) return firebaseSession.idToken;

  if (firebaseSession?.refreshToken) {
    const response = await fetch(`https://securetoken.googleapis.com/v1/token?key=${encodeURIComponent(firebaseApiKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: firebaseSession.refreshToken }),
      signal: AbortSignal.timeout(15000),
    }).catch(() => null);
    const result = await response?.json().catch(() => ({}));
    if (response?.ok && result?.id_token) {
      firebaseSession = {
        idToken: result.id_token,
        refreshToken: result.refresh_token || firebaseSession.refreshToken,
        expiresAt: Date.now() + Number(result.expires_in || 3600) * 1000,
      };
      return firebaseSession.idToken;
    }
    firebaseSession = undefined;
  }

  const response = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(firebaseApiKey)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: integrationEmail, password: integrationPassword, returnSecureToken: true }),
    signal: AbortSignal.timeout(15000),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.idToken) {
    throw new Error(`Firebase integration login failed (${result.error?.message || response.status}).`);
  }

  firebaseSession = {
    idToken: result.idToken,
    refreshToken: result.refreshToken,
    expiresAt: Date.now() + Number(result.expiresIn || 3600) * 1000,
  };
  return firebaseSession.idToken;
}

const useFirebaseLogin = Boolean(firebaseApiKey && integrationPassword);
let firebaseLoginReady = false;
if (useFirebaseLogin) {
  try {
    await getFirebaseAccessToken();
    firebaseLoginReady = true;
  } catch (error) {
    console.warn(`${error.message} Firestore complaint sync is off until the integration account is configured.`);
  }
}

const port = Number(process.env.PORT || 5173);
const host = process.env.HOST || '127.0.0.1';
const firestoreEnvironment = {
  FIRESTORE_PROJECT: project,
  FIRESTORE_DATABASE: process.env.FIRESTORE_DATABASE,
  FIRESTORE_COLLECTION: process.env.FIRESTORE_COLLECTION,
  FIRESTORE_LAYOUT: process.env.FIRESTORE_LAYOUT,
  FIREBASE_STORAGE_BUCKET: firebaseStorageBucket,
  FIRESTORE_ACCESS_TOKEN_PROVIDER: firebaseLoginReady ? getFirebaseAccessToken : undefined,
  VERIFICATION_REVIEWER_IDS: process.env.VERIFICATION_REVIEWER_IDS,
};

http.createServer(async (req, res) => {
  try {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);

    const requestUrl = `http://${req.headers.host || `localhost:${port}`}${req.url}`;
    const request = new Request(requestUrl, {
      method: req.method,
      headers: req.headers,
      ...(!['GET', 'HEAD'].includes(req.method)
        ? { body: Buffer.concat(chunks) }
        : {}),
    });
    const response = await worker.fetch(request, { DB, ...firestoreEnvironment });
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  } catch (error) {
    console.error(error);
    res.writeHead(500);
    res.end('Server error');
  }
}).listen(port, host, () => {
  console.log(`Personnel app: http://localhost:${port}`);
  if (firebaseLoginReady) {
    console.log(`Firebase complaint sync is using the local integration account for ${project}.`);
  } else {
    console.warn('Firebase complaint sync is OFF. Set FIRESTORE_INTEGRATION_PASSWORD in E-sumbong-Personnel/.env; complaints use local storage only.');
  }
});
