(() => {
  "use strict";

  const PROFILE_KEY = "cadencelock.profile.v1";
  const SETTINGS_KEY = "cadencelock.settings.v1";
  const HISTORY_KEY = "cadencelock.history.v1";
  const MAX_HISTORY = 5;

  const $ = (selector) => document.querySelector(selector);
  const els = {
    systemStatus: $("#system-status"), heroEnrollment: $("#hero-enrollment"),
    profileStatus: $("#profile-status"), phraseSetup: $("#phrase-setup"),
    beginEnrollment: $("#begin-enrollment"), enrollTarget: $("#enroll-target"),
    enrollInput: $("#enroll-input"), enrollCount: $("#enroll-count"),
    enrollProgress: $("#enroll-progress"), enrollInstruction: $("#enroll-instruction"),
    enrollState: $("#enroll-state"), enrollInputCount: $("#enroll-input-count"),
    submitEnroll: $("#submit-enroll-session"), enrollFeedback: $("#enroll-feedback"),
    verifyTarget: $("#verify-target"), verifyInput: $("#verify-input"),
    verifyInputCount: $("#verify-input-count"), verifyButton: $("#verify-button"),
    tolerance: $("#tolerance"), toleranceValue: $("#tolerance-value"),
    authResult: $("#auth-result"), resultScore: $("#result-score"),
    chart: $("#cadence-chart"), metricSimilarity: $("#metric-similarity"),
    metricDeviation: $("#metric-deviation"), metricIntervals: $("#metric-intervals"),
    historyList: $("#history-list"), clearHistory: $("#clear-history"),
    resetTop: $("#reset-profile-top"), dialog: $("#confirm-dialog"),
    toast: $("#toast")
  };

  let profile = null;
  let settings = { tolerance: 30, mode: "strict" };
  let history = [];
  let enrollmentPhrase = "";
  let enrollmentSamples = [];
  let enrollmentReady = false;
  let toastTimer = null;

  function safeRead(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (error) {
      console.warn("CadenceLock storage read failed:", error);
      return fallback;
    }
  }

  function safeWrite(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (error) {
      console.error("CadenceLock storage write failed:", error);
      showToast("LOCAL STORAGE UNAVAILABLE — PROFILE MAY NOT PERSIST.");
      return false;
    }
  }

  function showToast(message) {
    els.toast.textContent = message;
    els.toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => els.toast.classList.remove("show"), 2800);
  }

  function getIntervals(timestamps) {
    const deltas = [];
    for (let i = 1; i < timestamps.length; i++) {
      deltas.push(Number((timestamps[i] - timestamps[i - 1]).toFixed(3)));
    }
    return deltas;
  }

  function averageIntervals(samples) {
    if (!samples.length) return [];
    const length = samples[0].length;
    return Array.from({ length }, (_, index) => {
      const values = samples.map(sample => sample[index]).filter(Number.isFinite);
      return Number((values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(3));
    });
  }

  function makeCapture(input, onUpdate) {
    let timestamps = [];
    let lastKnownValue = "";
    let lastSelectionStart = 0;
    let lastSelectionEnd = 0;
    let invalid = false;

    function syncCount() {
      onUpdate(input.value.length, getIntervals(timestamps));
    }

    function setValueAndCaret(value, caret) {
      input.value = value;
      input.setSelectionRange(caret, caret);
      lastKnownValue = value;
      if (value.length === 0) invalid = false;
      syncCount();
    }

    function reset() {
      timestamps = [];
      invalid = false;
      input.value = "";
      lastKnownValue = "";
      input.setSelectionRange(0, 0);
      syncCount();
    }

    function removeRange(start, end) {
      if (end <= start) return;
      timestamps.splice(start, end - start);
    }

    input.addEventListener("keydown", (event) => {
      if (event.isComposing) {
        event.preventDefault();
        invalid = true;
        return;
      }

      if (event.repeat) {
        event.preventDefault();
        return;
      }

      if (event.ctrlKey || event.metaKey || event.altKey) {
        // Allow navigation/selection shortcuts, but block clipboard insertion.
        if (event.key.toLowerCase() === "v") event.preventDefault();
        if (event.key.toLowerCase() === "x") event.preventDefault();
        return;
      }

      if (["Shift", "Control", "Alt", "Meta", "CapsLock", "Tab", "Escape", "Enter"].includes(event.key)) {
        if (event.key === "Enter") event.preventDefault();
        return;
      }

      const start = input.selectionStart ?? input.value.length;
      const end = input.selectionEnd ?? start;

      if (event.key === "Backspace") {
        event.preventDefault();
        if (start !== end) {
          removeRange(start, end);
          setValueAndCaret(input.value.slice(0, start) + input.value.slice(end), start);
        } else if (start > 0) {
          removeRange(start - 1, start);
          setValueAndCaret(input.value.slice(0, start - 1) + input.value.slice(end), start - 1);
        }
        return;
      }

      if (event.key === "Delete") {
        event.preventDefault();
        if (start !== end) {
          removeRange(start, end);
          setValueAndCaret(input.value.slice(0, start) + input.value.slice(end), start);
        } else if (start < input.value.length) {
          removeRange(start, start + 1);
          setValueAndCaret(input.value.slice(0, start) + input.value.slice(start + 1), start);
        }
        return;
      }

      if (event.key.length === 1) {
        event.preventDefault();
        const nextValue = input.value.slice(0, start) + event.key + input.value.slice(end);
        const nextTimestamps = timestamps.slice();
        removeRange(start, end);
        timestamps.splice(start, 0, performance.now());
        setValueAndCaret(nextValue, start + event.key.length);
        if (nextTimestamps.length && timestamps.length !== input.value.length) {
          invalid = true;
        }
      }
      // Arrow/Home/End and selection keys retain native caret behavior.
    });

    input.addEventListener("input", () => {
      // Catch autofill, speech input, browser extensions, or unsupported edits.
      // Never silently pair a changed string with stale timing data.
      if (input.value !== lastKnownValue) {
        timestamps = [];
        lastKnownValue = input.value;
        invalid = input.value.length > 0;
        if (invalid) showToast("UNTRACKED INPUT DETECTED — CLEAR AND TYPE AGAIN.");
        syncCount();
      }
    });

    input.addEventListener("paste", event => event.preventDefault());
    input.addEventListener("drop", event => event.preventDefault());
    input.addEventListener("beforeinput", event => {
      if (event.inputType === "insertFromPaste" || event.inputType === "insertFromDrop" ||
          event.inputType === "insertReplacementText" || event.inputType === "insertFromYank") {
        event.preventDefault();
      }
    });

    input.addEventListener("select", () => {
      lastSelectionStart = input.selectionStart;
      lastSelectionEnd = input.selectionEnd;
    });

    function getSnapshot() {
      return {
        value: input.value,
        timestamps: timestamps.slice(),
        intervals: getIntervals(timestamps),
        invalid,
        selection: [lastSelectionStart, lastSelectionEnd]
      };
    }

    return { reset, getSnapshot, syncCount };
  }

  function renderEnrollmentProgress() {
    const count = enrollmentSamples.length;
    els.enrollCount.textContent = `${String(count).padStart(2, "0")} / 03`;
    els.enrollProgress.style.width = `${(count / 3) * 100}%`;
    [1, 2, 3].forEach(number => {
      $(`#session-${number}`).classList.toggle("done", number <= count);
    });
  }

  function setEnrollFeedback(message, state = "") {
    els.enrollFeedback.textContent = message;
    els.enrollFeedback.className = `capture-feedback ${state}`.trim();
  }

  function startEnrollment() {
    const phrase = els.phraseSetup.value;
    if (phrase.length < 2 || phrase.length > 40) {
      showToast("PASSPHRASE MUST CONTAIN 2–40 CHARACTERS.");
      els.phraseSetup.focus();
      return;
    }
    enrollmentPhrase = phrase;
    enrollmentSamples = [];
    enrollmentReady = true;
    enrollCapture.reset();
    els.enrollTarget.textContent = phrase;
    els.enrollInput.disabled = false;
    els.enrollInput.placeholder = "Type your passphrase here…";
    els.enrollState.textContent = "SESSION 01 / 03";
    els.submitEnroll.disabled = false;
    els.enrollInstruction.textContent = "Type the exact passphrase, then lock the session. Repeat three times.";
    renderEnrollmentProgress();
    setEnrollFeedback("CAPTURE ARMED. TYPE THE PASSPHRASE NATURALLY.", "");
    els.enrollInput.focus();
  }

  function submitEnrollmentSession() {
    if (!enrollmentReady) return;
    const snapshot = enrollCapture.getSnapshot();
    if (snapshot.invalid) {
      setEnrollFeedback("INVALID INPUT TIMELINE. CLEAR THE FIELD AND RETYPE.", "error");
      return;
    }
    if (snapshot.value !== enrollmentPhrase) {
      setEnrollFeedback("PHRASE MISMATCH. THE TEXT MUST MATCH THE SET PASSPHRASE EXACTLY.", "error");
      return;
    }
    if (snapshot.timestamps.length !== enrollmentPhrase.length || snapshot.intervals.length !== enrollmentPhrase.length - 1) {
      setEnrollFeedback("TIMING DATA INCOMPLETE. RETYPE THE FULL PHRASE.", "error");
      return;
    }
    enrollmentSamples.push(snapshot.intervals);
    renderEnrollmentProgress();

    if (enrollmentSamples.length < 3) {
      const next = enrollmentSamples.length + 1;
      els.enrollState.textContent = `SESSION 0${next} / 03`;
      setEnrollFeedback(`SESSION ${String(next - 1).padStart(2, "0")} ACCEPTED. PREPARE SESSION ${String(next).padStart(2, "0")}.`, "success");
      enrollCapture.reset();
      els.enrollInput.focus();
      return;
    }

    const averages = averageIntervals(enrollmentSamples);
    profile = {
      version: 1,
      phrase: enrollmentPhrase,
      averageIntervals: averages,
      enrollmentSamples: enrollmentSamples.map(sample => sample.slice()),
      sessions: 3,
      enrolledAt: new Date().toISOString()
    };
    safeWrite(PROFILE_KEY, profile);
    enrollmentReady = false;
    els.enrollInput.disabled = true;
    els.submitEnroll.disabled = true;
    els.enrollState.textContent = "PROFILE SAVED";
    els.enrollInstruction.textContent = "Enrollment complete. You can now verify your cadence.";
    setEnrollFeedback("ENROLLMENT COMPLETE. YOUR RHYTHM PROFILE HAS BEEN ESTABLISHED.", "success");
    updateProfileUI();
    showToast("CADENCE PROFILE SAVED TO THIS DEVICE.");
  }

  function normalize(values) {
    if (!values.length) return [];
    const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
    return values.map(value => mean > 0 ? value / mean : 0);
  }

  function scoreIntervals(expectedRaw, actualRaw, mode, tolerancePercent) {
    if (!expectedRaw.length || expectedRaw.length !== actualRaw.length) {
      return { score: 0, passed: false, deviations: [], errors: [], reason: "INTERVAL COUNT MISMATCH" };
    }

    const expected = mode === "normalized" ? normalize(expectedRaw) : expectedRaw;
    const actual = mode === "normalized" ? normalize(actualRaw) : actualRaw;
    const errors = [];
    const deviations = [];
    let totalScore = 0;
    let allWithinTolerance = true;

    for (let i = 0; i < expected.length; i++) {
      const denominator = Math.max(Math.abs(expected[i]), 1);
      const error = Math.abs(actual[i] - expected[i]) / denominator;
      const intervalScore = Math.max(0, 1 - error);
      const allowed = denominator * (tolerancePercent / 100);
      const deviation = Math.abs(actual[i] - expected[i]);
      const passed = deviation <= allowed;
      errors.push(error);
      deviations.push({ expected: expectedRaw[i], actual: actualRaw[i], deviation: Math.abs(actualRaw[i] - expectedRaw[i]), passed });
      totalScore += intervalScore;
      if (!passed) allWithinTolerance = false;
    }

    return {
      score: Number(((totalScore / expected.length) * 100).toFixed(2)),
      passed: allWithinTolerance,
      deviations,
      errors,
      reason: allWithinTolerance ? "ALL INTERVALS WITHIN TOLERANCE" : "ONE OR MORE INTERVALS OUTSIDE TOLERANCE"
    };
  }

  function setAuthResult(state, title, message, scoreText) {
    els.authResult.dataset.state = state;
    els.authResult.querySelector(".result-icon").textContent = state === "granted" ? "✓" : state === "denied" ? "×" : "—";
    els.authResult.querySelector("strong").textContent = title;
    els.authResult.querySelector("small").textContent = message;
    els.resultScore.textContent = scoreText;
  }

  function renderCadence(expected, actual, details) {
    if (!expected.length || !actual.length) {
      els.chart.innerHTML = '<div class="chart-empty"><span class="empty-cross">＋</span><strong>NO SIGNAL DATA</strong><small>Complete a verification attempt to map your intervals.</small></div>';
      return;
    }
    const maxValue = Math.max(...expected, ...actual, 1);
    els.chart.innerHTML = "";
    expected.forEach((value, index) => {
      const pair = document.createElement("div");
      pair.className = "bar-pair";
      const expectedBar = document.createElement("div");
      expectedBar.className = "bar expected";
      expectedBar.style.height = `${Math.max(2, (value / maxValue) * 100)}%`;
      expectedBar.title = `Expected: ${value.toFixed(1)} ms`;
      const actualBar = document.createElement("div");
      actualBar.className = `bar actual${details[index].passed ? "" : " fail"}`;
      actualBar.style.height = `${Math.max(2, (actual[index] / maxValue) * 100)}%`;
      actualBar.title = `Actual: ${actual[index].toFixed(1)} ms`;
      const label = document.createElement("small");
      label.textContent = String(index + 1).padStart(2, "0");
      pair.append(expectedBar, actualBar, label);
      els.chart.append(pair);
    });
  }

  function addHistory(result) {
    const item = {
      id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
      timestamp: new Date().toISOString(),
      score: result.score,
      granted: result.granted,
      reason: result.reason
    };
    history.unshift(item);
    history = history.slice(0, MAX_HISTORY);
    safeWrite(HISTORY_KEY, history);
    renderHistory();
  }

  function renderHistory() {
    if (!history.length) {
      els.historyList.innerHTML = '<div class="history-empty">NO ATTEMPTS RECORDED. YOUR LAST FIVE CHECKS WILL APPEAR HERE.</div>';
      return;
    }
    els.historyList.innerHTML = "";
    history.forEach((item, index) => {
      const row = document.createElement("div");
      row.className = "history-row";
      const date = new Date(item.timestamp);
      const dateText = Number.isNaN(date.getTime()) ? "UNKNOWN" : date.toLocaleString();
      row.innerHTML = `<span>#${String(history.length - index).padStart(2, "0")}</span><span></span><span class="history-score">${Number(item.score).toFixed(2)}%</span><span class="history-result ${item.granted ? "granted" : ""}">${item.granted ? "GRANTED" : "DENIED"}</span>`;
      row.children[1].textContent = dateText;
      els.historyList.append(row);
    });
  }

  function verifyAttempt() {
    if (!profile) {
      showToast("NO ENROLLED PROFILE FOUND.");
      return;
    }
    const snapshot = verifyCapture.getSnapshot();
    if (snapshot.invalid) {
      setAuthResult("denied", "ATTEMPT INVALID", "Untracked input detected. Clear and type again.", "0%");
      addHistory({ score: 0, granted: false, reason: "INVALID INPUT" });
      return;
    }
    if (snapshot.value !== profile.phrase) {
      setAuthResult("denied", "ACCESS DENIED", "Passphrase does not match the enrolled phrase.", "0%");
      els.metricSimilarity.innerHTML = '0<em>%</em>';
      els.metricDeviation.innerHTML = '—<em>ms</em>';
      els.metricIntervals.textContent = String(snapshot.intervals.length);
      els.chart.innerHTML = '<div class="chart-empty"><span class="empty-cross">×</span><strong>PHRASE MISMATCH</strong><small>Enter the exact enrolled phrase to compare cadence.</small></div>';
      addHistory({ score: 0, granted: false, reason: "PASSPHRASE MISMATCH" });
      return;
    }

    const expected = profile.averageIntervals;
    const actual = snapshot.intervals;
    const result = scoreIntervals(expected, actual, settings.mode, settings.tolerance);
    const granted = result.passed && snapshot.value === profile.phrase;
    const avgDeviation = result.deviations.length
      ? result.deviations.reduce((sum, item) => sum + item.deviation, 0) / result.deviations.length
      : 0;

    els.metricSimilarity.innerHTML = `${result.score.toFixed(2)}<em>%</em>`;
    els.metricDeviation.innerHTML = `${avgDeviation.toFixed(1)}<em>ms</em>`;
    els.metricIntervals.textContent = String(actual.length);
    renderCadence(expected, actual, result.deviations);

    if (granted) {
      setAuthResult("granted", "ACCESS GRANTED", "Passphrase and cadence satisfy the configured tolerance.", `${result.score.toFixed(2)}%`);
    } else {
      setAuthResult("denied", "ACCESS DENIED", result.reason, `${result.score.toFixed(2)}%`);
    }
    addHistory({ score: result.score, granted, reason: result.reason });
  }

  function updateProfileUI() {
    const enrolled = Boolean(profile);
    els.heroEnrollment.textContent = enrolled ? "PROFILE ACTIVE" : "NOT SET";
    els.profileStatus.textContent = enrolled ? "PROFILE ACTIVE / 03 SESSIONS" : "NO PROFILE FOUND";
    els.verifyTarget.textContent = enrolled ? profile.phrase : "PROFILE REQUIRED";
    els.verifyInput.disabled = !enrolled;
    els.verifyButton.disabled = !enrolled;
    els.verifyInput.placeholder = enrolled ? "Type your enrolled phrase…" : "Enroll a profile first…";
    if (!enrolled) {
      els.verifyInput.value = "";
      verifyCapture.reset();
    }
  }

  function loadSettings() {
    const stored = safeRead(SETTINGS_KEY, {});
    settings.tolerance = Number.isFinite(stored.tolerance) ? Math.min(100, Math.max(5, stored.tolerance)) : 30;
    settings.mode = stored.mode === "normalized" ? "normalized" : "strict";
    els.tolerance.value = settings.tolerance;
    els.toleranceValue.textContent = `${settings.tolerance}%`;
    document.querySelectorAll(".mode-button").forEach(button => {
      const active = button.dataset.mode === settings.mode;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    });
  }

  function saveSettings() {
    safeWrite(SETTINGS_KEY, settings);
  }

  const enrollCapture = makeCapture(els.enrollInput, (count) => {
    els.enrollInputCount.textContent = `${count} CHARACTER${count === 1 ? "" : "S"}`;
  });
  const verifyCapture = makeCapture(els.verifyInput, (count) => {
    els.verifyInputCount.textContent = `${count} CHARACTER${count === 1 ? "" : "S"}`;
  });

  els.beginEnrollment.addEventListener("click", startEnrollment);
  els.submitEnroll.addEventListener("click", submitEnrollmentSession);
  els.verifyButton.addEventListener("click", verifyAttempt);

  els.tolerance.addEventListener("input", () => {
    settings.tolerance = Number(els.tolerance.value);
    els.toleranceValue.textContent = `${settings.tolerance}%`;
    saveSettings();
  });

  document.querySelectorAll(".mode-button").forEach(button => {
    button.addEventListener("click", () => {
      settings.mode = button.dataset.mode;
      document.querySelectorAll(".mode-button").forEach(item => {
        const active = item === button;
        item.classList.toggle("active", active);
        item.setAttribute("aria-pressed", String(active));
      });
      saveSettings();
      showToast(`${settings.mode.toUpperCase()} COMPARISON MODE SELECTED.`);
    });
  });

  els.clearHistory.addEventListener("click", () => {
    history = [];
    safeWrite(HISTORY_KEY, history);
    renderHistory();
    showToast("ATTEMPT HISTORY CLEARED.");
  });

  function requestProfileDelete() {
    if (typeof els.dialog.showModal === "function") els.dialog.showModal();
    else if (window.confirm("Delete the local CadenceLock profile?")) deleteProfile();
  }
  function deleteProfile() {
    profile = null;
    enrollmentSamples = [];
    enrollmentPhrase = "";
    enrollmentReady = false;
    try { localStorage.removeItem(PROFILE_KEY); } catch (error) { console.warn(error); }
    enrollCapture.reset();
    verifyCapture.reset();
    els.enrollInput.disabled = true;
    els.submitEnroll.disabled = true;
    els.enrollTarget.textContent = "••••••••••••••••";
    els.enrollState.textContent = "STANDBY";
    els.enrollCount.textContent = "00 / 03";
    els.enrollProgress.style.width = "0%";
    [1,2,3].forEach(number => $(`#session-${number}`).classList.remove("done"));
    els.enrollInstruction.textContent = "Set a passphrase to activate the three-session capture sequence.";
    setEnrollFeedback("PROFILE REMOVED. CONFIGURE A NEW PASSPHRASE TO BEGIN.", "");
    setAuthResult("idle", "GATE LOCKED", "Complete an attempt to receive a decision.", "--%");
    els.metricSimilarity.innerHTML = '—<em>%</em>';
    els.metricDeviation.innerHTML = '—<em>ms</em>';
    els.metricIntervals.textContent = "—";
    renderCadence([], [], []);
    updateProfileUI();
    showToast("LOCAL PROFILE DELETED.");
  }
  els.resetTop.addEventListener("click", requestProfileDelete);
  $("#confirm-delete").addEventListener("click", (event) => {
    event.preventDefault();
    if (els.dialog.open) els.dialog.close();
    deleteProfile();
  });

  // Prevent accidental browser-level drag/drop text insertion into either capture field.
  [els.enrollInput, els.verifyInput].forEach(input => {
    input.addEventListener("dragover", event => event.preventDefault());
    input.addEventListener("drop", event => event.preventDefault());
    input.addEventListener("contextmenu", event => event.preventDefault());
  });

  function initialize() {
    loadSettings();
    const storedProfile = safeRead(PROFILE_KEY, null);
    if (storedProfile && storedProfile.version === 1 &&
        typeof storedProfile.phrase === "string" &&
        Array.isArray(storedProfile.averageIntervals) &&
        storedProfile.averageIntervals.length === storedProfile.phrase.length - 1 &&
        storedProfile.averageIntervals.every(Number.isFinite)) {
      profile = storedProfile;
    } else if (storedProfile) {
      try { localStorage.removeItem(PROFILE_KEY); } catch (_) {}
      showToast("INVALID SAVED PROFILE WAS DISCARDED.");
    }
    history = safeRead(HISTORY_KEY, []);
    if (!Array.isArray(history)) history = [];
    history = history.slice(0, MAX_HISTORY);
    updateProfileUI();
    renderHistory();
    renderEnrollmentProgress();
  }

  initialize();
})();
