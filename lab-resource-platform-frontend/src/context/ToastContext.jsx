
/* eslint-disable react-refresh/only-export-components */
import {
  createContext,
  useContext,
  useCallback,
  useMemo,
} from "react";

import { toast, ToastContainer } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";

const ToastContext = createContext(null);

export function ToastProvider({ children }) {
  const success = useCallback((message, duration = 4000) => {
    if (message) {
      toast.success(message, { autoClose: duration });
    }
  }, []);

  const error = useCallback((message, duration = 4000) => {
    if (message) {
      toast.error(message, { autoClose: duration });
    }
  }, []);

  const warning = useCallback((message, duration = 4000) => {
    if (message) {
      toast.warning(message, { autoClose: duration });
    }
  }, []);

  const info = useCallback((message, duration = 4000) => {
    if (message) {
      toast.info(message, { autoClose: duration });
    }
  }, []);

  const addToast = useCallback((message, type = "info", duration = 4000) => {
    if (!message) return;

    const options = { autoClose: duration };

    switch (type) {
      case "success":
        toast.success(message, options);
        break;
      case "error":
        toast.error(message, options);
        break;
      case "warning":
        toast.warning(message, options);
        break;
      default:
        toast.info(message, options);
    }
  }, []);

  const removeToast = useCallback((id) => {
    toast.dismiss(id);
  }, []);

  const value = useMemo(
    () => ({
      addToast,
      removeToast,
      success,
      error,
      warning,
      info,
    }),
    [addToast, removeToast, success, error, warning, info]
  );

  return (
    <ToastContext.Provider value={value}>
      {children}

      <ToastContainer
        position="top-right"
        autoClose={4000}
        newestOnTop
        closeOnClick
        pauseOnHover
        draggable
        theme="colored"
      />
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);

  if (!context) {
    throw new Error("useToast must be used within a ToastProvider");
  }

  return context;
}
