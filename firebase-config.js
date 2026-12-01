// Firebase Web App config for the user's worker-leave project.
// Firebase web config is intended to be used in client-side apps.
// Keep Firestore Security Rules locked down; never put service-account keys here.
export const firebaseConfig = {
  apiKey: "AIzaSyBJ2L12WIIYcIVHpoujYHS-giS_d8SnEb4",
  authDomain: "worker-leave.firebaseapp.com",
  projectId: "worker-leave",
  storageBucket: "worker-leave.firebasestorage.app",
  messagingSenderId: "357874354386",
  appId: "1:357874354386:web:78c5178304fcc99b67050b"
};

export const isFirebaseConfigured =
  Boolean(firebaseConfig.apiKey) &&
  Boolean(firebaseConfig.projectId) &&
  Boolean(firebaseConfig.appId);
