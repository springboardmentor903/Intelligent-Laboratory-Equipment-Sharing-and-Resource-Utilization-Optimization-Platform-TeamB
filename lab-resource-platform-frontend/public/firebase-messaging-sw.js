importScripts("https://www.gstatic.com/firebasejs/13.4.0/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/13.4.0/firebase-messaging-compat.js");

firebase.initializeApp({
  apiKey: "AIzaSyAWo3aqdWRx9GRRxcqPB3_2zEhG-4XX6pY",
  authDomain: "lab-resource-platform-bee0d.firebaseapp.com",
  projectId: "lab-resource-platform-bee0d",
  storageBucket: "lab-resource-platform-bee0d.firebasestorage.app",
  messagingSenderId: "745319283257",
  appId: "1:745319283257:web:0db29ff769d214dbdd2be8",
});

const messaging = firebase.messaging();

messaging.onBackgroundMessage((payload) => {
  const title = payload.notification?.title || "Lab Resource Platform";

  self.registration.showNotification(title, {
    body: payload.notification?.body || "You have a new notification.",
    icon: "/favicon.ico",
    data: payload.data || {},
  });
});