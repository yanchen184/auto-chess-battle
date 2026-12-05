import http from 'http';
import { initializeApp, deleteApp } from 'firebase/app';
import { getFirestore, connectFirestoreEmulator } from 'firebase/firestore';
import { getDatabase, connectDatabaseEmulator } from 'firebase/database';
import {
  getAuth,
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut as signOutUser
} from 'firebase/auth';

export const emulatorsRunning = Boolean(
  process.env.FIRESTORE_EMULATOR_HOST &&
    process.env.FIREBASE_DATABASE_EMULATOR_HOST &&
    process.env.FIREBASE_AUTH_EMULATOR_HOST
);

const PROJECT_ID = 'demo-auto-chess';
const PASSWORD = 'emulator-only';

const splitHost = (value) => {
  const [host, port] = value.split(':');
  return [host, Number(port)];
};

const connect = () => {
  const app = initializeApp({
    projectId: PROJECT_ID,
    apiKey: 'demo',
    databaseURL: `http://127.0.0.1:19000?ns=${PROJECT_ID}-default-rtdb`
  });
  const db = getFirestore(app);
  const realtimeDb = getDatabase(app);
  const auth = getAuth(app);
  connectFirestoreEmulator(db, ...splitHost(process.env.FIRESTORE_EMULATOR_HOST));
  connectDatabaseEmulator(realtimeDb, ...splitHost(process.env.FIREBASE_DATABASE_EMULATOR_HOST));
  connectAuthEmulator(auth, `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}`, { disableWarnings: true });
  return { app, db, realtimeDb, auth };
};

const connection = emulatorsRunning
  ? connect()
  : { app: null, db: null, realtimeDb: null, auth: null };

export const { db, realtimeDb, auth } = connection;
export const disconnect = () => (connection.app ? deleteApp(connection.app) : Promise.resolve());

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
        path: `/${path}.json?ns=${PROJECT_ID}-default-rtdb`,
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
