import { initializeApp } from "firebase/app";
import { getAuth, connectAuthEmulator } from "firebase/auth";
import { getFirestore, connectFirestoreEmulator } from "firebase/firestore";
import { getMessaging, isSupported } from "firebase/messaging";

// ✅ Firebase Config
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

// ✅ Initialize App
const app = initializeApp(firebaseConfig);

// ✅ Services
export const auth = getAuth(app);
export const db = getFirestore(app);

// ✅ Messaging (safe)
export let messaging: any = null;

isSupported().then((supported) => {
  if (supported) {
    messaging = getMessaging(app);
  }
});

// ✅ Emulator flag (SAFE CHECK)
const useEmulator =
  String(import.meta.env.VITE_USE_FIREBASE_EMULATOR).toLowerCase() === "true";

console.log("🔥 Emulator Mode:", useEmulator);

// ✅ Connect to Emulator ONLY if enabled
if (useEmulator) {
  const host = import.meta.env.VITE_FIREBASE_EMULATOR_HOST || "127.0.0.1";

  const firestorePort =
    Number(import.meta.env.VITE_FIRESTORE_EMULATOR_PORT) || 8080;

  const authPort =
    Number(import.meta.env.VITE_AUTH_EMULATOR_PORT) || 9099;

  try {
    connectFirestoreEmulator(db, host, firestorePort);

    connectAuthEmulator(auth, `http://${host}:${authPort}`, {
      disableWarnings: true,
    });

    console.log("🚧 Connected to Firebase Emulators:", {
      host,
      firestorePort,
      authPort,
    });
  } catch (error) {
    console.warn("⚠️ Emulator connection failed:", error);
  }
}
export default app;