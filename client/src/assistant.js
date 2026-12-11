// The PayWise assistant answers questions about your own transactions.
// Retrieval: work out what is being asked (period, category, person, sent or received) and pull
// out the matching transactions. Generation: write the answer using only those transactions.
// Everything runs on this device; nothing is sent anywhere, and every number comes from your records.
import { describeTransaction, formatMoney, limitState } from './utils';
import { payeeHabits } from './insights';

const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const monthStart = (d, offset = 0) => new Date(d.getFullYear(), d.getMonth() + offset, 1);
const cents = (n) => Math.round(n * 100);
const sumOf = (list) => list.reduce((total, t) => total + cents(t.amount), 0) / 100;
const round2 = (n) => Math.round(n * 100) / 100;
const plural = (n, noun) => `${n} ${noun}${n === 1 ? '' : 's'}`;
const shortDate = (value) => new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const word = (name) => new RegExp(`\\b${escape(name.toLowerCase())}\\b`);
const capital = (s) => s.replace(/^./, (c) => c.toUpperCase());
const sentence = (label) => (label.startsWith('the ') ? `Over ${label}` : capital(label));
const byNewest = (a, b) => new Date(b.timestamp) - new Date(a.timestamp);

// ---------- understanding the question ----------

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const ABBREVIATIONS = { jan: 0, feb: 1, mar: 2, apr: 3, jun: 5, jul: 6, aug: 7, sep: 8, sept: 8, oct: 9, nov: 10, dec: 11 };
const NUMBERS = { a: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };

const tomorrowOf = (now) => addDays(startOfDay(now), 1);
const thisMonth = (now) => ({ from: monthStart(now), to: tomorrowOf(now), label: 'this month', kind: 'monthToDate' });
const thisWeek = (now) => ({ from: addDays(startOfDay(now), -((now.getDay() + 6) % 7)), to: tomorrowOf(now), label: 'this week', kind: 'weekToDate' });
const allTime = (now) => ({ from: new Date(0), to: tomorrowOf(now), label: 'in total', kind: 'all' });

const parsePeriod = (q, now) => {
  const today = startOfDay(now);
  const tomorrow = tomorrowOf(now);
  const monday = thisWeek(now).from;
  let m;

  if (/\btoday\b/.test(q)) return { from: today, to: tomorrow, label: 'today', kind: 'span' };
  if (/\byesterday\b/.test(q)) return { from: addDays(today, -1), to: today, label: 'yesterday', kind: 'span' };

  if ((m = q.match(/\b(?:last|past|previous)\s+(\d+|a|one|two|three|four|five|six|seven|eight|nine|ten)\s+(day|week|month)s?\b/))) {
    const n = NUMBERS[m[1]] || Number(m[1]);
    if (n >= 1 && n <= 36) {
      const unit = m[2];
      const from = unit === 'month' ? monthStart(now, -(n - 1)) : addDays(today, -(n * (unit === 'week' ? 7 : 1) - 1));
      return { from, to: tomorrow, label: `the last ${plural(n, unit)}`, kind: 'span' };
    }
  }
  if (/\b(last|previous) week\b/.test(q)) return { from: addDays(monday, -7), to: monday, label: 'last week', kind: 'week' };
  if (/\bthis week\b/.test(q)) return thisWeek(now);
  if (/\b(last|previous) month\b/.test(q)) return { from: monthStart(now, -1), to: monthStart(now), label: 'last month', kind: 'month' };
  if (/\b(this|current) month\b|\bmonth so far\b/.test(q)) return thisMonth(now);
  if (/\b(last|previous) year\b/.test(q)) {
    return { from: new Date(now.getFullYear() - 1, 0, 1), to: new Date(now.getFullYear(), 0, 1), label: 'last year', kind: 'year' };
  }
  if (/\bthis year\b/.test(q)) return { from: new Date(now.getFullYear(), 0, 1), to: tomorrow, label: 'this year', kind: 'span' };

  const names = `${MONTHS.join('|')}|${Object.keys(ABBREVIATIONS).join('|')}`;
  m = q.match(new RegExp(`\\b(in|of|for|during|on)?\\s*\\b(${names})\\b(?:\\s+(20\\d\\d))?`));
  if (m && (m[2] !== 'may' || m[1])) {
    const index = MONTHS.includes(m[2]) ? MONTHS.indexOf(m[2]) : ABBREVIATIONS[m[2]];
    const year = m[3] ? Number(m[3]) : index <= now.getMonth() ? now.getFullYear() : now.getFullYear() - 1;
    if (year === now.getFullYear() && index === now.getMonth()) return thisMonth(now);
    const from = new Date(year, index, 1);
    return { from, to: new Date(year, index + 1, 1), label: `in ${from.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}`, kind: 'month' };
  }
  if (/\b(all time|ever|overall|altogether|in total|so far|since the (start|beginning))\b/.test(q)) return allTime(now);
  return null;
};

// the stretch of time to compare a period with, matched like for like
const previousPeriod = (period, now) => {
  const { from, to, kind } = period;
  if (kind === 'all') return null;
  if (kind === 'monthToDate') {
    const start = monthStart(from, -1);
    const end = new Date(start.getFullYear(), start.getMonth(), 1 + now.getDate());
    return { from: start, to: end < from ? end : from, label: 'the same days last month' };
  }
  if (kind === 'weekToDate') {
    const start = addDays(from, -7);
    const end = new Date(start.getTime() + (to - from));
    return { from: start, to: end < from ? end : from, label: 'the same days last week' };
  }
  if (kind === 'month') return { from: monthStart(from, -1), to: from, label: 'the month before' };
  if (kind === 'week') return { from: addDays(from, -7), to: from, label: 'the week before' };
  if (kind === 'year') return { from: new Date(from.getFullYear() - 1, 0, 1), to: from, label: 'the year before' };
  return { from: new Date(from - (to - from)), to: from, label: 'the period before' };
};

const SYNONYMS = {
  food: ['eat', 'eating', 'restaurant', 'restaurants', 'lunch', 'dinner', 'breakfast', 'snack', 'snacks', 'cafe', 'meal', 'meals'],
  groceries: ['grocery', 'vegetables', 'veggies', 'supermarket'],
  shopping: ['shop', 'shops', 'clothes', 'clothing'],
};

const findCategory = (q, categories) => {
  let best = null;
  categories.forEach((category) => {
    const name = category.name.toLowerCase();
    let at = -1;
    [name, ...(SYNONYMS[name] || [])].forEach((form) => {
      const hit = word(form).exec(q);
      if (hit && (at === -1 || hit.index < at)) at = hit.index;
    });
    // "other" is an everyday word, so it only counts in "on other" or "in the other category"
    if (name === 'other') at = /\b(on|in|under) (the )?(other|others)\b/.test(q) ? q.search(/\b(other|others)\b/) : -1;
    if (at !== -1 && (!best || at < best.at)) best = { name: category.name, at };
  });
  return best?.name || '';
};

const STOP = new Set(['the', 'and', 'for', 'from', 'pay', 'paid', 'send', 'sent', 'how', 'much', 'did', 'was', 'you', 'who', 'all', 'last', 'this', 'month', 'week', 'food', 'rent', 'shopping', 'groceries', 'other', ...MONTHS]);

const peopleFrom = (transactions, userId) => {
  const people = new Map();
  transactions.forEach((t) => {
    const { name, upiId } = describeTransaction(t, userId);
    if (upiId && !people.has(upiId)) people.set(upiId, { name, upiId });
  });
  return [...people.values()];
};

const nameWords = (person) => person.name.toLowerCase().split(/\s+/).filter((w) => w.length >= 3 && !STOP.has(w));

const findPerson = (q, people) => {
  let top = 0;
  let found = [];
  people.forEach((person) => {
    let score = 0;
    if (q.includes(person.upiId.toLowerCase()) || word(person.name).test(q)) score = 3;
    else if (nameWords(person).some((w) => word(w).test(q))) score = 1;
    if (score > top) { top = score; found = []; }
    if (score && score === top) found.push(person);
  });
  if (found.length > 1) return { ambiguous: found };
  return found.length ? { person: found[0] } : null;
};

const GIVES = 'sent|send|sends|paid|pay|pays|gave|give|gives|transferred';

// "from Ravi" / "Ravi sent me" mean money came in; "to Ravi" means it went out
const relation = (q, person) => {
  const who = [person.upiId.toLowerCase(), person.name.toLowerCase(), ...nameWords(person)].map(escape).join('|');
  if (new RegExp(`\\b(from|by)\\s+(${who})`).test(q) || new RegExp(`\\b(${who})\\s+(${GIVES})\\b`).test(q)) return 'received';
  if (new RegExp(`\\b(to|for)\\s+(${who})`).test(q)) return 'sent';
  return '';
};

const INTENTS = [
  ['setlimit', /^(set|change|update|make|put|remove|clear|delete)\b.*\b(limit|budget)\b/],
  ['pay', /^(pay|send|transfer)\b/],
  ['greeting', /^(hi+|hello|hey+|namaste|good (morning|afternoon|evening))\b[\s!.,]*$/],
  ['thanks', /^(thanks|thank you|thankyou|ok|okay|great|nice|cool)\b[\s!.,]*$/],
  ['help', /\b(help|what can you (do|answer)|how (do|can) (i|you) (use|ask))\b/],
  ['balance', /\bbalance\b|how much (money )?do i have|\bmoney left\b/],
  ['limits', /\b(limits?|budgets?|overspen\w*)\b/],
  ['forecast', /month.?end|end of (the )?month|projected|forecast|on track|will i spend|going to spend/],
  ['compare', /\b(compare|compared|versus|vs\.?|than last|difference|how does)\b/],
  ['summary', /\b(summary|overview|summari[sz]e|how am i doing|insights?)\b/],
  ['top', /\b(biggest|largest|highest|most|top|maximum|max|costliest|expensive)\b/],
  ['people', /\b(who|whom|which person|people|payees?)\b/],
  ['breakdown', /\b(where|break ?down|by category|each category|categories|category wise|split)\b/],
  ['average', /\b(average|avg|mean|per day|daily|per payment)\b/],
  ['count', /\b(how many|number of|count)\b/],
  ['list', /\b(show|list|recent|latest|history|last \d+ (transactions?|payments?)|last (transaction|payment))\b/],
  ['total', /\b(how much|total|spen[dt]|spending|paid|received|sum|cost|got|earn\w*|expenses?)\b/],
];

const detectIntent = (q) => (INTENTS.find(([, pattern]) => pattern.test(q)) || [])[0] || '';

// ---------- retrieval ----------

export const retrieve = (transactions, userId, { from, to, direction = 'any', category = '', person = null }) =>
  transactions
    .filter((t) => {
      const when = new Date(t.timestamp);
      if (when < from || when >= to) return false;
      const { sent, upiId } = describeTransaction(t, userId);
      if (direction === 'sent' && !sent) return false;
      if (direction === 'received' && sent) return false;
      if (category && t.category.toLowerCase() !== category.toLowerCase()) return false;
      if (person && upiId !== person.upiId) return false;
      return true;
    })
    .sort(byNewest);

const groupBy = (list, keyOf) => {
  const groups = new Map();
  list.forEach((t) => {
    const key = keyOf(t);
    const group = groups.get(key.id) || { ...key, amount: 0, items: [] };
    group.amount = (cents(group.amount) + cents(t.amount)) / 100;
    group.items.push(t);
    groups.set(key.id, group);
  });
  return [...groups.values()].sort((a, b) => b.amount - a.amount);
};

const personOf = (userId) => (t) => {
  const { name, upiId } = describeTransaction(t, userId);
  return { id: upiId || name, label: name };
};

// ---------- writing the answer ----------

const FOLLOW_UPS = {
  total: ['Break it down by category', 'Compare with last month'],
  count: ['How much was that in total?', 'Show the latest ones'],
  list: ['Where did my money go?', 'My biggest payment'],
  breakdown: ['Who did I pay the most?', 'Compare with last month'],
  people: ['Where did my money go?', 'How much did I receive?'],
  largest: ['Where did my money go?', 'Show my latest payments'],
  average: ['Month-end estimate', 'Where did my money go?'],
  compare: ['Where did my money go?', 'Am I within my limits?'],
  forecast: ['Am I within my limits?', 'Where did my money go?'],
  limits: ['Where did my money go?', 'Month-end estimate'],
  summary: ['Where did my money go?', 'Compare with last month'],
  balance: ['How much did I spend this month?', 'Show my latest payments'],
  empty: ['Give me a summary', 'Where did my money go?'],
};

export const SUGGESTIONS = ['Give me a summary', 'How much did I spend this month?', 'Where did my money go?', 'Who did I pay the most?', 'Am I within my limits?', 'Compare with last month'];

const reply = (text, extra = {}) => ({ text, lines: [], sources: [], count: 0, followUps: FOLLOW_UPS.empty, memory: null, ...extra });

const HELP = [
  'I can answer questions about your own payments, for example:',
  '• How much did I spend on food last month?',
  '• Where did my money go this month?',
  '• Who did I pay the most?',
  '• How much did I pay Ravi?',
  '• What was my biggest payment in November?',
  '• Compare this month with last month',
  '• Am I within my limits?',
  '• Pay Ravi 500 for food (I open the payment, you confirm it)',
  '• Set food limit to 3000',
].join('\n');

// "500", "1,500", "2k"
const parseAmount = (text) => {
  const m = text.replace(/(\d),(\d{3})/g, '$1$2').match(/(\d+(?:\.\d+)?)\s*(k|thousand)?\b/);
  if (!m) return null;
  const value = Number(m[1]) * (m[2] ? 1000 : 1);
  return Number.isFinite(value) ? value : null;
};

const toLines = (groups, total, limit = 7) => {
  const shown = groups.slice(0, limit).map((g) => ({ label: g.label, amount: g.amount, share: total ? g.amount / total : 0 }));
  const rest = groups.slice(limit);
  if (rest.length) {
    const amount = sumOf(rest.flatMap((g) => g.items));
    shown.push({ label: `${rest.length} more`, amount, share: total ? amount / total : 0 });
  }
  return shown;
};

export const answerQuestion = (question, data, previous = null) => {
  const { transactions, userId, categories = [], balance = 0 } = data;
  const now = data.now || new Date();
  const q = question.toLowerCase().replace(/[₹?!]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!q) return null;
  const money = formatMoney;

  const personMatch = findPerson(q, peopleFrom(transactions, userId));
  if (personMatch?.ambiguous) {
    return reply(`More than one person matches: ${personMatch.ambiguous.map((p) => `${p.name} (${p.upiId})`).join(', ')}. Use the full name or UPI ID so I pick the right one.`);
  }
  const person = personMatch?.person || null;
  const category = findCategory(q, categories);
  let period = parsePeriod(q, now);

  let intent = detectIntent(q);
  let carried = null;
  if (!intent && (period || category || person)) {
    if (previous) { intent = previous.intent; carried = previous.filters; } else intent = 'total';
  }
  if (!intent) return reply(`I didn't catch that. ${HELP}`, { followUps: SUGGESTIONS.slice(0, 3) });

  // "compare with last month" means this month against last month
  if (intent === 'compare') {
    const unit = (q.match(/\blast (week|month|year)\b/) || [])[1];
    if (unit) period = parsePeriod(q.replace(/\blast (week|month|year)\b/, ''), now) || parsePeriod(`this ${unit}`, now);
  }

  // sent or received
  let direction = '';
  if (person) direction = relation(q, person);
  if (!direction) {
    if (new RegExp(`\\b(${GIVES}) me\\b`).test(q)) direction = 'received';
    else {
      const received = /\b(receiv\w*|got|earn\w*|income|credited|incoming)\b/.test(q);
      const spent = /\b(spen[dt]|spending|paid|pay|paying|payments?|sent|send|sending|gave|expenses?|outgoing|cost)\b/.test(q);
      direction = received && !spent ? 'received' : spent && !received ? 'sent' : '';
    }
  }

  const filters = {
    period: period || carried?.period || null,
    direction: direction || carried?.direction || '',
    category: category || carried?.category || '',
    person: person || carried?.person || null,
  };
  const chosen = filters.period || (filters.person ? allTime(now) : thisMonth(now));
  const remember = (kind) => ({ intent: kind, filters });

  const pull = (dir, over = {}) =>
    retrieve(transactions, userId, { from: chosen.from, to: chosen.to, direction: dir, category: filters.category, person: filters.person, ...over });
  const about = (dir, withPeriod = true) => [
    filters.category && (dir === 'received' ? `in ${filters.category}` : `on ${filters.category}`),
    filters.person && (dir === 'received' ? `from ${filters.person.name}` : `to ${filters.person.name}`),
    withPeriod && chosen.label,
  ].filter(Boolean).join(' ');
  const none = (dir, noun = 'payments') =>
    reply(`I couldn't find any ${dir === 'received' ? 'money received' : dir === 'sent' ? noun : 'transactions'} ${about(dir)}.`, { memory: remember(intent) });

  switch (intent) {
    case 'greeting':
      return reply('Hi! Ask me about your spending, for example "Where did my money go this month?"', { followUps: SUGGESTIONS.slice(0, 3) });
    case 'thanks':
      return reply("You're welcome! Ask me anything else about your money.", { followUps: SUGGESTIONS.slice(0, 3) });
    case 'help':
      return reply(HELP, { followUps: SUGGESTIONS.slice(0, 3) });

    case 'pay': {
      if (!person) return reply('Tell me who to pay, for example "Pay Ravi 500 for food". I can do this for people you have paid before. For someone new, use Pay.', { followUps: SUGGESTIONS.slice(0, 3) });
      const amount = parseAmount(q.split(person.upiId.toLowerCase()).join(' '));
      if (amount !== null && (amount <= 0 || round2(amount) !== amount)) return reply('The amount must be more than zero, with at most 2 decimal places.');
      if (amount !== null && amount > balance) return reply(`That's more than your balance of ${money(balance)}.`);
      const chosenCategory = category || payeeHabits(transactions, userId, person.upiId)?.category || '';
      const text = `Ready to pay ${person.name}${amount !== null ? ` ${money(amount)}` : ''}${chosenCategory ? ` for ${chosenCategory}` : ''}. I'll open the payment so you can check it, then confirm with your password.`;
      return reply(text, { action: { type: 'pay', label: 'Open payment', recipient: person.upiId, amount: amount !== null ? String(amount) : '', category: chosenCategory || undefined }, followUps: [] });
    }

    case 'setlimit': {
      if (!category) return reply('Which category? For example "Set food limit to 3000" or "Remove food limit".', { followUps: [] });
      if (/^(remove|clear|delete)/.test(q)) {
        const current = categories.find((c) => c.name === category);
        if (!(current?.limit > 0)) return reply(`You don't have a limit set for ${category}.`, { followUps: FOLLOW_UPS.limits });
        return reply(`Remove your ${money(current.limit)} monthly limit for ${category}?`, { action: { type: 'limit', label: `Remove ${category} limit`, category, amount: 0 }, followUps: [] });
      }
      const amount = parseAmount(q);
      if (amount === null || amount <= 0) return reply(`How much a month? For example "Set ${category.toLowerCase()} limit to 3000".`, { followUps: [] });
      return reply(`Set a monthly limit of ${money(amount)} for ${category}? I'll warn you at 80% and when you pass it.`, { action: { type: 'limit', label: `Set ${category} limit to ${money(amount)}`, category, amount: round2(amount) }, followUps: [] });
    }

    case 'balance':
      return reply(`Your PayWise balance is ${money(balance)}.`, { followUps: FOLLOW_UPS.balance });

    case 'limits': {
      const limited = categories.filter((c) => c.limit > 0 && (!filters.category || c.name === filters.category));
      if (filters.category && !limited.length) return reply(`You haven't set a monthly limit for ${filters.category}. You can set one in Insights.`, { followUps: FOLLOW_UPS.limits });
      if (!limited.length) return reply("You haven't set any monthly limits yet. Set one in Insights, under Monthly spending limits, and I'll keep track of it.", { followUps: FOLLOW_UPS.limits });
      const lines = limited.map((c) => ({ label: c.name, amount: c.spent, limit: c.limit, share: c.spent / c.limit, state: limitState(c.spent, c.limit) }));
      const over = lines.filter((l) => l.state === 'over').map((l) => l.label);
      const near = lines.filter((l) => l.state === 'near').map((l) => l.label);
      const parts = [];
      if (over.length) parts.push(`You're over your limit for ${over.join(', ')}.`);
      if (near.length) parts.push(`You're close to your limit for ${near.join(', ')}.`);
      if (!over.length && !near.length) parts.push('You are within all your monthly limits.');
      return reply(`${parts.join(' ')} This month so far:`, { lines, followUps: FOLLOW_UPS.limits });
    }

    case 'forecast': {
      const sent = retrieve(transactions, userId, { ...thisMonth(now), direction: 'sent', category: filters.category });
      const spent = sumOf(sent);
      const day = now.getDate();
      const days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
      const on = filters.category ? `on ${filters.category} ` : '';
      if (!sent.length) return reply(`You haven't spent anything ${on}this month yet.`, { followUps: FOLLOW_UPS.forecast });
      const perDay = round2(spent / day);
      const extra = { sources: sent, count: sent.length, followUps: FOLLOW_UPS.forecast, memory: remember('forecast') };
      if (day < 7) return reply(`You've spent ${money(spent)} ${on}so far this month, about ${money(perDay)} a day. It's too early in the month for a good estimate, so ask me again after the 7th.`, extra);
      return reply(`You've spent ${money(spent)} ${on}in ${plural(day, 'day')}, about ${money(perDay)} a day. If you keep this pace, you'll spend about ${money(round2(perDay * days))} by the end of the month.`, extra);
    }

    case 'compare': {
      const dir = filters.direction || 'sent';
      const before = previousPeriod(chosen, now);
      if (!before) return reply('Choose a period to compare, such as "compare this month with last month".', { memory: remember(intent) });
      const current = pull(dir);
      const earlier = retrieve(transactions, userId, { from: before.from, to: before.to, direction: dir, category: filters.category, person: filters.person });
      const a = sumOf(current);
      const b = sumOf(earlier);
      if (!a && !b) return none(dir);
      const verb = dir === 'received' ? 'received' : 'spent';
      const biggest = Math.max(a, b);
      const lines = [
        { label: capital(chosen.label), amount: a, share: a / biggest },
        { label: capital(before.label), amount: b, share: b / biggest },
      ];
      let text;
      if (!b) text = `You ${verb} ${money(a)} ${about(dir)}, and nothing ${before.label}.`;
      else if (a === b) text = `You ${verb} the same amount, ${money(a)}, ${about(dir)} as ${before.label}.`;
      else text = `You ${verb} ${money(a)} ${about(dir)}. That's ${Math.round((Math.abs(a - b) / b) * 100)}% ${a > b ? 'more' : 'less'} (${money(Math.abs(a - b))}) than ${before.label}, when it was ${money(b)}.`;
      return reply(text, { lines, sources: current, count: current.length, followUps: FOLLOW_UPS.compare, memory: remember('compare') });
    }

    case 'summary': {
      const span = filters.period ? chosen : thisMonth(now);
      const sent = retrieve(transactions, userId, { ...span, direction: 'sent' });
      const got = retrieve(transactions, userId, { ...span, direction: 'received' });
      if (!sent.length && !got.length) return reply(`There are no transactions ${span.label} yet.`, { memory: remember(intent) });
      const spent = sumOf(sent);
      const received = sumOf(got);
      const parts = [`${sentence(span.label)} you spent ${money(spent)} in ${plural(sent.length, 'payment')} and received ${money(received)}.`];
      const [topCategory] = groupBy(sent, (t) => ({ id: t.category, label: t.category }));
      if (topCategory) parts.push(`Most went to ${topCategory.label}: ${money(topCategory.amount)} (${Math.round((topCategory.amount / spent) * 100)}%).`);
      const [topPerson] = groupBy(sent, personOf(userId));
      if (topPerson) parts.push(`You paid ${topPerson.label} the most: ${money(topPerson.amount)}.`);
      const largest = sent.reduce((max, t) => (!max || t.amount > max.amount ? t : max), null);
      if (largest) parts.push(`Your biggest payment was ${money(largest.amount)} to ${describeTransaction(largest, userId).name} on ${shortDate(largest.timestamp)}.`);
      parts.push(received >= spent ? `You came out ${money(round2(received - spent))} ahead.` : `You spent ${money(round2(spent - received))} more than you received.`);
      const sources = [...sent, ...got].sort(byNewest);
      return reply(parts.join(' '), { sources, count: sources.length, followUps: FOLLOW_UPS.summary, memory: remember('summary') });
    }

    case 'top':
    case 'people':
    case 'breakdown': {
      const dir = filters.direction || 'sent';
      let view = intent;
      if (intent === 'top') {
        if (/\b(day|date)\b/.test(q)) view = 'day';
        else if (/\b(who|whom|people|person|payees?)\b/.test(q)) view = 'people';
        else if (/\bcategor|\bon what\b|\bspen[dt] (the )?(most|more)\b|\bmost\b.*\bon\b|\bwhere\b/.test(q)) view = 'breakdown';
        else view = 'largest';
      }
      const list = pull(dir);
      if (!list.length) return none(dir);
      const total = sumOf(list);

      if (view === 'largest') {
        const top = [...list].sort((a, b) => b.amount - a.amount).slice(0, 3);
        const { name } = describeTransaction(top[0], userId);
        return reply(`Your biggest ${dir === 'received' ? 'incoming payment' : 'payment'} ${about(dir)} was ${money(top[0].amount)} ${dir === 'received' ? 'from' : 'to'} ${name} on ${shortDate(top[0].timestamp)}, for ${top[0].category}.`, { sources: top, count: list.length, followUps: FOLLOW_UPS.largest, memory: remember('top') });
      }
      if (view === 'day') {
        const [best] = groupBy(list, (t) => ({ id: new Date(t.timestamp).toDateString(), label: shortDate(t.timestamp) }));
        return reply(`Your ${dir === 'received' ? 'best day for money coming in' : 'highest-spending day'} ${about(dir)} was ${best.label}: ${money(best.amount)} in ${plural(best.items.length, 'payment')}.`, { sources: best.items, count: best.items.length, followUps: FOLLOW_UPS.largest, memory: remember('top') });
      }
      if (view === 'people') {
        const groups = groupBy(list, personOf(userId));
        const [first] = groups;
        const where = about(dir).replace(/^from .*? (?=[a-z])/, '');
        const text = dir === 'received'
          ? `${first.label} sent you the most ${where}: ${money(first.amount)} in ${plural(first.items.length, 'payment')}.`
          : `You paid ${first.label} the most ${where}: ${money(first.amount)} in ${plural(first.items.length, 'payment')}.`;
        return reply(groups.length > 1 ? `${text} Here is everyone:` : text, { lines: toLines(groups, total, 6), sources: first.items, count: list.length, followUps: FOLLOW_UPS.people, memory: remember('people') });
      }
      const groups = groupBy(list, (t) => ({ id: t.category, label: t.category }));
      const lead = intent === 'top'
        ? `Most of your ${dir === 'received' ? 'income' : 'spending'} ${about(dir)} went ${dir === 'received' ? 'into' : 'to'} ${groups[0].label}: ${money(groups[0].amount)} (${Math.round((groups[0].amount / total) * 100)}% of ${money(total)}).`
        : `You ${dir === 'received' ? 'received' : 'spent'} ${money(total)} ${about(dir)}. Here is where it went:`;
      return reply(lead, { lines: toLines(groups, total), sources: list, count: list.length, followUps: FOLLOW_UPS.breakdown, memory: remember(intent === 'top' ? 'top' : 'breakdown') });
    }

    case 'average': {
      const dir = filters.direction || 'sent';
      const list = pull(dir);
      if (!list.length) return none(dir);
      const total = sumOf(list);
      const extra = { sources: list, count: list.length, followUps: FOLLOW_UPS.average, memory: remember('average') };
      if (/\b(per day|daily|a day|each day)\b/.test(q)) {
        const first = chosen.kind === 'all' ? new Date(Math.min(...list.map((t) => new Date(t.timestamp)))) : chosen.from;
        const end = chosen.to < tomorrowOf(now) ? chosen.to : tomorrowOf(now);
        const days = Math.max(1, Math.round((end - startOfDay(first)) / 86400000));
        return reply(`That's about ${money(round2(total / days))} a day: ${money(total)} over ${plural(days, 'day')} ${about(dir)}.`, extra);
      }
      return reply(`Your average ${dir === 'received' ? 'incoming payment' : 'payment'} ${about(dir)} is ${money(round2(total / list.length))}, from ${plural(list.length, 'payment')} totalling ${money(total)}.`, extra);
    }

    case 'count': {
      const dir = filters.direction || 'any';
      const list = pull(dir);
      if (!list.length) return none(dir, 'transactions');
      const noun = dir === 'received' ? 'incoming payment' : dir === 'sent' ? 'payment' : 'transaction';
      return reply(`${plural(list.length, noun)} ${about(dir)}, worth ${money(sumOf(list))} in total.`, { sources: list, count: list.length, followUps: FOLLOW_UPS.count, memory: remember('count') });
    }

    case 'list': {
      const dir = filters.direction || 'any';
      const asked = Number((q.match(/\b(\d+)\b/) || [])[1]);
      const size = asked >= 1 && asked <= 20 ? asked : 5;
      const dated = Boolean(filters.period || filters.person);
      const everything = pull(dir, dated ? {} : { from: new Date(0), to: tomorrowOf(now) });
      if (!everything.length) return none(dir, 'transactions');
      const shown = Math.min(size, everything.length);
      const head = shown === 1 ? 'Here is your latest transaction' : `Here are your latest ${shown} transactions`;
      return reply(`${head} ${about(dir, dated)}`.trim() + ':', { sources: everything.slice(0, size), count: everything.length, followUps: FOLLOW_UPS.list, memory: remember('list') });
    }

    default: {
      const dir = filters.direction || (filters.person ? 'any' : 'sent');
      const list = pull(dir);
      if (!list.length) return none(dir);
      if (dir === 'any') {
        const out = list.filter((t) => describeTransaction(t, userId).sent);
        const into = list.filter((t) => !describeTransaction(t, userId).sent);
        const lines = [];
        if (out.length) lines.push({ label: 'Paid', amount: sumOf(out) });
        if (into.length) lines.push({ label: 'Received', amount: sumOf(into) });
        const biggest = Math.max(...lines.map((l) => l.amount));
        lines.forEach((l) => { l.share = l.amount / biggest; });
        const who = filters.person ? `Between you and ${filters.person.name} ${chosen.label}: ` : '';
        return reply(`${who}${who ? 'you' : 'You'} paid ${money(sumOf(out))} and received ${money(sumOf(into))}.`, { lines, sources: list, count: list.length, followUps: FOLLOW_UPS.total, memory: remember('total') });
      }
      const verb = dir === 'received' ? 'received' : filters.person ? 'paid' : 'spent';
      return reply(`You ${verb} ${money(sumOf(list))} ${about(dir)} across ${plural(list.length, 'payment')}.`, { sources: list, count: list.length, followUps: FOLLOW_UPS.total, memory: remember('total') });
    }
  }
};
