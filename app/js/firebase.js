import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { getStorage } from "firebase/storage";

const firebaseConfig = {
  projectId: "gen-lang-client-0303231108",
  appId: "1:891045492497:web:cb6cdff3a50c6ed8d23eb0",
  apiKey: "AIzaSyBw5t66Ty7inYX5fw4dNMRHBZ5g5px4hy0",
  authDomain: "gen-lang-client-0303231108.firebaseapp.com",
  firestoreDatabaseId: "ai-studio-06695f4f-038b-4b00-8b83-33bf7e938b70",
  storageBucket: "gen-lang-client-0303231108.firebasestorage.app",
  messagingSenderId: "891045492497"
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const storage = getStorage(app);
