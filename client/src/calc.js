// A small calculator: no eval, only the operations people expect from a phone calculator.
export class CalcError extends Error {}

const SYMBOL = { '-': '−', '*': '×', '/': '÷' };
const OPERATORS = '+−×÷';
const LIMIT = 1e15;

const tokenize = (text) => {
  const tokens = [];
  const pattern = /\s*(\d+\.?\d*|\.\d+|[+\-−×÷*/()%])/y;
  let match;
  let end = 0;
  while ((match = pattern.exec(text))) {
    tokens.push(SYMBOL[match[1]] || match[1]);
    end = pattern.lastIndex;
  }
  if (text.slice(end).trim()) throw new CalcError('Unexpected character');
  return tokens;
};

// 200 + 10% means 200 + 10% of 200, as on a phone calculator
export const evaluate = (text) => {
  const tokens = tokenize(text);
  let at = 0;
  const peek = () => tokens[at];
  const take = () => tokens[at++];

  const primary = () => {
    const token = take();
    if (token === '(') {
      const value = expression();
      if (take() !== ')') throw new CalcError('Missing )');
      return value;
    }
    if (token !== undefined && /^[\d.]/.test(token)) return Number(token);
    throw new CalcError('Incomplete');
  };
  const postfix = () => {
    let value = primary();
    let percent = false;
    while (peek() === '%') {
      take();
      value /= 100;
      percent = true;
    }
    return { value, percent };
  };
  const unary = () => {
    if (peek() === '−' || peek() === '+') {
      const sign = take() === '−' ? -1 : 1;
      const inner = unary();
      return { value: sign * inner.value, percent: inner.percent };
    }
    return postfix();
  };
  const term = () => {
    let left = unary();
    while (peek() === '×' || peek() === '÷') {
      const operator = take();
      const right = unary();
      if (operator === '÷' && right.value === 0) throw new CalcError("Can't divide by zero");
      left = { value: operator === '×' ? left.value * right.value : left.value / right.value, percent: false };
    }
    return left;
  };
  function expression() {
    let total = term().value;
    while (peek() === '+' || peek() === '−') {
      const operator = take();
      const right = term();
      const amount = right.percent ? total * right.value : right.value;
      total = operator === '+' ? total + amount : total - amount;
    }
    return total;
  }

  if (!tokens.length) throw new CalcError('Nothing to calculate');
  const result = expression();
  if (at < tokens.length) throw new CalcError('Incomplete');
  if (!Number.isFinite(result) || Math.abs(result) > LIMIT) throw new CalcError('Number too large');
  return Number(result.toPrecision(12)); // 0.1 + 0.2 shows as 0.3
};

// A number as text, never in exponent form
export const plain = (value) => {
  if (Number.isInteger(value)) return String(value);
  return value.toFixed(12).replace(/0+$/, '').replace(/\.$/, '');
};

export const formatResult = (value) => value.toLocaleString('en-IN', { maximumFractionDigits: 10 });

const endsInValue = (expr) => /[\d)%]$/.test(expr);
const unclosed = (expr) => (expr.match(/\(/g) || []).length - (expr.match(/\)/g) || []).length;

// What the calculator would work out right now: trailing operators are ignored, open brackets closed
export const complete = (expr) => expr.replace(/[+−×÷]+$/, '').replace(/\($/, '') + ')'.repeat(Math.max(0, unclosed(expr)));

export const START = { expr: '', fresh: false, error: '', entry: null };

// One key press. `fresh` means the display shows an answer: a digit starts again, an operator carries on.
export const press = (state, key) => {
  let { expr, fresh } = state;
  const next = (changes) => ({ ...START, expr, fresh: false, ...changes });

  if (key === 'clear') return START;
  if (key === 'back') return next({ expr: fresh ? '' : expr.slice(0, -1) });

  if (key === 'equals') {
    if (!expr) return START;
    try {
      const done = complete(expr);
      const value = evaluate(done);
      const worked = /[+−×÷%()]/.test(done.replace(/^−/, ''));
      return { ...START, expr: plain(value), fresh: true, entry: worked ? { expression: done, value } : null };
    } catch (error) {
      return { ...state, error: error instanceof CalcError ? error.message : 'Cannot calculate', entry: null };
    }
  }

  const digit = /^\d$/.test(key);
  if (digit || key === '.' || key === '(' || key === 'paren') {
    if (fresh) expr = '';
    const open = key === '(' || (key === 'paren' && !(unclosed(expr) > 0 && endsInValue(expr)));
    if (key === 'paren' && !open) return next({ expr: expr + ')' });
    const needsTimes = endsInValue(expr) && (digit || key === '.' || open);
    if (digit) {
      const current = expr.match(/[\d.]*$/)[0];
      if (current.replace('.', '').length >= 15) return next({});
      return next({ expr: (needsTimes && !/\d$/.test(expr) ? expr + '×' : expr) + key });
    }
    if (key === '.') {
      const current = expr.match(/[\d.]*$/)[0];
      if (current.includes('.')) return next({});
      return next({ expr: (needsTimes && !/\d$/.test(expr) ? expr + '×' : expr) + (current ? '.' : '0.') });
    }
    return next({ expr: expr + (needsTimes ? '×(' : '(') });
  }

  if (key === ')') return next({ expr: unclosed(expr) > 0 && endsInValue(expr) ? expr + ')' : expr });
  if (key === '%') return next({ expr: endsInValue(expr) && !expr.endsWith('%') ? expr + '%' : expr });

  const operator = SYMBOL[key] || key;
  if (OPERATORS.includes(operator)) {
    if (expr === '' || expr.endsWith('(')) return next({ expr: operator === '−' ? expr + '−' : expr });
    if (expr === '−') return next({});
    return next({ expr: OPERATORS.includes(expr.slice(-1)) ? expr.slice(0, -1) + operator : expr + operator });
  }
  return next({});
};

// The answer so far, or null when there is nothing worth previewing
export const preview = (expr) => {
  if (!/[+−×÷%()]/.test(expr.replace(/^−/, ''))) return null;
  try {
    return evaluate(complete(expr));
  } catch {
    return null;
  }
};
