import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { ClerkProvider } from "@clerk/clerk-react";
import App from "./App.jsx";

const clerkPublishableKey = (import.meta.env.VITE_CLERK_PUBLISHABLE_KEY || "").trim();

const appTree = (
  <BrowserRouter>
    <App clerkEnabled={Boolean(clerkPublishableKey)} />
  </BrowserRouter>
);

createRoot(document.getElementById("root")).render(
  <StrictMode>
    {clerkPublishableKey ? (
      <ClerkProvider publishableKey={clerkPublishableKey} afterSignOutUrl="/login">
        {appTree}
      </ClerkProvider>
    ) : (
      appTree
    )}
  </StrictMode>
);