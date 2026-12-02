import { getToken, onMessage } from "firebase/messaging";
import { getFirebaseMessaging } from "../firebase";

export const requestPushToken = async () => {
  if (!("Notification" in window) || !("serviceWorker" in navigator)) {
    throw new Error("Push notifications are not supported by this browser.");
  }

  const permission = await Notification.requestPermission();

  if (permission !== "granted") {
    throw new Error("Browser notification permission was not granted.");
  }

  const messaging = await getFirebaseMessaging();

  if (!messaging) {
    throw new Error("Firebase Messaging is not supported by this browser.");
  }

  const registration = await navigator.serviceWorker.register(
    "/firebase-messaging-sw.js"
  );

  const token = await getToken(messaging, {
    vapidKey: import.meta.env.VITE_FIREBASE_VAPID_KEY,
    serviceWorkerRegistration: registration,
  });

  if (!token) {
    throw new Error("Unable to generate a push notification token.");
  }

  return token;
};

export const listenForForegroundMessages = async (callback) => {
  const messaging = await getFirebaseMessaging();

  if (!messaging) return () => {};

  return onMessage(messaging, callback);
};