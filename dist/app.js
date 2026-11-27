import { customers, normalize, indiaDate, nextDate, quantities, freshState, validState, controlIntent, parseCommand, parseQuantity, resolveCustomer, previewChanges, commitChanges } from './engine.js';

const $ = id => document.getElementById(id);
const storageKey = 'dabbabol.kitchen.v1';
let selectedDate = indiaDate();
let state = loadState();
let draft = null;
let transactionId = null;
let saving = false;
let recognition = null;
let conversationActive = false;
let recognizing = false;
let speaking = false;
let speechGeneration = 0;
let recognitionFailures = 0;

function storageWarning(message) {
  $('storage-warning').textContent = message;
  $('storage-warning').hidden = false;
}

function loadState() {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return freshState();
    const stored = JSON.parse(raw);
    if (!validState(stored)) throw new Error('Unrecognized saved order data');
    return stored;
  } catch {
    storageWarning('Saved data could not be read. Demo defaults are displayed. Reset the demo to start fresh, or preserve your existing browser data before continuing.');
    return freshState();
  }
}

function readForCommit() {
  const raw = localStorage.getItem(storageKey);
  if (!raw) return freshState();
  const current = JSON.parse(raw);
  if (!validState(current)) throw new Error('Saved data could not be read. Reset the demo before saving changes.');
  return current;
}

function displayDate(date) {
  return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }).format(new Date(date + 'T12:00:00+05:30'));
}

function customerName(id) {
  return customers.find(customer => customer.id === id)?.name || 'Customer';
}

function make(tag, className, text) {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
}

function speak(message) {
  $('assistant-text').textContent = message;
  speechGeneration += 1;
  const generation = speechGeneration;
  window.speechSynthesis?.cancel();
  speaking = false;
  if (!$('read-aloud').checked || !window.speechSynthesis) return;
  speaking = true;
  recognition?.abort();
  const utterance = new SpeechSynthesisUtterance(message);
  const hindiVoice = speechSynthesis.getVoices().find(voice => voice.lang.startsWith('hi'));
  if (hindiVoice) utterance.voice = hindiVoice;
  utterance.lang = hindiVoice ? 'hi-IN' : 'en-IN';
  utterance.rate = .94;
  const finished = () => {
    if (generation !== speechGeneration) return;
    speaking = false;
    if (conversationActive) startListening();
  };
  utterance.onend = finished;
  utterance.onerror = finished;
  speechSynthesis.speak(utterance);
}

function showChoices(items) {
  $('choices').replaceChildren();
  for (const item of items) {
    const button = make('button', '', item.label);
    button.type = 'button';
    button.addEventListener('click', () => handleInput(item.value));
    $('choices').append(button);
  }
}

function render() {
  const counts = quantities(state, selectedDate);
  $('total-count').textContent = Object.values(counts).reduce((sum, count) => sum + count, 0);
  $('date-label').textContent = displayDate(selectedDate);
  $('today-button').classList.toggle('active', selectedDate === indiaDate());
  $('tomorrow-button').classList.toggle('active', selectedDate === nextDate(indiaDate()));
  $('today-button').setAttribute('aria-pressed', String(selectedDate === indiaDate()));
  $('tomorrow-button').setAttribute('aria-pressed', String(selectedDate === nextDate(indiaDate())));
  $('customer-list').replaceChildren();
  for (const customer of customers) {
    const row = make('div', 'customer-row', '');
    row.append(make('span', 'avatar', customer.initials));
    const name = make('div', '', '');
    name.append(make('div', 'customer-name', customer.name));
    name.append(make('div', 'customer-note', `${customer.regular} regular ${customer.regular === 1 ? 'dabba' : 'dabbas'}`));
    row.append(name);
    row.append(make('span', `box-count${counts[customer.id] !== customer.regular ? ' changed' : ''}`, String(counts[customer.id])));
    $('customer-list').append(row);
  }
  $('save-status').textContent = state.days[selectedDate] ? 'Confirmed · saved on this device' : 'Regular lunch orders';
  const history = state.history.filter(entry => entry.date === selectedDate && Array.isArray(entry.changes));
  $('history-list').replaceChildren();
  if (!history.length) $('history-list').append(make('p', 'empty-history', 'Your confirmed changes will appear here.'));
  for (const entry of history.slice(0, 5)) {
    const row = make('div', 'history-entry', '');
    const time = new Date(entry.timestamp);
    row.append(make('time', '', Number.isNaN(time.getTime()) ? 'Saved' : time.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })));
    row.append(make('span', '', entry.changes.map(change => `${customerName(change.id)} · ${change.before} to ${change.after}`).join(' / ')));
    $('history-list').append(row);
  }
  $('preview').hidden = true;
  $('pending-label').hidden = !draft;
  if (!draft) return;
  const result = previewChanges(draft, state);
  if (result.error) return;
  $('pending-label').hidden = true;
  $('preview').hidden = false;
  $('preview-date').textContent = displayDate(draft.date);
  $('preview-changes').replaceChildren();
  for (const change of result.changes) {
    const row = make('div', 'preview-line', '');
    row.append(make('span', '', customerName(change.id)));
    const values = make('span', '', '');
    values.append(make('del', '', String(change.before)), make('strong', '', String(change.after)));
    row.append(values);
    $('preview-changes').append(row);
  }
  $('preview-total').textContent = `${result.total} dabbas in total · Lunch on ${displayDate(draft.date)}`;
}

function advanceDraft() {
  showChoices([]);
  const unknownName = draft.actions.find(action => !action.id);
  if (unknownName) {
    speak(`${unknownName.candidates.map(customerName).join(' ya ')}? Which customer?`);
    showChoices(unknownName.candidates.map(id => ({ label: customerName(id), value: customerName(id) })));
    render();
    return;
  }
  const missingQuantity = draft.actions.find(action => action.error);
  if (missingQuantity) {
    speak(`${customerName(missingQuantity.id)} ka kitna? Say “ek extra”, “ek kam”, or “sirf do dabbe”.`);
    showChoices([{ label: '+1 extra', value: 'ek extra' }, { label: '−1 dabba', value: 'ek kam' }, { label: 'Set to 2', value: 'sirf do dabbe' }]);
    render();
    return;
  }
  const result = previewChanges(draft, state);
  if (result.error) {
    speak(result.error + ' Please say the full name and corrected quantity.');
    render();
    return;
  }
  const summary = result.changes.map(change => `${customerName(change.id)}, ${change.before} se ${change.after} dabbe`).join('. ');
  speak(`${displayDate(draft.date)}, lunch. ${summary}. Pakka? Say haan to confirm, or rehne do.`);
  render();
}

function handleInput(rawInput) {
  if (saving) return;
  const input = rawInput.trim();
  if (!input) return;
  $('transcript-panel').hidden = false;
  $('transcript').textContent = input;
  const intent = controlIntent(input);
  if (intent === 'cancel') { cancelDraft(); return; }
  if (intent === 'confirm') { confirmDraft(); return; }
  if (draft) {
    const unresolved = draft.actions.find(action => !action.id);
    if (unresolved) {
      const id = resolveCustomer(input, unresolved.candidates);
      if (!id) { speak('Please choose one of the customer names shown below.'); return; }
      unresolved.id = id;
      advanceDraft();
      return;
    }
    const incomplete = draft.actions.find(action => action.error);
    if (incomplete) {
      const quantity = parseQuantity(normalize(input));
      if (quantity.error) { speak('Please include a number and the change. For example, ek extra or sirf do dabbe.'); return; }
      Object.assign(incomplete, quantity);
      delete incomplete.error;
      advanceDraft();
      return;
    }
  }
  const parsed = parseCommand(input, selectedDate);
  if (parsed.error) { speak(parsed.error); return; }
  if (draft && draft.date === parsed.date) {
    for (const action of parsed.actions) {
      const existing = draft.actions.findIndex(previous => previous.id && previous.id === action.id);
      if (existing >= 0) draft.actions[existing] = action;
      else draft.actions.push(action);
    }
  } else {
    draft = { ...parsed, revision: state.revision };
    transactionId = crypto.randomUUID();
  }
  selectedDate = parsed.date;
  advanceDraft();
}

async function withKitchenLock(task) {
  if (!navigator.locks) throw new Error('Safe saving requires a current browser on HTTPS or localhost. Please open this app in Chrome or Edge.');
  return navigator.locks.request('dabbabol-orders', task);
}

async function confirmDraft() {
  if (saving) return;
  if (!draft) { speak('There are no pending changes. Tell me a customer and their order change.'); return; }
  const result = previewChanges(draft, state);
  if (result.error) { advanceDraft(); return; }
  saving = true;
  $('confirm-button').disabled = true;
  try {
    await withKitchenLock(() => {
      const current = readForCommit();
      const updated = commitChanges(current, draft, transactionId);
      localStorage.setItem(storageKey, JSON.stringify(updated));
      state = updated;
    });
    const total = result.total;
    draft = null;
    transactionId = null;
    showChoices([]);
    stopListening();
    render();
    speak(`List badal gayi. Kul ${total} dabbe for ${displayDate(selectedDate)} lunch. Saved.`);
  } catch (error) {
    state = loadState();
    draft = null;
    showChoices([]);
    render();
    speak(`Could not save. ${error.message} Please enter the changes again.`);
  } finally {
    saving = false;
    $('confirm-button').disabled = false;
  }
}

function cancelDraft() {
  if (saving) return;
  draft = null;
  transactionId = null;
  showChoices([]);
  stopListening();
  render();
  speak('The pending changes were discarded. You can give another lunch order change.');
}

function setVoiceState(listening) {
  document.body.classList.toggle('listening', listening);
  $('mic-button').setAttribute('aria-pressed', String(listening));
  $('mic-button').setAttribute('aria-label', listening ? 'Stop microphone' : 'Start microphone');
  $('mic-status').textContent = listening ? 'Sun rahe hain… Listening' : 'What’s changed for lunch?';
}

function stopListening() {
  conversationActive = false;
  recognition?.abort();
  setVoiceState(false);
}

function startListening() {
  if (!recognition || recognizing || speaking || !conversationActive) return;
  try {
    recognition.start();
    recognizing = true;
    setVoiceState(true);
  } catch {
    stopListening();
    $('mic-caption').textContent = 'Microphone could not start. You can type or dictate with Wispr Flow below.';
  }
}

function initSpeech() {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    $('mic-caption').textContent = 'This browser has no speech recognition. Use Wispr Flow in the text field, or try Chrome.';
    return;
  }
  recognition = new SpeechRecognition();
  recognition.lang = 'hi-IN';
  recognition.interimResults = false;
  recognition.continuous = false;
  recognition.maxAlternatives = 1;
  recognition.onstart = () => { recognizing = true; setVoiceState(true); };
  recognition.onresult = event => {
    const result = event.results[event.results.length - 1][0];
    if (result.confidence > 0 && result.confidence < .55) {
      recognitionFailures += 1;
      speak('That was unclear. Please repeat the customer name and quantity, or use the choices below.');
      if (recognitionFailures >= 2) stopListening();
      return;
    }
    recognitionFailures = 0;
    handleInput(result.transcript);
  };
  recognition.onerror = event => {
    if (event.error === 'aborted') return;
    recognitionFailures += 1;
    if (event.error === 'no-speech' && recognitionFailures < 2) {
      $('mic-caption').textContent = 'I didn’t hear that. Try once more, or type below.';
      return;
    }
    stopListening();
    const denied = event.error === 'not-allowed' || event.error === 'service-not-allowed';
    $('mic-caption').textContent = denied ? 'Microphone permission is unavailable. Type or use Wispr Flow below.' : 'Speech recognition is unavailable. Type or use Wispr Flow below.';
  };
  recognition.onend = () => {
    recognizing = false;
    setVoiceState(false);
    if (conversationActive && !speaking) startListening();
  };
}

$('command-form').addEventListener('submit', event => {
  event.preventDefault();
  const text = $('command').value;
  $('command').value = '';
  handleInput(text);
});
$('mic-button').addEventListener('click', () => {
  if (!recognition) { $('command').focus(); return; }
  if (conversationActive) { stopListening(); return; }
  recognitionFailures = 0;
  conversationActive = true;
  speechGeneration += 1;
  window.speechSynthesis?.cancel();
  speaking = false;
  startListening();
});
$('read-aloud').addEventListener('change', () => {
  if (!$('read-aloud').checked) {
    speechGeneration += 1;
    window.speechSynthesis?.cancel();
    speaking = false;
    startListening();
  }
});
for (const button of document.querySelectorAll('[data-example]')) {
  button.addEventListener('click', () => {
    draft = null;
    showChoices([]);
    handleInput(button.dataset.example);
  });
}
$('confirm-button').addEventListener('click', confirmDraft);
$('cancel-button').addEventListener('click', cancelDraft);
for (const [id, getDate] of [['today-button', indiaDate], ['tomorrow-button', () => nextDate(indiaDate())]]) {
  $(id).addEventListener('click', () => {
    if (draft) { speak('Please confirm or discard the pending change before switching dates.'); return; }
    selectedDate = getDate();
    render();
  });
}
$('help-button').addEventListener('click', () => $('help-dialog').showModal());
$('close-help').addEventListener('click', () => $('help-dialog').close());
$('start-demo').addEventListener('click', () => {
  $('help-dialog').close();
  draft = null;
  handleInput('Aaj Meera ka ek dabba kam, Arjun ka ek extra');
});
$('print-button').addEventListener('click', () => window.print());
$('reset-button').addEventListener('click', () => $('reset-dialog').showModal());
$('cancel-reset').addEventListener('click', () => $('reset-dialog').close());
$('confirm-reset').addEventListener('click', async () => {
  try {
    await withKitchenLock(() => {
      const replacement = freshState();
      replacement.revision = Date.now();
      localStorage.setItem(storageKey, JSON.stringify(replacement));
      state = replacement;
    });
    draft = null;
    showChoices([]);
    stopListening();
    selectedDate = indiaDate();
    $('storage-warning').hidden = true;
    $('transcript-panel').hidden = true;
    render();
    $('reset-dialog').close();
    speak('Demo kitchen reset. Four dabbas, three customers.');
  } catch (error) { storageWarning(`Could not reset: ${error.message}`); }
});
window.addEventListener('storage', event => {
  if (event.key !== storageKey) return;
  state = loadState();
  if (draft) {
    draft = null;
    showChoices([]);
    speak('The packing list changed in another tab. Please enter your changes again.');
  }
  render();
});
window.addEventListener('pagehide', () => { stopListening(); window.speechSynthesis?.cancel(); });
initSpeech();
render();
