import { expect, it } from 'vitest';
import { ageFrom, passwordProblem, signUpProblem, TOO_YOUNG, typeBirthday } from '../src/logic/age';

const today = new Date(2026, 11, 28);
it('turns 13 on the birthday, not before', () => {
  expect(ageFrom('12/28/2013', today)).toBe(13);
  expect(ageFrom('12/29/2013', today)).toBe(12);
  expect(ageFrom('01/01/2014', today)).toBe(12);
});
it('refuses dates that can’t be a birthday', () => {
  for (const x of ['', '12/28', '02/30/2000', '13/01/2000', '00/10/2000', '12/29/2026', '01/01/1800']) expect(ageFrom(x, today), x).toBeNull();
  expect(ageFrom('02/29/2004', today)).toBe(22);
});
it('adds slashes, and lets you delete back through them', () => {
  expect(typeBirthday('0704')).toBe('07/04');
  expect(typeBirthday('07041999')).toBe('07/04/1999');
  expect(typeBirthday('07/04/19991')).toBe('07/04/1999');
  expect(typeBirthday('07/')).toBe('07');
});
it('checks the sign-up form in order, and lets no one under 13 through', () => {
  const ok = { name: 'Ana', username: 'ana_t', birthday: '12/28/2013', email: 'ana@example.com', password: 'longenough', agreed: true }, ask = (x: object) => signUpProblem({ ...ok, ...x }, today);
  expect(ask({})).toBeNull();
  expect(ask({ birthday: '12/29/2013' })).toBe(TOO_YOUNG);
  for (const x of [{ name: ' ' }, { username: 'ab' }, { username: 'a b c' }, { birthday: '' }, { email: 'ana' }, { password: 'short' }, { agreed: false }]) expect(ask(x), JSON.stringify(x)).toBeTruthy();
});
it('checks a password change before sending it', () => {
  expect(passwordProblem('old-password', 'new-password')).toBeNull();
  for (const [a, b] of [['', 'new-password'], ['old-password', 'short'], ['old-password', 'old-password']]) expect(passwordProblem(a, b), `${a}|${b}`).toBeTruthy();
});
