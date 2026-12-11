import React, { useEffect, useRef, useState } from 'react';
import { answerQuestion, SUGGESTIONS } from '../assistant';
import { formatMoney } from '../utils';
import { Modal, TransactionRow } from './ui';
import { Icon } from './icons';

const SHOWN = 5;

const Bot = ({ message, userId, onOpen, onAsk, onAction, latest }) => {
  const [all, setAll] = useState(false);
  const [state, setState] = useState(''); // '', 'busy' or 'done'
  const act = async () => {
    setState('busy');
    setState((await onAction(message.action)) ? 'done' : '');
  };
  const sources = all ? message.sources : message.sources.slice(0, SHOWN);
  return (
    <li className="bubble bot">
      <p>{message.text}</p>
      {message.lines.length > 0 && (
        <ul className="insight-lines">
          {message.lines.map((line) => (
            <li key={line.label} className={line.state || ''}>
              <span>{line.label}</span>
              <strong>{formatMoney(line.amount)}{line.limit ? ` of ${formatMoney(line.limit)}` : ''}</strong>
              <span className="bar"><span className={`bar-fill ${line.state === 'over' ? 'over' : line.state === 'near' ? 'near' : 'brand-fill'}`} style={{ width: `${Math.min(100, Math.round(line.share * 100))}%` }} /></span>
            </li>
          ))}
        </ul>
      )}
      {message.action && (
        <button type="button" className="button primary small" disabled={state !== ''} onClick={act}>
          {state === 'done' ? 'Done' : state === 'busy' ? 'Working…' : message.action.label}
        </button>
      )}
      {message.sources.length > 0 && (
        <details className="sources">
          <summary>Based on {message.count} transaction{message.count === 1 ? '' : 's'}{message.count > message.sources.length ? ` (showing ${message.sources.length})` : ''}</summary>
          <ul className="list">
            {sources.map((t) => <TransactionRow key={t._id} txn={t} userId={userId} onOpen={onOpen} />)}
          </ul>
          {message.sources.length > SHOWN && !all && <button type="button" className="link" onClick={() => setAll(true)}>Show all {message.sources.length}</button>}
        </details>
      )}
      {latest && message.followUps.length > 0 && (
        <div className="chips follow-ups" aria-label="Suggested questions">
          {message.followUps.map((s) => <button key={s} type="button" className="chip" onClick={() => onAsk(s)}>{s}</button>)}
        </div>
      )}
    </li>
  );
};

const Assistant = ({ data, messages, onMessages, onOpenTransaction, onAction, onClose }) => {
  const [text, setText] = useState('');
  const end = useRef(null);
  const input = useRef(null);

  useEffect(() => {
    end.current?.scrollIntoView?.({ block: 'end' });
  }, [messages]);

  // on a computer the cursor can wait in the box; on a phone that would only bring up the keyboard
  useEffect(() => {
    if (window.matchMedia?.('(pointer: fine)').matches) setTimeout(() => input.current?.focus(), 0);
  }, []);

  const ask = (question) => {
    const asked = question.trim().slice(0, 300);
    if (!asked) return;
    const last = [...messages].reverse().find((m) => m.role === 'bot');
    const answer = answerQuestion(asked, data, last?.memory || null);
    onMessages((list) => [...list, { id: `u${list.length}`, role: 'user', text: asked }, { id: `b${list.length}`, role: 'bot', ...answer }]);
    setText('');
  };

  const lastBot = [...messages].reverse().find((m) => m.role === 'bot');

  return (
    <Modal title="Ask PayWise" onClose={onClose} className="chat">
      <div className="chat-body" aria-live="polite">
        <ul className="bubbles">
          <li className="bubble bot">
            <p>Hi! I can tell you what you spent, where and on whom. I only look at your own transactions, and everything is worked out on this device.</p>
            {messages.length === 0 && (
              <div className="chips follow-ups" aria-label="Suggested questions">
                {SUGGESTIONS.map((s) => <button key={s} type="button" className="chip" onClick={() => ask(s)}>{s}</button>)}
              </div>
            )}
          </li>
          {messages.map((m) =>
            m.role === 'user' ? (
              <li key={m.id} className="bubble mine"><p>{m.text}</p></li>
            ) : (
              <Bot key={m.id} message={m} userId={data.userId} onOpen={onOpenTransaction} onAsk={ask} onAction={onAction} latest={m === lastBot} />
            )
          )}
        </ul>
        <div ref={end} />
      </div>
      <form className="chat-input" onSubmit={(e) => { e.preventDefault(); ask(text); }}>
        <input ref={input} value={text} maxLength={300} onChange={(e) => setText(e.target.value)} placeholder="Ask about your spending…" aria-label="Your question" autoComplete="off" />
        <button type="submit" className="button primary" disabled={!text.trim()} aria-label="Send question"><Icon name="send" size={18} /></button>
      </form>
    </Modal>
  );
};

export default Assistant;
