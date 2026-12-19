# CadenceLock (Lite) — Keystroke Rhythm Authenticator

A client-side keystroke dynamics demo built with **HTML5, CSS3 and Vanilla JavaScript**. CadenceLock enrolls a phrase over three successful typing sessions, calculates an average inter-key interval profile, and compares later attempts against that profile.

> **Security notice:** This is an educational frontend demonstration, not production-grade biometric authentication. The profile is stored in browser `localStorage`, can be inspected or modified by the device owner, and timing varies with keyboard hardware, browser scheduling, fatigue and typing conditions. Do not use a real password.

## Features

- Three-session enrollment using a custom passphrase.
- High-resolution timing with `performance.now()`.
- Ignores held-key repeats and modifier keys.
- Backspace and Delete update the text and timestamp array together.
- Blocks paste, cut, drop and unsupported text insertion.
- Strict millisecond and normalized rhythm comparison modes.
- Configurable interval tolerance (5%–100%).
- Expected-versus-actual cadence bars using native HTML/CSS.
- Numeric similarity score and access decision.
- Last five verification attempts stored locally.
- Profile deletion and responsive, keyboard-accessible interface.

## Tech stack

- HTML5 semantic structure
- CSS3 custom properties, responsive layout and native transitions
- Vanilla JavaScript ES6+
- Browser APIs: Keyboard Events, `performance.now()`, `localStorage`, `dialog`

No JavaScript framework or charting library is used. The project uses system font stacks and does not require external font or JavaScript requests.

## Project structure

```text
cadencelock/
├── index.html
├── css/
│   └── style.css
├── js/
│   └── app.js
└── README.md
```

## Run locally

1. Download or clone this repository.
2. Open `index.html` in a modern browser, or serve the folder using a local static server.
3. Set a passphrase of 2–40 characters.
4. Type it correctly three times, locking each session.
5. Type it again in the Verify section and select a tolerance/mode.

No build step or package installation is required.

## How timing capture works

`makeCapture(input, onUpdate)` creates an isolated capture controller for each typing field. It listens for `keydown` and uses `performance.now()` for each accepted printable character. A single character insertion creates one timestamp. Modifier keys do not create timestamps, and repeated keydown events are prevented.

The implementation handles Backspace and Delete directly: it edits the field value and removes the same character positions from the timestamp array. This keeps the timestamp sequence aligned with the current text. Selection replacement removes the selected timestamps before inserting the new character timestamp. Paste, cut, drag/drop and unsupported replacement input are blocked. If an untracked browser input change is detected, the attempt is marked invalid rather than being scored with stale timing data.

`getIntervals(timestamps)` calculates adjacent timestamp differences:

```js
function getIntervals(timestamps) {
  const deltas = [];
  for (let i = 1; i < timestamps.length; i++) {
    deltas.push(Number((timestamps[i] - timestamps[i - 1]).toFixed(3)));
  }
  return deltas;
}
```

## Similarity algorithm

In Strict Millisecond Mode, each expected interval is compared with the corresponding actual interval:

```text
relativeError = abs(actual - expected) / max(abs(expected), 1)
intervalScore = max(0, 1 - relativeError)
overallSimilarity = average(intervalScore) * 100
```

The score is rounded to two decimal places. An interval passes the tolerance check when:

```text
abs(actual - expected) <= max(abs(expected), 1) * tolerance
```

The overall attempt is granted only when the phrase matches, interval counts match, and **every interval** is within tolerance. A high average similarity cannot override a failed interval or incorrect phrase.

### Example

If the expected gap is 200 ms and the actual gap is 300 ms:

- Absolute difference = 100 ms
- Relative error = 100 / 200 = 0.5
- Interval similarity = (1 − 0.5) × 100 = **50%**

At 30% tolerance, the allowed difference is 60 ms, so this interval fails. At 60% tolerance, the allowed difference is 120 ms, so the interval passes. The similarity remains 50%; tolerance changes the pass/fail boundary, not the similarity formula.

### Normalized Rhythm Mode

Normalized mode divides each interval by the mean interval of its attempt/profile before comparing the relative pattern. It reduces sensitivity to overall typing speed while retaining the same similarity and tolerance logic on normalized values.

## Storage

The application stores the following keys in browser `localStorage`:

- `cadencelock.profile.v1` — passphrase, average intervals, three samples and enrollment metadata.
- `cadencelock.settings.v1` — tolerance and comparison mode.
- `cadencelock.history.v1` — most recent five verification attempts.

Deleting the profile does not automatically clear the attempt history. The history can be cleared separately.

## README challenge questions

### Question 01

If five characters are typed, two are deleted with Backspace, and Shift is held to type a capital letter, `makeCapture()` handles the sequence. Backspace removes the timestamp at the same character index as the deleted character. Shift is ignored as a modifier; the following printable key creates one timestamp. `event.repeat` is prevented for held printable keys. The relevant implementation is in the `keydown` listener inside `makeCapture()` in `js/app.js`.

### Question 02

For an expected interval of 200 ms and an actual interval of 300 ms, the interval score is **50%**. At 30% tolerance, the allowed difference is 60 ms and the interval fails. At 60% tolerance, the allowed difference is 120 ms and it passes. The score itself remains 50%. See `scoreIntervals()` in `js/app.js`.

## Screenshots

Add actual screenshots after running the application:

```text
docs/
├── overview.png
├── enrollment.png
└── verification.png
```

Then embed them here, for example:

```md
![CadenceLock overview](docs/overview.png)
```

## Deployment

This is a static website and can be deployed directly:

### GitHub Pages
1. Push the project to a public GitHub repository.
2. Open **Settings → Pages**.
3. Select the `main` branch and `/ (root)` folder.
4. Save and wait for the deployment URL.

### Vercel
1. Import the GitHub repository into Vercel.
2. Select the project root.
3. Keep the framework preset as **Other**.
4. Leave build command empty and output directory as `.`.
5. Deploy.

### Netlify
1. Import the GitHub repository.
2. Set build command to empty.
3. Set publish directory to `.`.
4. Deploy.

## Limitations

- This is a client-side prototype, not a secure identity system.
- LocalStorage is not tamper-proof and is not encrypted.
- A user can inspect or edit their local profile.
- Keystroke timing is affected by keyboard, browser, operating system and user conditions.
- The app does not provide server-side identity, liveness checks or anti-replay protection.
