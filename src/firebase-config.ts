// Paste the values from Firebase console > Project settings > Your apps > Web app.
// These values are not secret: Firebase security rules protect each account's data.
// While this is null, the app works fully as a guest on this phone.
export const firebaseConfig: {
  apiKey: string;
  authDomain: string;
  projectId: string;
  appId: string;
  storageBucket?: string;
  messagingSenderId?: string;
} | null = null;
