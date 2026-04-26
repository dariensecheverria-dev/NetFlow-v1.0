import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore, initializeFirestore, doc, getDocFromServer } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
const secondaryApp = initializeApp(firebaseConfig, 'SecondaryApp');

export const auth = getAuth(app);
export const secondaryAuth = getAuth(secondaryApp);

// Initialize Firestore with long polling to prevent intermittent connection drops in restricted environments
export const db = initializeFirestore(app, {
  experimentalForceLongPolling: true
}, firebaseConfig.firestoreDatabaseId);

// CRITICAL: Connection test
async function testConnection() {
  try {
    // Try to poke a non-existent doc to force connection
    await getDocFromServer(doc(db, '_connection_test_', 'initial_boot'));
    console.log("Firestore connection established.");
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn("Firestore connection: Client is offline or restricted. Check connectivity.");
    } else {
      console.error("Firestore connection test error:", error);
    }
  }
}
testConnection();
