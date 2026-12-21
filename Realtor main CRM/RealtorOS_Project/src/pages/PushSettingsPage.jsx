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

// The seven everyday choices shown as switches, in mockup order. Other
// stored types (unsubscribed, bounces, imports...) keep their saved
// on/off value untouched; they are simply not everyday switches.
const SHOWN_TYPES = [
  "lead_replied",
  "hot_reply",
  "new_lead",
  "contact_untouched",
  "overdue_followups",
  "task_reminder",
  "deal_assigned",
];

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

function formatTime(value) {
  if (!value) return "";
  const [h, m] = value.split(":").map(Number);
  const suffix = h >= 12 ? "PM" : "AM";
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${hour}:${String(m).padStart(2, "0")} ${suffix}`;
}

const BellIcon = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></svg>
);
const MoonIcon = () => (
  <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" /></svg>
);
const ClockIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
);
const ChevronIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
);

function PushSettingsPage() {
  const { t } = useI18n();
  const S = () => window.App.store;
  const U = () => window.App.util;

  const [loading, setLoading] = useState(true);
  const [deviceState, setDeviceState] = useState("unsupported");
  const [devices, setDevices] = useState([]);
  const [loadFailed, setLoadFailed] = useState(false);
  const [isMobile, setIsMobile] = useState(
    () => typeof window !== "undefined" && window.matchMedia
      ? window.matchMedia("(max-width: 767px)").matches
      : false,
  );

  const [allTypes, setAllTypes] = useState([]);
  const [selectedTypes, setSelectedTypes] = useState([]);
  const [pushEnabled, setPushEnabled] = useState(true);
  const [quietStart, setQuietStart] = useState("");
  const [quietEnd, setQuietEnd] = useState("");

  const [actionStatus, setActionStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [savedTick, setSavedTick] = useState(false);

  useEffect(() => {
    if (!window.matchMedia) return undefined;
    const mq = window.matchMedia("(max-width: 767px)");
    const onChange = (e) => setIsMobile(e.matches);
    setIsMobile(mq.matches);
    if (mq.addEventListener) mq.addEventListener("change", onChange);
    return () => { if (mq.removeEventListener) mq.removeEventListener("change", onChange); };
  }, []);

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

  // Desktop keeps the original explicit Save flow exactly as before.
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

  // Mobile: every switch saves immediately; no Save button to hunt for.
  // Interacting also means notifications are wanted, so a stored
  // master-off value is turned back on instead of trapping the user
  // behind a toggle the mobile layout no longer shows.
  async function savePrefsInstant(next) {
    const merged = {
      pushEnabled: true,
      pushTypes: selectedTypes,
      quietStart: quietStart || null,
      quietEnd: quietEnd || null,
      ...next,
    };
    setPushEnabled(merged.pushEnabled);
    setSelectedTypes(merged.pushTypes);
    setQuietStart(merged.quietStart || "");
    setQuietEnd(merged.quietEnd || "");
    try {
      await S().push.savePreferences(merged);
      setSavedTick(true);
    } catch (e) {
      window.App.app.toast(t("Could not save: ") + ((e && e.message) || "Unknown error"), "danger");
      await loadAll();
    }
  }

  function toggleTypeMobile(typeKey, checked) {
    const types = checked
      ? [...new Set([...selectedTypes, typeKey])]
      : selectedTypes.filter((item) => item !== typeKey);
    savePrefsInstant({ pushTypes: types });
  }

  const quietOn = Boolean(quietStart && quietEnd);
  function toggleQuietMobile(checked) {
    if (checked) {
      savePrefsInstant({ quietStart: quietStart || "22:00", quietEnd: quietEnd || "07:00" });
    } else {
      savePrefsInstant({ quietStart: null, quietEnd: null });
    }
  }

  const words = STATE_WORDS[deviceState] || STATE_WORDS.unsupported;
  const live = deviceState !== "not_configured";
  const simpleState = deviceState === "on" || deviceState === "off";
  const shownTypes = SHOWN_TYPES.filter((typeKey) => allTypes.includes(typeKey));

  if (loading) {
    return (
      <div class="push-settings">
        <LoadingState label={t("your notification settings")} />
      </div>
    );
  }

  if (isMobile) {
    return (
      <div class="push-settings push-settings-mobile">
        <Card id="pushDeviceCard" className="push-card">
          <div class="push-device-row">
            <span class="push-bell"><BellIcon /></span>
            <div class="push-device-text">
              <div class="push-device-title">{t("Notifications on this phone")}</div>
              {simpleState ? (
                <div class="push-device-status">
                  <span class={deviceState === "on" ? "push-dot push-dot-on" : "push-dot"} />
                  {deviceState === "on" ? t("On") : t("Off")}
                </div>
              ) : (
                <div class="push-device-status">{words.line}</div>
              )}
            </div>
          </div>
          {!simpleState && <p class="form-help">{words.help}</p>}
          {deviceState === "off" && (
            <>
              <button id="pushEnableBtn" type="button" class="btn btn-primary push-main-btn" disabled={busy} onClick={handleEnable}>
                {t("Turn on notifications")}
              </button>
              <p class="form-help push-device-note">{t("Alerts arrive even when RealtorCRM is closed.")}</p>
            </>
          )}
          {deviceState === "on" && (
            <div class="push-actions">
              <button id="pushDisableBtn" type="button" class="btn btn-primary push-main-btn" disabled={busy} onClick={handleDisable}>
                {t("Turn off")}
              </button>
              <button id="pushTestBtn" type="button" class="btn btn-sm" disabled={busy} onClick={handleTest}>
                {t("Send test notification")}
              </button>
            </div>
          )}
          {deviceState === "renew" && (
            <button type="button" class="btn btn-primary push-main-btn" disabled={busy} onClick={handleRenew}>
              {t("Renew notifications on this device")}
            </button>
          )}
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
            <div class="push-section-label">{t("Tell me when")}</div>
            <Card id="pushPrefsCard" className="push-card">
              <div id="pushTypeList" class="push-type-list">
                {shownTypes.map((typeKey) => (
                  <label key={typeKey} class="push-type">
                    <span class="push-type-text">
                      <strong>{t(TYPE_WORDS[typeKey][0])}</strong>
                    </span>
                    <span class="toggle-switch">
                      <input
                        type="checkbox"
                        class="push-type-box"
                        value={typeKey}
                        checked={selectedTypes.includes(typeKey)}
                        onChange={(e) => toggleTypeMobile(typeKey, e.target.checked)}
                      />
                      <span class="toggle-track" />
                    </span>
                  </label>
                ))}
              </div>
            </Card>

            <Card id="pushQuietCard" className="push-card">
              <div class="push-quiet-head">
                <span class="push-quiet-left">
                  <span class="push-moon"><MoonIcon /></span>
                  <span class="push-quiet-title">{t("Quiet hours")}</span>
                </span>
                <span class="toggle-switch">
                  <input
                    id="pushQuietToggle"
                    type="checkbox"
                    checked={quietOn}
                    onChange={(e) => toggleQuietMobile(e.target.checked)}
                  />
                  <span class="toggle-track" />
                </span>
              </div>
              {quietOn && (
                <>
                  <div class="push-quiet-row">
                    <label class="push-time">
                      <span>{t("From")}</span>
                      <span class="push-time-pill">
                        <ClockIcon />
                        <input
                          id="pushQuietStart"
                          type="time"
                          value={quietStart}
                          onChange={(e) => e.target.value && savePrefsInstant({ quietStart: e.target.value })}
                        />
                        <ChevronIcon />
                      </span>
                    </label>
                    <span class="push-times-arrow" aria-hidden="true">→</span>
                    <label class="push-time">
                      <span>{t("Until")}</span>
                      <span class="push-time-pill">
                        <ClockIcon />
                        <input
                          id="pushQuietEnd"
                          type="time"
                          value={quietEnd}
                          onChange={(e) => e.target.value && savePrefsInstant({ quietEnd: e.target.value })}
                        />
                        <ChevronIcon />
                      </span>
                    </label>
                  </div>
                  <p class="form-help push-quiet-note">
                    {t("Alerts wait until {0}.", formatTime(quietEnd))}
                  </p>
                </>
              )}
            </Card>

            <div class="push-saved" role="status" aria-live="polite">
              {savedTick ? `✓ ${t("Saved.")} ` : ""}{t("Changes save automatically")}
            </div>
          </>
        )}
      </div>
    );
  }

  return (
    <div class="push-settings">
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
