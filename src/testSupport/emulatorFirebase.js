import http from 'http';
import { initializeApp, deleteApp } from 'firebase/app';
import { getFirestore, connectFirestoreEmulator, terminate } from 'firebase/firestore';
import { getDatabase, connectDatabaseEmulator, goOffline } from 'firebase/database';
import {
  getAuth,
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  signInWithCustomToken,
  signInWithEmailAndPassword,
  signOut as signOutUser
} from 'firebase/auth';
import { getFunctions, connectFunctionsEmulator } from 'firebase/functions';

export const emulatorsRunning = Boolean(
  process.env.FIRESTORE_EMULATOR_HOST &&
    process.env.FIREBASE_DATABASE_EMULATOR_HOST &&
    process.env.FIREBASE_AUTH_EMULATOR_HOST
);

const PROJECT_ID = 'demo-auto-chess';
const PASSWORD = 'emulator-only';
// firebase.emulators.json 的 functions 埠
const FUNCTIONS_PORT = 15001;

const splitHost = (value) => {
  const [host, port] = value.split(':');
  return [host, Number(port)];
};

const connect = () => {
  const app = initializeApp({
    projectId: PROJECT_ID,
    apiKey: 'demo',
    databaseURL: `http://127.0.0.1:19000?ns=${PROJECT_ID}`
  });
  const db = getFirestore(app);
  const realtimeDb = getDatabase(app);
  const auth = getAuth(app);
  connectFirestoreEmulator(db, ...splitHost(process.env.FIRESTORE_EMULATOR_HOST));
  connectDatabaseEmulator(realtimeDb, ...splitHost(process.env.FIREBASE_DATABASE_EMULATOR_HOST));
  connectAuthEmulator(auth, `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}`, { disableWarnings: true });
  const functions = getFunctions(app);
  connectFunctionsEmulator(functions, '127.0.0.1', FUNCTIONS_PORT);
  return { app, db, realtimeDb, auth, functions };
};

const connection = emulatorsRunning
  ? connect()
  : { app: null, db: null, realtimeDb: null, auth: null, functions: null };

export const { db, realtimeDb, auth, functions } = connection;
export const disconnect = async () => {
  if (!connection.app) return;
  await signOutUser(connection.auth);
  goOffline(connection.realtimeDb);
  await terminate(connection.db);
  await deleteApp(connection.app);
};

// 以固定 email 登入模擬器帳號，第一次使用時建立；回傳 uid
export const signInAs = async (name) => {
  const email = `${name}@example.test`;
  try {
    return (await signInWithEmailAndPassword(auth, email, PASSWORD)).user.uid;
  } catch (error) {
    if (error.code !== 'auth/user-not-found' && error.code !== 'auth/invalid-credential') throw error;
    return (await createUserWithEmailAndPassword(auth, email, PASSWORD)).user.uid;
  }
};

export const signOut = () => signOutUser(auth);

const base64Url = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');

// 模擬器接受未簽章的自訂 token；以 lobbyLogin 發出的同一組 claims 登入大廳帳號，回傳 uid
export const signInAsLobbyPlayer = async (uid, lobbyName) => {
  const now = Math.floor(Date.now() / 1000);
  const token = [
    base64Url({ alg: 'none', typ: 'JWT' }),
    base64Url({
      iss: 'emulator@demo-auto-chess.iam.gserviceaccount.com',
      sub: 'emulator@demo-auto-chess.iam.gserviceaccount.com',
      aud: 'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit',
      iat: now,
      exp: now + 3600,
      uid,
      claims: { lobby: true, lobbyName }
    }),
    ''
  ].join('.');
  return (await signInWithCustomToken(auth, token)).user.uid;
};

// 以模擬器的管理者身分寫入 Realtime Database，不經規則檢查；只用於準備測試資料
export const writeRealtimeAsOwner = (path, value) =>
  new Promise((resolve, reject) => {
    const [host, port] = splitHost(process.env.FIREBASE_DATABASE_EMULATOR_HOST);
    const body = JSON.stringify(value);
    const request = http.request(
      {
        host,
        port,
        method: 'PUT',
        agent: false,
        path: `/${path}.json?ns=${PROJECT_ID}`,
        headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json', Connection: 'close' }
      },
      (response) => {
        response.resume();
        response.on('end', () =>
          response.statusCode === 200 ? resolve() : reject(new Error(`HTTP ${response.statusCode}`))
        );
      }
    );
    request.on('error', reject);
    request.end(body);
  });
