import { useCallback, useEffect, useState } from "preact/hooks";
import { mountPage } from "../ui/mount.js";
import { useI18n } from "../hooks/useI18n.js";
import { Card, LoadingState } from "../components/index.js";

const TYPE_WORDS = {
  lead_replied:      ["A lead replies", "Somebody answers one of your emails."],
  hot_reply:         ["A reply looks hot", "A reply that reads like real interest."],
  unsubscribed:      ["Somebody unsubscribes", "A contact opts out of your emails."],
  spam_report:       ["An email is marked as spam", "Worth knowing quickly."],
  email_bounced:     ["An email bounces", "The address did not accept it."],
  import_finished:   ["An import finishes", "A Google Sheet or file import is done."],
  followup_failed:   ["A follow-up step fails", "One step in a follow-up plan could not run."],
  contact_untouched: ["A new lead goes untouched", "Nobody has replied to them yet."],
  overdue_followups: ["Follow-ups are overdue", "Your daily summary of what is late."],
  new_lead:          ["A new lead arrives", "A new lead you can access is ready to review."],
  task_reminder:     ["Tasks need attention", "A daily summary of upcoming, due and overdue tasks."],
  deal_assigned:     ["A deal is assigned to me", "A deal is assigned to your active team account."],
  push_test:         ["Test notification", "Sent only when you request a device test."],
};

const STATE_WORDS = {
  not_configured: {
    get line() { return window.App.i18n.t("Phone notifications are not configured for this app."); },
    get help() { return window.App.i18n.t("Ask your workspace administrator to finish notification setup."); },
  },
  ios_needs_install: {
    get line() { return window.App.i18n.t("On an iPhone or iPad, notifications work once RealtorCRM is on your Home Screen."); },
    get help() { return window.App.i18n.t("Tap Share, then Add to Home Screen, then open RealtorCRM from the new icon and come back here. Needs iOS 16.4 or later."); },
  },
  unsupported: {
    get line() { return window.App.i18n.t("This browser cannot show notifications."); },
    get help() { return window.App.i18n.t("Chrome, Edge, Firefox and Safari all can. On iPhone, add RealtorCRM to your Home Screen first."); },
  },
  blocked: {
    get line() { return window.App.i18n.t("Notifications are blocked for RealtorCRM in this browser."); },
    get help() { return window.App.i18n.t("The browser will not ask again, so this one has to be changed in its own settings: open the padlock or the site settings next to the address and allow Notifications."); },
  },
  on: {
    get line() { return window.App.i18n.t("Notifications are on for this device."); },
    get help() { return window.App.i18n.t("This device is ready. Choose below what you want to be told about."); },
  },
  off: {
    get line() { return window.App.i18n.t("Notifications are off for this device."); },
    get help() { return window.App.i18n.t("Turn them on and your phone tells you when a lead replies, without RealtorCRM being open."); },
  },
  renew: {
    get line() { return window.App.i18n.t("This device needs notification renewal."); },
    get help() { return window.App.i18n.t("Renew so this device can receive notifications again."); },
  },
  unknown: {
    get line() { return window.App.i18n.t("Device registration could not be checked."); },
    get help() { return window.App.i18n.t("Check your connection, refresh this page, then try again."); },
  },
};

function PushSettingsPage() {
  const { t } = useI18n();
  const S = () => window.App.store;
  const U = () => window.App.util;

  const [loading, setLoading] = useState(true);
  const [deviceState, setDeviceState] = useState("unsupported");
  const [devices, setDevices] = useState([]);
  const [loadFailed, setLoadFailed] = useState(false);

  const [allTypes, setAllTypes] = useState([]);
  const [selectedTypes, setSelectedTypes] = useState([]);
  const [pushEnabled, setPushEnabled] = useState(true);
  const [quietStart, setQuietStart] = useState("");
  const [quietEnd, setQuietEnd] = useState("");

  const [actionStatus, setActionStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [savingPrefs, setSavingPrefs] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    const state = window.App.push ? await window.App.push.state(window) : "unsupported";
    setDeviceState(state);
    const live = state !== "not_configured";

    let loadedDevices = [];
    let prefs = null;
    let failed = false;
    if (live) {
      try {
        loadedDevices = await S().push.devices();
      } catch {
        failed = true;
      }
      try {
        prefs = await S().push.preferences();
      } catch {
        failed = true;
      }
    }

    const types = ((prefs && prefs.all_types) || Object.keys(TYPE_WORDS)).filter((type) => type !== "push_test");
    const chosen = (prefs && prefs.push_types) || types;

    setDevices(loadedDevices);
    setLoadFailed(failed);
    setAllTypes(types);
    setSelectedTypes(chosen);
    setPushEnabled(!prefs || prefs.push_enabled !== false);
    setQuietStart(prefs && prefs.quiet_start ? String(prefs.quiet_start).slice(0, 5) : "");
    setQuietEnd(prefs && prefs.quiet_end ? String(prefs.quiet_end).slice(0, 5) : "");
    setLoading(false);
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function handleEnable() {
    setBusy(true);
    const outcome = await window.App.push.enable(window);
    if (outcome === "on") window.App.app.toast(t("Notifications are on for this device."), "success");
    else if (outcome === "blocked") {
      window.App.app.toast(t("This browser has blocked notifications for RealtorCRM. Allow them in its site settings and try again."), "danger");
    } else if (outcome === "dismissed") {
      window.App.app.toast(t("No change — the browser's permission box was closed."), "warning");
    } else if (outcome === "not_configured") {
      window.App.app.toast(STATE_WORDS.not_configured.line, "warning");
    } else {
      window.App.app.toast(t("Could not turn notifications on for this device."), "danger");
    }
    setBusy(false);
    await loadAll();
  }

  async function handleDisable() {
    setBusy(true);
    const outcome = await window.App.push.disable(window);
    window.App.app.toast(
      outcome === "off"
        ? t("Notifications are off for this device.")
        : t("Could not turn them off here — try again."),
      outcome === "off" ? "success" : "danger",
    );
    setBusy(false);
    await loadAll();
  }

  async function handleRenew() {
    setBusy(true);
    const outcome = await window.App.push.renew(window);
    window.App.app.toast(
      outcome === "on"
        ? t("Notifications renewed for this device.")
        : t("Could not renew notifications. Check browser permission and try again."),
      outcome === "on" ? "success" : "danger",
    );
    setBusy(false);
    await loadAll();
  }

  async function handleTest() {
    setBusy(true);
    const result = await window.App.push.test(window);
    const messages = {
      queued: t("Test on its way. It may wait until quiet hours end."),
      rate_limited: t("Wait a minute before sending another test notification."),
      notifications_off: t("Turn on Send notifications to my devices before testing."),
      no_device: t("Renew this device before sending a test notification."),
    };
    setActionStatus(
      messages[result && result.outcome] || t("Could not queue the test notification. Try again."),
    );
    setBusy(false);
  }

  async function handleRemoveDevice(device) {
    setBusy(true);
    try {
      await S().push.remove(device.endpoint);
      const mine = window.App.push ? await window.App.push.currentSubscription(window) : null;
      if (mine && mine.endpoint === device.endpoint) {
        try {
          await mine.unsubscribe();
        } catch {
          // already gone
        }
      }
      window.App.app.toast(t("Device removed."), "success");
    } catch {
      window.App.app.toast(t("Could not remove that device."), "danger");
    }
    setBusy(false);
    await loadAll();
  }

  function toggleType(typeKey) {
    setSelectedTypes((prev) =>
      prev.includes(typeKey) ? prev.filter((item) => item !== typeKey) : [...prev, typeKey],
    );
  }

  async function handleSavePrefs() {
    const startEl = document.getElementById("pushQuietStart");
    const endEl = document.getElementById("pushQuietEnd");
    const enabledEl = document.getElementById("pushEnabledToggle");
    const qStart = startEl ? startEl.value : quietStart;
    const qEnd = endEl ? endEl.value : quietEnd;
    const isEnabled = enabledEl ? enabledEl.checked : pushEnabled;
    const boxEls = Array.from(document.querySelectorAll(".push-type-box"));
    const types = boxEls.length
      ? boxEls.filter((b) => b.checked).map((b) => b.value).filter(Boolean)
      : selectedTypes;

    if (Boolean(qStart) !== Boolean(qEnd)) {
      window.App.app.toast(t("Quiet hours need both a start and an end."), "danger");
      return;
    }
    setPushEnabled(isEnabled);
    setSelectedTypes(types);
    setQuietStart(qStart);
    setQuietEnd(qEnd);
    setSavingPrefs(true);
    try {
      await S().push.savePreferences({
        pushEnabled: isEnabled,
        pushTypes: types,
        quietStart: qStart || null,
        quietEnd: qEnd || null,
      });
      window.App.app.toast(t("Saved."), "success");
    } catch (e) {
      window.App.app.toast(t("Could not save: ") + ((e && e.message) || "Unknown error"), "danger");
    } finally {
      setSavingPrefs(false);
    }
  }

  const words = STATE_WORDS[deviceState] || STATE_WORDS.unsupported;
  const live = deviceState !== "not_configured";

  return (
    <div class="push-settings">

      {loading ? (
        <LoadingState label={t("your notification settings")} />
      ) : (
        <div>
          <Card id="pushDeviceCard" className="push-card" title={t("This device")}>
            <p>
              <strong>{words.line}</strong>
            </p>
            <p class="form-help">{words.help}</p>

            {deviceState === "off" && (
              <button id="pushEnableBtn" type="button" class="btn btn-primary" disabled={busy} onClick={handleEnable}>
                {t("Turn on notifications on this device")}
              </button>
            )}
            {deviceState === "on" && (
              <div class="push-actions">
                <button id="pushTestBtn" type="button" class="btn btn-primary" disabled={busy} onClick={handleTest}>
                  {t("Send test notification")}
                </button>
                <button id="pushDisableBtn" type="button" class="btn" disabled={busy} onClick={handleDisable}>
                  {t("Turn off on this device")}
                </button>
              </div>
            )}
            {deviceState === "renew" && (
              <button type="button" class="btn btn-primary" disabled={busy} onClick={handleRenew}>
                {t("Renew notifications on this device")}
              </button>
            )}{" "}
            <button type="button" class="btn btn-sm" disabled={busy} onClick={loadAll}>
              {t("Refresh status")}
            </button>
            {actionStatus && (
              <p class="form-help push-status" role="status" aria-live="polite">
                {actionStatus}
              </p>
            )}
          </Card>

          {loadFailed && (
            <p class="form-help" role="alert">
              {t("Notification settings could not be loaded. Refresh before making changes.")}
            </p>
          )}

          {live && !loadFailed && (
            <>
              <Card id="pushDevicesCard" className="push-card" title={t("My devices")}>
                {devices.length ? (
                  <ul class="push-device-list">
                    {devices.map((device) => {
                      const when = device.created_at ? U().formatDate(String(device.created_at).slice(0, 10)) : "";
                      const failing = (device.failure_count || 0) >= 3;
                      return (
                        <li key={device.id} class="push-device">
                          <div class="push-device-main">
                            <strong>{device.device_label || t("A browser")}</strong>
                            <span class="form-help">
                              {when ? `${t("Added")} ${when}` : ""}
                              {failing ? t(" · not accepting notifications lately") : ""}
                            </span>
                          </div>
                          <button
                            type="button"
                            class="btn btn-sm"
                            data-remove-device={device.id}
                            disabled={busy}
                            onClick={() => handleRemoveDevice(device)}
                          >
                            {t("Remove")}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p class="form-help">
                    {t("No devices yet. Turn notifications on above and this one appears here.")}
                  </p>
                )}
              </Card>

              <Card id="pushPrefsCard" className="push-card" title={t("What and when")}>
                <label class="push-master">
                  <span>{t("Send notifications to my devices")}</span>
                  <span class="toggle-switch">
                    <input
                      id="pushEnabledToggle"
                      type="checkbox"
                      defaultChecked={pushEnabled}
                      onChange={(e) => setPushEnabled(e.target.checked)}
                    />
                    <span class="toggle-track" />
                  </span>
                </label>

                <fieldset class="push-fieldset">
                  <legend>{t("Tell me when")}</legend>
                  <div id="pushTypeList" class="push-type-list">
                    {allTypes.map((typeKey) => {
                      const pair = TYPE_WORDS[typeKey] || [typeKey, ""];
                      return (
                        <label key={typeKey} class="push-type">
                          <input
                            type="checkbox"
                            class="push-type-box"
                            value={typeKey}
                            defaultChecked={selectedTypes.includes(typeKey)}
                            onChange={() => toggleType(typeKey)}
                          />
                          <span class="push-type-text">
                            <strong>{t(pair[0])}</strong>
                            {pair[1] && <span class="form-help">{t(pair[1])}</span>}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </fieldset>

                <fieldset class="push-fieldset">
                  <legend>{t("Quiet hours")}</legend>
                  <p class="form-help">
                    {t(
                      "Nothing buzzes between these times. Anything that happens meanwhile arrives when they end — it is held, not dropped. Uses your workspace's time zone.",
                    )}
                  </p>
                  <div class="push-quiet-row">
                    <label class="push-time">
                      <span>{t("From")}</span>
                      <input
                        id="pushQuietStart"
                        type="time"
                        defaultValue={quietStart}
                        onInput={(e) => setQuietStart(e.target.value)}
                      />
                    </label>
                    <label class="push-time">
                      <span>{t("Until")}</span>
                      <input
                        id="pushQuietEnd"
                        type="time"
                        defaultValue={quietEnd}
                        onInput={(e) => setQuietEnd(e.target.value)}
                      />
                    </label>
                    <button
                      type="button"
                      class="btn btn-sm"
                      onClick={() => {
                        const s = document.getElementById("pushQuietStart");
                        const e = document.getElementById("pushQuietEnd");
                        if (s) s.value = "";
                        if (e) e.value = "";
                        setQuietStart("");
                        setQuietEnd("");
                      }}
                    >
                      {t("Clear")}
                    </button>
                  </div>
                </fieldset>

                <div class="push-save-row">
                  <button
                    id="pushSavePrefs"
                    type="button"
                    class="btn btn-primary"
                    disabled={savingPrefs}
                    onClick={handleSavePrefs}
                  >
                    {t("Save")}
                  </button>
                </div>
              </Card>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function render(pane) {
  if (!pane) return;
  mountPage(pane, <PushSettingsPage />);
}

window.App = window.App || {};
window.App.pages = window.App.pages || {};
window.App.pages.pushSettings = { render, TYPE_WORDS, STATE_WORDS };
