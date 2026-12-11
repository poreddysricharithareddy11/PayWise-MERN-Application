import { evaluate, preview, press, START } from './calc';

const run = (keys) => [...keys].reduce((state, key) => press(state, key === '=' ? 'equals' : key === 'x' ? '*' : key), START);

test('arithmetic follows the usual rules and avoids floating point noise', () => {
  expect(evaluate('2+3×4')).toBe(14);
  expect(evaluate('(2+3)×4')).toBe(20);
  expect(evaluate('0.1+0.2')).toBe(0.3);
  expect(evaluate('10÷4')).toBe(2.5);
  expect(evaluate('−5+2')).toBe(-3);
  expect(evaluate('2*3-1/2')).toBe(5.5);
  expect(evaluate('19.99×3')).toBe(59.97);
});

test('percent works as on a phone calculator', () => {
  expect(evaluate('200+10%')).toBe(220);
  expect(evaluate('200−10%')).toBe(180);
  expect(evaluate('200×10%')).toBe(20);
  expect(evaluate('50%')).toBe(0.5);
});

test('bad input is reported, never crashes or runs code', () => {
  expect(() => evaluate('1÷0')).toThrow("Can't divide by zero");
  expect(() => evaluate('2+')).toThrow();
  expect(() => evaluate('(2')).toThrow();
  expect(() => evaluate('2)')).toThrow();
  expect(() => evaluate('alert(1)')).toThrow();
  expect(() => evaluate('9'.repeat(15) + '×99999')).toThrow('Number too large');
});

test('key presses build sensible expressions', () => {
  expect(run('12+7=').expr).toBe('19');
  expect(run('1.5x4=').expr).toBe('6');
  expect(run('1..5').expr).toBe('1.5');
  expect(run('.5').expr).toBe('0.5');
  expect(run('5+*3').expr).toBe('5×3'); // a second operator replaces the first
  expect(run('2+').expr).toBe('2+');
  expect(run('2+=').expr).toBe('2'); // trailing operator ignored
  expect(run('(2+3').expr).toBe('(2+3');
  expect(run('(2+3)=').expr).toBe('5'); // open bracket closed for you
  expect(run('5(').expr).toBe('5×(');
  expect(run('5=7').expr).toBe('7'); // a digit after an answer starts again
  expect(run('5=+3=').expr).toBe('8'); // an operator carries on from it
  expect(run('12←'.replace('←', '')).expr).toBe('12');
  expect(press(run('12'), 'back').expr).toBe('1');
  expect(press(run('12'), 'clear').expr).toBe('');
});

test('division by zero leaves a message and keeps what was typed', () => {
  const state = run('5÷0='.replace('÷', '/'));
  expect(state.error).toMatch(/divide by zero/);
  expect(state.expr).toBe('5÷0');
});

test('an entry is recorded only when something was calculated; the preview follows typing', () => {
  expect(run('12+7=').entry).toEqual({ expression: '12+7', value: 19 });
  expect(run('5=').entry).toBeNull();
  expect(preview('12+7')).toBe(19);
  expect(preview('12')).toBeNull();
  expect(preview('12+')).toBe(12);
  expect(preview('1÷0')).toBeNull();
});

test('numbers are limited in length', () => {
  expect(run('1'.repeat(20)).expr).toHaveLength(15);
});
