import admin from 'firebase-admin';

let firebaseApp: admin.app.App | null = null;

export function getFirebaseApp(serviceAccount: admin.ServiceAccount): admin.app.App {
  if (!firebaseApp) {
    firebaseApp = admin.initializeApp({
      credential: admin.credential.cert(serviceAccount),
      databaseURL: `https://${serviceAccount.projectId}.firebaseio.com`,
    });
  }
  return firebaseApp;
}
