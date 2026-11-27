/**
 * Migration script: Removes legacy `passwordHash` fields from all `/users` documents in Firestore.
 * Run with: `npx tsx scripts/migrate_remove_password_hash.ts`
 * Requires authenticated admin credentials or GOOGLE_APPLICATION_CREDENTIALS in environment.
 */
import { initializeApp } from 'firebase/app';
import { getFirestore, collection, getDocs, updateDoc, deleteField, doc } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

async function runMigration() {
  const app = initializeApp(firebaseConfig);
  const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);

  const usersSnap = await getDocs(collection(db, 'users'));
  let updatedCount = 0;

  for (const userDoc of usersSnap.docs) {
    const data = userDoc.data();
    if ('passwordHash' in data) {
      await updateDoc(doc(db, 'users', userDoc.id), {
        passwordHash: deleteField(),
      });
      updatedCount++;
    }
  }

  console.info(`Migration complete. Cleaned passwordHash from ${updatedCount} user document(s).`);
}

runMigration().catch(err => {
  console.error('Migration failed:', err);
  process.exit(1);
});
