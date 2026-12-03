import axios from "axios";

const DEPLOYED_BACKEND_URL = "https://lab-resource-platform-backend.onrender.com";

function resolveBackendBaseUrl() {
    const raw = (import.meta.env.VITE_API_BASE_URL || "").trim();
    if (!raw) {
        if (typeof window !== "undefined") {
            const host = window.location.hostname;
            if (host !== "localhost" && host !== "127.0.0.1") {
                return DEPLOYED_BACKEND_URL;
            }
        }
        return "http://localhost:8080";
    }
    try {
        const parsed = new URL(raw);
        return parsed.origin;
    } catch {
        return raw.replace(/\/+$/, "").replace(/\/(api|login)$/i, "");
    }
}

export const BACKEND_BASE_URL = resolveBackendBaseUrl();

export function getGoogleOAuthUrl() {
    return `${BACKEND_BASE_URL}/oauth2/authorization/google`;
}

export function getUtilizationWsUrl() {
    const rawWs = (import.meta.env.VITE_WS_BASE_URL || "").trim();
    if (rawWs) {
        return rawWs.replace(/\/+$/, "");
    }
    const wsBase = BACKEND_BASE_URL.replace(/^https:/i, "wss:").replace(/^http:/i, "ws:");
    return `${wsBase}/ws/utilization`;
}

const api = axios.create({
    baseURL: BACKEND_BASE_URL,
    withCredentials: true,
});

// Request Interceptor: Attach Authorization Bearer token from localStorage if available
api.interceptors.request.use(
    (config) => {
        const token = localStorage.getItem("token");
        if (token && token !== "null" && token !== "undefined" && token.trim() !== "" && !config.headers.Authorization) {
            config.headers.Authorization = `Bearer ${token}`;
        }
        return config;
    },
    (error) => Promise.reject(error)
);

// Response Interceptor: Gracefully handle 401 Unauthorized (session expired or unauthenticated)
api.interceptors.response.use(
    (response) => response,
    (error) => {
        if (error.response?.status === 401) {
            localStorage.removeItem("token");
            const currentPath = window.location.pathname;
            // Only fire unauthorized redirect event if navigating within protected pages
            if (currentPath.startsWith("/dashboard")) {
                window.dispatchEvent(new CustomEvent("auth:unauthorized"));
            }
        }
        return Promise.reject(error);
    }
);

export default api;
