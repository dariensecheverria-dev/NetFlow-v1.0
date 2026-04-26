import { initializeApp } from 'firebase/app';
import { getFirestore, collection, getDocs, limit, query } from 'firebase/firestore';
import { readFile } from 'fs/promises';

async function main() {
  const configStr = await readFile('firebase-applet-config.json', 'utf8');
  const config = JSON.parse(configStr);
  const app = initializeApp(config);
  const db = getFirestore(app, config.firestoreDatabaseId);

  const q = query(collection(db, 'sales'), limit(1));
  const snap = await getDocs(q);
  snap.docs.forEach(d => console.log('Sale:', d.id, JSON.stringify(d.data(), null, 2)));
  
  process.exit(0);
}
main().catch(console.error);
