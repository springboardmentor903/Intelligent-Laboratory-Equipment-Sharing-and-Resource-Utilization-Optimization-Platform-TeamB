
import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { FiMail, FiMessageSquare, FiBell, FiSave } from "react-icons/fi";
import { useAuth } from "../../context/AuthContext";
import notificationService from "../../services/notificationService";
import { requestPushToken } from "../../services/pushNotificationService";
import "./NotificationPreferencesPage.css";

export default function NotificationPreferencesPage() {
  const { user } = useAuth();

  const [preferences, setPreferences] = useState({
    emailEnabled: true,
    smsEnabled: false,
    pushEnabled: false,
  });

  const [savedPreferences, setSavedPreferences] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const hasPhone = Boolean(user?.phone?.trim());
  const tokenStorageKey = `fcmToken:${user?.id}`;

  useEffect(() => {
    let active = true;

    const loadPreferences = async () => {
      try {
        const data = await notificationService.getPreferences();

        if (active) {
          const loaded = {
            emailEnabled: Boolean(data?.emailEnabled),
            smsEnabled: Boolean(data?.smsEnabled) && hasPhone,
            pushEnabled: Boolean(data?.pushEnabled),
          };

          setPreferences(loaded);
          setSavedPreferences(loaded);
        }
      } catch (err) {
        if (active) {
          setError(
            err?.response?.data?.message ||
            "Unable to load notification preferences."
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    loadPreferences();

    return () => {
      active = false;
    };
  }, [hasPhone]);

  const updatePreference = (field, checked) => {
    setPreferences((current) => ({
      ...current,
      [field]: checked,
    }));
    setError("");
    setSuccess("");
  };

  const handleSave = async () => {
    if (preferences.smsEnabled && !hasPhone) {
      setError("Add a phone number to your profile before enabling SMS.");
      return;
    }

    if (!savedPreferences) return;

    setSaving(true);
    setError("");
    setSuccess("");

    let newlyRegisteredToken = null;

    try {
      // Register this browser with Firebase when Push is enabled.
      if (preferences.pushEnabled && !savedPreferences.pushEnabled) {
        const token = await requestPushToken();

        await notificationService.registerDevice({
          token,
          platform: "WEB",
          deviceName: navigator.userAgent.slice(0, 100),
        });

        newlyRegisteredToken = token;
        localStorage.setItem(tokenStorageKey, token);
      }

      const saved = await notificationService.updatePreferences(preferences);

      // Remove this browser's token when Push is disabled.
      if (!preferences.pushEnabled && savedPreferences.pushEnabled) {
        const existingToken = localStorage.getItem(tokenStorageKey);

        if (existingToken) {
          await notificationService.removeDevice(existingToken);
          localStorage.removeItem(tokenStorageKey);
        }
      }

      const updated = {
        emailEnabled: Boolean(saved?.emailEnabled ?? preferences.emailEnabled),
        smsEnabled: Boolean(saved?.smsEnabled ?? preferences.smsEnabled),
        pushEnabled: Boolean(saved?.pushEnabled ?? preferences.pushEnabled),
      };

      setPreferences(updated);
      setSavedPreferences(updated);
      setSuccess("Notification preferences saved successfully.");
    } catch (err) {
      // Clean up a newly registered token if saving failed.
      if (newlyRegisteredToken) {
        try {
          await notificationService.removeDevice(newlyRegisteredToken);
        } catch {
          // Preserve the original error.
        }

        localStorage.removeItem(tokenStorageKey);
      }

      setError(
        err?.response?.data?.message ||
        err?.message ||
        "Unable to save notification preferences. Please try again."
      );
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <main className="notification-preferences-page">
        Loading notification preferences...
      </main>
    );
  }

  const options = [
    {
      field: "emailEnabled",
      title: "Email Notifications",
      description: "Receive important updates and alerts through email.",
      icon: <FiMail />,
    },
    {
      field: "smsEnabled",
      title: "SMS Notifications",
      description: hasPhone
        ? `Receive updates through SMS on ${user.phone}.`
        : "A phone number is required to enable SMS notifications.",
      icon: <FiMessageSquare />,
    },
    {
      field: "pushEnabled",
      title: "Push Notifications",
      description: "Receive notifications through your browser.",
      icon: <FiBell />,
    },
  ];

  return (
    <main className="notification-preferences-page">
      <div className="notification-preferences-heading">
        <div>
          <h1>Notification Preferences</h1>
          <p>Choose how you want to receive notifications.</p>
        </div>
      </div>

      {error && (
        <div className="notification-preferences-error" role="alert">
          {error}
        </div>
      )}

      {success && (
        <div className="notification-preferences-success" role="status">
          {success}
        </div>
      )}

      <section className="notification-preferences-card">
        {options.map((option) => {
          const disabled = option.field === "smsEnabled" && !hasPhone;

          return (
            <div className="notification-preference-row" key={option.field}>
              <div className="notification-preference-icon">
                {option.icon}
              </div>

              <div className="notification-preference-content">
                <h3>{option.title}</h3>
                <p>{option.description}</p>

                {disabled && (
                  <Link
                    className="notification-profile-link"
                    to="/dashboard/profile"
                  >
                    Add phone number in Profile
                  </Link>
                )}
              </div>

              <label className="notification-toggle">
                <input
                  type="checkbox"
                  checked={preferences[option.field]}
                  disabled={disabled || saving}
                  onChange={(event) =>
                    updatePreference(option.field, event.target.checked)
                  }
                />
                <span className="notification-toggle-slider" />
              </label>
            </div>
          );
        })}

        <div className="notification-preferences-actions">
          <button onClick={handleSave} disabled={saving}>
            <FiSave />
            {saving ? "Saving..." : "Save Preferences"}
          </button>
        </div>
      </section>
    </main>
  );
}
