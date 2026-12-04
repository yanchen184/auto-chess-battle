import { initializeApp, deleteApp } from 'firebase/app';
import { getFirestore, connectFirestoreEmulator } from 'firebase/firestore';
import { getDatabase, connectDatabaseEmulator } from 'firebase/database';

export const emulatorsRunning = Boolean(
  process.env.FIRESTORE_EMULATOR_HOST && process.env.FIREBASE_DATABASE_EMULATOR_HOST
);

const PROJECT_ID = 'demo-auto-chess';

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
  connectFirestoreEmulator(db, ...splitHost(process.env.FIRESTORE_EMULATOR_HOST));
  connectDatabaseEmulator(realtimeDb, ...splitHost(process.env.FIREBASE_DATABASE_EMULATOR_HOST));
  return { app, db, realtimeDb };
};

const connection = emulatorsRunning ? connect() : { app: null, db: null, realtimeDb: null };

export const { db, realtimeDb } = connection;
export const auth = null;
export const disconnect = () => (connection.app ? deleteApp(connection.app) : Promise.resolve());
