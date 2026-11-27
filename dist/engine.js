// The command interpreter is deliberately bounded and runs without an API key.
// All results are proposals. Only the UI's confirmation transaction persists them.
export const customers = [
  { id: 'meera-shah', name: 'Meera Shah', initials: 'MS', regular: 2, note: 'Shah family', aliases: ['meera shah', 'mira shah', 'मीरा शाह', 'मीरा शा', 'shah wali', 'शाह वाली', 'shah', 'शाह'], first: ['meera', 'mira', 'मीरा'] },
  { id: 'meera-rao', name: 'Meera Rao', initials: 'MR', regular: 1, note: 'Rao family', aliases: ['meera rao', 'mira rao', 'मीरा राव', 'rao wali', 'राव वाली', 'rao', 'राव'], first: ['meera', 'mira', 'मीरा'] },
  { id: 'arjun-das', name: 'Arjun Das', initials: 'AD', regular: 1, note: 'Arjun’s lunch', aliases: ['arjun das', 'अर्जुन दास', 'arjun', 'arjuna', 'अर्जुन'], first: ['arjun', 'अर्जुन'] }
];

const numberWords = {
  zero: 0, shunya: 0, 'शून्य': 0,
  one: 1, ek: 1, 'एक': 1,
  two: 2, do: 2, 'दो': 2,
  three: 3, teen: 3, 'तीन': 3,
  four: 4, chaar: 4, char: 4, 'चार': 4,
  five: 5, paanch: 5, panch: 5, 'पांच': 5, 'पाँच': 5,
  six: 6, chhe: 6, 'छह': 6,
  seven: 7, saat: 7, 'सात': 7,
  eight: 8, aath: 8, 'आठ': 8,
  nine: 9, nau: 9, 'नौ': 9,
  ten: 10, das: 10, 'दस': 10
};

export function normalize(text) {
  return text.toLowerCase().normalize('NFKC')
    .replace(/[०-९]/g, digit => String(digit.charCodeAt(0) - 0x0966))
    .replace(/[.,!?।;:]/g, ' ').replace(/\s+/g, ' ').trim();
}

function contains(text, phrase) {
  return (` ${text} `).includes(` ${phrase} `);
}

function hasAny(text, phrases) {
  return phrases.some(phrase => contains(text, phrase));
}

export function indiaDate(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

export function nextDate(date) {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + 1);
  return value.toISOString().slice(0, 10);
}

export function quantities(state, date) {
  return Object.fromEntries(customers.map(customer => [customer.id, state.days[date]?.[customer.id] ?? customer.regular]));
}

export function freshState() {
  return { version: 1, revision: 0, days: {}, history: [] };
}

export function validState(value) {
  if (!value || value.version !== 1 || !Number.isSafeInteger(value.revision) || value.revision < 0) return false;
  if (!value.days || typeof value.days !== 'object' || Array.isArray(value.days) || !Array.isArray(value.history)) return false;
  return Object.entries(value.days).every(([date, entries]) =>
    /^\d{4}-\d{2}-\d{2}$/.test(date) && entries && typeof entries === 'object' &&
    Object.entries(entries).every(([id, count]) => customers.some(customer => customer.id === id) && Number.isInteger(count) && count >= 0 && count <= 100));
}

export function controlIntent(input) {
  const text = normalize(input);
  if (['haan', 'han', 'हाँ', 'हां', 'yes', 'confirm', 'pakka', 'पक्का', 'yes confirm'].includes(text)) return 'confirm';
  if (['rehne do', 'रहने दो', 'cancel', 'no', 'nahi', 'नहीं', 'discard'].includes(text)) return 'cancel';
  return null;
}

// Find longest known names first, then bare first names. Span matching preserves
// mixed scripts and avoids treating short aliases as substrings of other words.
export function nameMentions(text) {
  const phrases = new Map();
  for (const customer of customers) {
    for (const phrase of [...customer.aliases, ...customer.first]) {
      const ids = phrases.get(phrase) || [];
      if (!ids.includes(customer.id)) ids.push(customer.id);
      phrases.set(phrase, ids);
    }
  }
  const matches = [];
  for (const [phrase, ids] of phrases) {
    let start = text.indexOf(phrase);
    while (start !== -1) {
      const end = start + phrase.length;
      if ((start === 0 || text[start - 1] === ' ') && (end === text.length || text[end] === ' ')) {
        matches.push({ start, end, ids, phrase });
      }
      start = text.indexOf(phrase, start + 1);
    }
  }
  matches.sort((a, b) => a.start - b.start || b.end - a.end);
  const selected = [];
  for (const match of matches) {
    if (!selected.some(previous => match.start < previous.end)) selected.push(match);
  }
  return selected;
}

export function parseQuantity(text) {
  text = normalize(text).replace(/ (aur|और|and|arre|अरे)$/, '');
  const tokens = normalize(text).split(' ');
  const numbers = tokens.flatMap(token => /^\d+$/.test(token) ? [Number(token)] : Object.hasOwn(numberWords, token) ? [numberWords[token]] : []);
  // Require an explicit quantity for changes. "Extra" on its own asks a question.
  if (numbers.length !== 1) return { error: 'quantity' };
  const amount = numbers[0];
  if (amount > 100) return { error: 'range' };
  if (hasAny(text, ['minus', 'kam', 'कम', 'less', 'fewer', 'remove', 'cancel', 'कैंसल'])) return { operation: 'subtract', amount };
  if (hasAny(text, ['extra', 'एक्स्ट्रा', 'अतिरिक्त', 'aur', 'और', 'more', 'add', 'plus', 'badhao', 'बढ़ाओ'])) return { operation: 'add', amount };
  if (hasAny(text, ['sirf', 'सिर्फ', 'only', 'total', 'कुल', 'kul', 'set', 'kar do', 'कर दो', 'dabba', 'dabbe', 'डब्बा', 'डब्बे', 'डिब्बे', 'boxes', 'box'])) return { operation: 'set', amount };
  return { error: 'quantity' };
}

export function parseCommand(input, selectedDate, today = indiaDate()) {
  const text = normalize(input);
  if (hasAny(text, ['dinner', 'breakfast', 'raat', 'रात', 'नाश्ता', 'everyday', 'daily', 'roz', 'रोज', 'yesterday', 'कल था', 'parson', 'परसों'])) {
    return { error: 'This prototype handles one lunch date at a time. Choose the date, then say the lunch changes.' };
  }
  const todaySpoken = hasAny(text, ['today', 'aaj', 'आज']);
  const tomorrowSpoken = hasAny(text, ['tomorrow', 'kal', 'कल']);
  if (todaySpoken && tomorrowSpoken) return { error: 'Please give changes for one date at a time.' };
  const date = todaySpoken ? today : tomorrowSpoken ? nextDate(today) : selectedDate;
  const mentions = nameMentions(text);
  if (!mentions.length) return { error: 'I could not match a customer. Try Meera Shah, Meera Rao or Arjun Das.' };
  const prefix = text.slice(0, mentions[0].start).trim();
  // Unknown leading clauses must not disappear when a later name is recognized.
  if (prefix && /\d|extra|kam|cancel|एक|दो|कम/.test(prefix)) return { error: 'One customer was unclear. Please give the full customer name before each change.' };
  const actions = [];
  for (let index = 0; index < mentions.length; index++) {
    const mention = mentions[index];
    const tail = text.slice(mention.end, mentions[index + 1]?.start ?? text.length);
    const allowed = new Set(['ka','ke','ki','ko','aaj','kal','lunch','mein','me','for','today','tomorrow','please','plz','dabba','dabbe','dabbas','box','boxes','order','kam','minus','less','fewer','remove','cancel','extra','aur','more','add','plus','badhao','sirf','only','total','kul','set','kar','do','and','arre','actually','no','nahi','का','के','की','को','आज','कल','लंच','में','डब्बा','डब्बे','डिब्बा','डिब्बे','कम','कैंसल','एक्स्ट्रा','अतिरिक्त','और','बढ़ाओ','सिर्फ','कुल','कर','अरे','नहीं', ...Object.keys(numberWords)]);
    if (tail.trim().split(' ').some(token => token && !/^\d+$/.test(token) && !allowed.has(token))) {
      return { error: 'Part of that change was unclear. Please use a full customer name followed by a quantity, such as “Arjun ka ek extra”.' };
    }
    const quantity = parseQuantity(tail);
    const action = { ...quantity, candidates: mention.ids, id: mention.ids.length === 1 ? mention.ids[0] : null, heard: mention.phrase };
    // A repeated name within one utterance is a self-correction, not a second edit.
    const previous = actions.findIndex(item => item.candidates.join() === action.candidates.join());
    if (previous >= 0) actions[previous] = action;
    else actions.push(action);
  }
  return { date, actions, transcript: input };
}

export function resolveCustomer(answer, candidates) {
  const matches = nameMentions(normalize(answer)).flatMap(mention => mention.ids);
  const ids = [...new Set(matches.filter(id => candidates.includes(id)))];
  return ids.length === 1 ? ids[0] : null;
}

export function previewChanges(draft, state) {
  const base = quantities(state, draft.date);
  const changes = [];
  for (const action of draft.actions) {
    if (!action.id || action.error || !action.operation) return { error: 'Clarify every customer and quantity first.' };
    const before = base[action.id];
    const after = action.operation === 'add' ? before + action.amount : action.operation === 'subtract' ? before - action.amount : action.amount;
    if (after < 0 || after > 100) return { error: `${customers.find(customer => customer.id === action.id).name} would have ${after} boxes. Choose a final quantity between 0 and 100.` };
    const existing = changes.findIndex(change => change.id === action.id);
    const change = { id: action.id, before, after };
    if (existing >= 0) changes[existing] = change;
    else changes.push(change);
  }
  return { changes, total: Object.values(base).reduce((sum, count) => sum + count, 0) + changes.reduce((sum, change) => sum + change.after - change.before, 0) };
}

export function commitChanges(state, draft, transactionId, timestamp = new Date().toISOString()) {
  if (state.history.some(entry => entry.id === transactionId)) return state;
  if (state.revision !== draft.revision) throw new Error('The list changed in another tab. Please review your order changes again.');
  const result = previewChanges(draft, state);
  if (result.error) throw new Error(result.error);
  const updated = structuredClone(state);
  updated.days[draft.date] = { ...quantities(state, draft.date), ...Object.fromEntries(result.changes.map(change => [change.id, change.after])) };
  updated.revision += 1;
  updated.history.unshift({ id: transactionId, date: draft.date, timestamp, changes: result.changes });
  updated.history = updated.history.slice(0, 50);
  return updated;
}
