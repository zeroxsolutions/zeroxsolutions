import { DecodedIdToken } from 'firebase-admin/auth';
import { createMiddleware } from 'hono/factory';
import { getFirebaseApp } from '../../../firebase-admin/app.js';

export type Env = {
  Bindings: { FIREBASE_PROJECT_ID: string; FIREBASE_CLIENT_EMAIL: string; FIREBASE_PRIVATE_KEY: string };
  Variables: {
    user?: DecodedIdToken;
  };
};

export const user = () =>
  createMiddleware<Env, '*'>(async (c, next) => {
    const authorization = c.req.header('Authorization');
    if (!authorization) return next();
    const idToken = authorization.split(' ')[1];
    if (!authorization.startsWith('Bearer ') || !idToken) return next();
    try {
      const firebaseApp = getFirebaseApp({
        projectId: c.env.FIREBASE_PROJECT_ID,
        clientEmail: c.env.FIREBASE_CLIENT_EMAIL,
        privateKey: c.env.FIREBASE_PRIVATE_KEY,
      });
      const decodedToken: DecodedIdToken = await firebaseApp.auth().verifyIdToken(idToken, true);
      c.set('user', decodedToken);
    } catch (error) {
      console.error('Error verifying Firebase ID token:', error);
    }
    return next();
  });
