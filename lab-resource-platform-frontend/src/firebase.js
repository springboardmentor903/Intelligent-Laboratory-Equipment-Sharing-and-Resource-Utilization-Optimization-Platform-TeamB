import { initializeApp } from "firebase/app";
import { getMessaging, isSupported } from "firebase/messaging";

const firebaseConfig = {
  apiKey: "AIzaSyAWo3aqdWRx9GRRxcqPB3_2zEhG-4XX6pY",
  authDomain: "lab-resource-platform-bee0d.firebaseapp.com",
  projectId: "lab-resource-platform-bee0d",
  storageBucket: "lab-resource-platform-bee0d.firebasestorage.app",
  messagingSenderId: "745319283257",
  appId: "1:745319283257:web:0db29ff769d214dbdd2be8",
};

const app = initializeApp(firebaseConfig);

export const getFirebaseMessaging = async () => {
  const supported = await isSupported();
  return supported ? getMessaging(app) : null;
};