import React, { useEffect, useRef, useState } from 'react';
import { formatResult, plain, preview, press, START } from '../calc';
import { formatMoney } from '../utils';
import { Icon } from './icons';

const KEYS = [
  ['clear', 'C', 'fn'], ['paren', '( )', 'fn'], ['%', '%', 'fn'], ['/', '÷', 'op'],
  ['7', '7'], ['8', '8'], ['9', '9'], ['*', '×', 'op'],
  ['4', '4'], ['5', '5'], ['6', '6'], ['-', '−', 'op'],
  ['1', '1'], ['2', '2'], ['3', '3'], ['+', '+', 'op'],
  ['0', '0'], ['.', '.'], ['back', '⌫', 'fn'], ['equals', '=', 'equals'],
];
const LABELS = { clear: 'Clear', paren: 'Brackets', '%': 'Percent', '/': 'Divide', '*': 'Multiply', '-': 'Minus', '+': 'Plus', back: 'Delete', equals: 'Equals', '.': 'Decimal point' };
const FROM_KEYBOARD = { Enter: 'equals', '=': 'equals', Backspace: 'back', Delete: 'clear', Escape: 'clear', x: '*', X: '*', '(': '(', ')': ')' };

const SplitBill = () => {
  const [total, setTotal] = useState('');
  const [people, setPeople] = useState('2');
  const [tip, setTip] = useState('0');
  const bill = /^\d+(\.\d{1,2})?$/.test(total) ? Number(total) : 0;
  const count = /^\d+$/.test(people) ? Number(people) : 0;
  const percent = /^\d+(\.\d+)?$/.test(tip) ? Number(tip) : 0;
  const valid = bill > 0 && count >= 1 && count <= 100 && percent <= 100;
  const withTip = Math.round(bill * (1 + percent / 100) * 100) / 100;
  // rounded up to the paisa so that everyone's share adds up to at least the bill
  const each = valid ? Math.ceil((withTip / count) * 100 - 1e-9) / 100 : 0;

  return (
    <section className="card">
      <h2>Split a bill</h2>
      <div className="split">
        <div className="field">
          <label htmlFor="split-total">Bill amount</label>
          <input id="split-total" inputMode="decimal" value={total} onChange={(e) => setTotal(e.target.value.trim())} placeholder="₹" autoComplete="off" />
        </div>
        <div className="field">
          <label htmlFor="split-people">People</label>
          <input id="split-people" inputMode="numeric" value={people} onChange={(e) => setPeople(e.target.value.trim())} autoComplete="off" />
        </div>
        <div className="field">
          <label htmlFor="split-tip">Tip %</label>
          <input id="split-tip" inputMode="decimal" value={tip} onChange={(e) => setTip(e.target.value.trim())} autoComplete="off" />
        </div>
      </div>
      <div className="balance-strip" aria-live="polite">
        <span>{valid ? `Each person pays (bill with tip ${formatMoney(withTip)})` : 'Enter the bill and how many people'}</span>
        <strong data-testid="split-each">{valid ? formatMoney(each) : '—'}</strong>
      </div>
    </section>
  );
};

const Calculator = ({ onPay }) => {
  const [state, setState] = useState(START);
  const [history, setHistory] = useState([]);
  const box = useRef(null);

  useEffect(() => {
    if (window.matchMedia?.('(pointer: fine)').matches) box.current?.focus();
  }, []);

  const hit = (key) => {
    const next = press(state, key);
    setState(next);
    if (next.entry) setHistory((list) => [next.entry, ...list].slice(0, 6));
  };

  const onKeyDown = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    // a focused button handles its own Enter and Space
    if (e.target.tagName === 'BUTTON' && (e.key === 'Enter' || e.key === ' ')) return;
    const key = FROM_KEYBOARD[e.key] || (/^[\d.+\-*/%]$/.test(e.key) ? e.key : '');
    if (!key) return;
    e.preventDefault();
    hit(key);
  };

  const live = state.fresh ? null : preview(state.expr);
  const answer = state.fresh ? Number(state.expr) : live;
  const payable = Math.round(answer * 100) / 100;
  const canPay = Number.isFinite(payable) && payable > 0 && state.expr !== '' && !state.error;

  return (
    <div className="calculator-page">
      <section className="card calculator" ref={box} tabIndex={-1} onKeyDown={onKeyDown} aria-label="Calculator">
        <div className="calc-display" aria-live="polite">
          <small className="calc-expression" data-testid="calc-expression">{state.fresh ? '' : state.expr || ' '}</small>
          <strong className={state.error ? 'calc-result error-text' : 'calc-result'} data-testid="calc-result">
            {state.error || (state.fresh ? formatResult(Number(state.expr)) : live !== null ? formatResult(live) : state.expr || '0')}
          </strong>
        </div>
        <div className="calc-keys">
          {KEYS.map(([key, label, kind = 'num']) => (
            <button key={key} type="button" className={`calc-key ${kind}`} aria-label={LABELS[key] || label} onClick={() => hit(key)}>{label}</button>
          ))}
        </div>
        <button type="button" className="button primary" disabled={!canPay} onClick={() => onPay({ amount: plain(payable), amountNote: 'Amount filled in from the calculator.' })}>
          <Icon name="send" size={18} /> {canPay ? `Pay ${formatMoney(payable)}` : 'Pay this amount'}
        </button>
        <p className="muted center">You can also use your keyboard: numbers, + − × ÷, % and Enter.</p>
      </section>

      <div className="col">
        <SplitBill />
        <section className="card">
          <div className="card-head">
            <h2>Recent calculations</h2>
            {history.length > 0 && <button type="button" className="link" onClick={() => setHistory([])}>Clear</button>}
          </div>
          {history.length === 0 ? (
            <p className="empty">Your calculations will appear here.</p>
          ) : (
            <ul className="list">
              {history.map((entry, i) => (
                <li key={i}>
                  <button type="button" className="row" onClick={() => setState({ ...START, expr: plain(entry.value), fresh: true })} title="Use this answer">
                    <span className="row-main"><small>{entry.expression}</small><strong>{formatResult(entry.value)}</strong></span>
                    <Icon name="next" size={16} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
};

export default Calculator;
