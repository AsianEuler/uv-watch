const threshold = 2;
const updateEveryMs = 10 * 60 * 1000;
const stateKey = "uv-watch-state";

const sourceLabel = document.querySelector("#sourceLabel");
const uviValue = document.querySelector("#uviValue");
const statusLabel = document.querySelector("#statusLabel");
const updatedLabel = document.querySelector("#updatedLabel");
const startButton = document.querySelector("#startButton");
const notificationButton = document.querySelector("#notificationButton");
const refreshButton = document.querySelector("#refreshButton");
const noteLabel = document.querySelector("#noteLabel");
const reminder = document.querySelector("#reminder");
const reminderKicker = document.querySelector("#reminderKicker");
const reminderTitle = document.querySelector("#reminderTitle");
const reminderText = document.querySelector("#reminderText");
const dismissReminder = document.querySelector("#dismissReminder");

let coordinates = null;
let watchId = null;
let refreshTimer = null;
let storedState = loadState();

startButton.addEventListener("click", startWatching);
notificationButton.addEventListener("click", () => requestNotifications({ showReadyMessage: true }));
refreshButton.addEventListener("click", () => updateUvIndex(true));
dismissReminder.addEventListener("click", hideReminder);

document.addEventListener("visibilitychange", () => {
  if (!document.hidden && coordinates) {
    updateUvIndex(false);
  }
});

if ("serviceWorker" in navigator && location.protocol !== "file:") {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  });
}

if (storedState.coordinates) {
  coordinates = storedState.coordinates;
  refreshButton.hidden = false;
  updateUvIndex(false);
}

updateNotificationButton();

function startWatching() {
  if (!("geolocation" in navigator)) {
    setError("Location is not available on this browser.");
    return;
  }

  startButton.disabled = true;
  startButton.textContent = "Finding location...";
  noteLabel.textContent = "Location pending";

  if (notificationsAvailable() && Notification.permission === "default") {
    requestNotifications({ showReadyMessage: false });
  }

  watchId = navigator.geolocation.watchPosition(
    (position) => {
      coordinates = {
        latitude: position.coords.latitude,
        longitude: position.coords.longitude
      };

      storedState.coordinates = coordinates;
      saveState();
      refreshButton.hidden = false;
      startButton.textContent = "Location Active";
      noteLabel.textContent = "";
      updateUvIndex(false);
    },
    () => {
      startButton.disabled = false;
      startButton.textContent = "Start UV Watch";
      setError("Location permission is needed for your local UV index.");
    },
    {
      enableHighAccuracy: true,
      maximumAge: 5 * 60 * 1000,
      timeout: 15000
    }
  );
}

async function updateUvIndex(userRequested) {
  if (!coordinates) {
    return;
  }

  clearTimeout(refreshTimer);
  sourceLabel.textContent = "Updating UV index";

  try {
    const data = await fetchUvData(coordinates);
    const currentUv = getCurrentUv(data);

    if (!Number.isFinite(currentUv)) {
      throw new Error("UV value missing");
    }

    showUv(currentUv, data.current?.time);
    handleThreshold(currentUv);

    storedState.lastUv = currentUv;
    storedState.lastUpdated = new Date().toISOString();
    saveState();
  } catch {
    if (userRequested) {
      setError("Could not update UV index. Try again soon.");
    } else {
      sourceLabel.textContent = "UV Watch";
      noteLabel.textContent = "Last update failed. I will try again automatically.";
    }
  } finally {
    refreshTimer = setTimeout(() => updateUvIndex(false), updateEveryMs);
  }
}

async function fetchUvData({ latitude, longitude }) {
  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.searchParams.set("latitude", latitude.toFixed(5));
  url.searchParams.set("longitude", longitude.toFixed(5));
  url.searchParams.set("current", "uv_index");
  url.searchParams.set("hourly", "uv_index");
  url.searchParams.set("forecast_days", "1");
  url.searchParams.set("timezone", "auto");

  const response = await fetch(url.toString(), {
    cache: "no-store"
  });

  if (!response.ok) {
    throw new Error("UV request failed");
  }

  return response.json();
}

function getCurrentUv(data) {
  if (Number.isFinite(data.current?.uv_index)) {
    return data.current.uv_index;
  }

  const times = data.hourly?.time ?? [];
  const values = data.hourly?.uv_index ?? [];
  const now = Date.now();
  let bestIndex = -1;
  let bestDistance = Number.POSITIVE_INFINITY;

  times.forEach((time, index) => {
    const distance = Math.abs(new Date(time).getTime() - now);
    if (distance < bestDistance) {
      bestDistance = distance;
      bestIndex = index;
    }
  });

  return values[bestIndex];
}

function showUv(value, sourceTime) {
  const isHigh = value > threshold;
  const rounded = Math.round(value * 10) / 10;
  const updateDate = sourceTime ? new Date(sourceTime) : new Date();

  uviValue.textContent = rounded.toFixed(rounded % 1 === 0 ? 0 : 1);
  statusLabel.textContent = isHigh ? "Above 2" : "2 or below";
  statusLabel.classList.toggle("is-high", isHigh);
  sourceLabel.textContent = "UV Watch";
  updatedLabel.textContent = `Updated ${formatTime(updateDate)}`;
  document.title = `UV ${uviValue.textContent}`;
}

function handleThreshold(value) {
  const riskState = value > threshold ? "high" : "safe";
  const previousState = storedState.riskState;

  if (riskState === "high" && previousState !== "high") {
    showReminder({
      safe: false,
      kicker: "UV above 2",
      title: "Protect now",
      text: `UV index is ${formatUv(value)}. Use sun protection.`
    });
    sendNotification("UV above 2", `UV index is ${formatUv(value)}. Use sun protection.`, false);
  }

  if (riskState === "safe" && previousState === "high") {
    showReminder({
      safe: true,
      kicker: "UV dropped",
      title: "2 or below",
      text: `UV index is now ${formatUv(value)}.`
    });
    sendNotification("UV dropped to 2 or below", `UV index is now ${formatUv(value)}.`, true);
  }

  storedState.riskState = riskState;
  saveState();
}

function showReminder({ safe, kicker, title, text }) {
  reminder.classList.toggle("is-safe", safe);
  reminderKicker.textContent = kicker;
  reminderTitle.textContent = title;
  reminderText.textContent = text;
  reminder.hidden = false;

  if ("vibrate" in navigator) {
    navigator.vibrate(safe ? [250, 120, 250] : [500, 140, 500, 140, 700]);
  }
}

function hideReminder() {
  reminder.hidden = true;
  if ("vibrate" in navigator) {
    navigator.vibrate(0);
  }
}

async function requestNotifications({ showReadyMessage = true } = {}) {
  if (!notificationsAvailable()) {
    noteLabel.textContent = "Notifications are not available in this browser.";
    updateNotificationButton();
    return;
  }

  const permission = await Notification.requestPermission();
  updateNotificationButton();

  if (permission === "granted") {
    noteLabel.textContent = "Notifications enabled";
    if (showReadyMessage) {
      sendNotification("UV Watch ready", "I will notify you when UV crosses 2.", true);
    }
    return;
  }

  noteLabel.textContent = "Notifications are blocked. Enable them in iPhone settings if needed.";
}

async function sendNotification(title, body, safe) {
  if (!notificationsAvailable() || Notification.permission !== "granted") {
    return;
  }

  const options = {
    body,
    badge: "icons/icon.svg",
    icon: "icons/icon.svg",
    renotify: true,
    requireInteraction: !safe,
    tag: safe ? "uv-watch-safe" : "uv-watch-high"
  };

  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    try {
      const registration = await navigator.serviceWorker.ready;
      await registration.showNotification(title, options);
      return;
    } catch {
      // Fall back to a page notification below.
    }
  }

  try {
    new Notification(title, options);
  } catch {
    noteLabel.textContent = "Notification could not be shown.";
  }
}

function notificationsAvailable() {
  return "Notification" in window;
}

function updateNotificationButton() {
  if (!notificationsAvailable()) {
    notificationButton.hidden = true;
    return;
  }

  notificationButton.hidden = false;
  notificationButton.disabled = Notification.permission === "granted";
  notificationButton.textContent = Notification.permission === "granted"
    ? "Notifications On"
    : "Enable Notifications";
}

function setError(message) {
  sourceLabel.textContent = "UV Watch";
  statusLabel.textContent = "Needs attention";
  statusLabel.classList.remove("is-high");
  updatedLabel.textContent = message;
}

function formatTime(date) {
  return new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit"
  }).format(date);
}

function formatUv(value) {
  const rounded = Math.round(value * 10) / 10;
  return rounded.toFixed(rounded % 1 === 0 ? 0 : 1);
}

function loadState() {
  try {
    return JSON.parse(localStorage.getItem(stateKey)) ?? {};
  } catch {
    return {};
  }
}

function saveState() {
  localStorage.setItem(stateKey, JSON.stringify(storedState));
}

window.addEventListener("beforeunload", () => {
  if (watchId !== null) {
    navigator.geolocation.clearWatch(watchId);
  }
});
