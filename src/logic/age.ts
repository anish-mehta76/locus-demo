export const MIN_AGE = 13;

/** Puts the slashes in while someone types their birthday. */
export function typeBirthday(text: string) {
  const d = text.replace(/\D/g, '').slice(0, 8);
  return [d.slice(0, 2), d.slice(2, 4), d.slice(4)].filter(Boolean).join('/');
}
export type NewAccount = { name: string; username: string; birthday: string; email: string; password: string; agreed: boolean };
export const TOO_YOUNG = `You need to be at least ${MIN_AGE} to make an account.`;
/** The first thing to fix on the sign-up form, or null when it's ready to send. */
export function signUpProblem(f: NewAccount, today = new Date()): string | null {
  if (!f.name.trim()) return 'Add your first name.';
  if (!/^[a-z0-9_]{3,20}$/.test(f.username)) return 'Usernames are 3 to 20 letters, numbers or underscores.';
  const age = ageFrom(f.birthday, today);
  if (age === null) return 'That date of birth doesn’t look right. Use month, day and year, like 07/04/1999.';
  if (age < MIN_AGE) return TOO_YOUNG;
  if (!/^\S+@\S+\.\S+$/.test(f.email.trim())) return 'Check your email address.';
  if (f.password.length < 8) return 'Make the password at least 8 characters.';
  return f.agreed ? null : 'Tick the box to agree to the Terms and Privacy Policy.';
}
/** Age in whole years from MM/DD/YYYY, or null when it isn't a real birthday. */
export function ageFrom(text: string, today = new Date()): number | null {
  const m = /^(\d\d)\/(\d\d)\/(\d{4})$/.exec(text);
  if (!m) return null;
  const month = Number(m[1]), day = Number(m[2]), year = Number(m[3]), born = new Date(year, month - 1, day);
  if (born.getFullYear() !== year || born.getMonth() !== month - 1 || born.getDate() !== day) return null;
  const had = today.getMonth() > month - 1 || (today.getMonth() === month - 1 && today.getDate() >= day);
  const age = today.getFullYear() - year - (had ? 0 : 1);
  return age >= 0 && age <= 120 ? age : null;
}
