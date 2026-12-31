import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { ACCOUNTS } from '@/data/account';
import { useArrival } from '@/data/arrivals';
import { useConfirm } from '@/data/confirm';
import { useInvite } from '@/data/invite';
import { useRecovery } from '@/data/recovery';
import { BAD_USERNAME, newPasswordProblem, passwordProblem, signUpProblem, TOO_YOUNG, typeBirthday, USERNAME } from '@/logic/age';
import { useStore } from '@/store';
import { changePassword, claimUsername, emailReset, finishConfirm, finishReset, resendConfirm, signIn, signOut, signUp, useSync } from '@/store/sync';
import { Check } from '@/ui/icons';
import { Button, Col, Input, Muted, Page, Press, Row, Segments, T } from '@/ui/kit';
import { useTheme } from '@/ui/theme';

const SAY: Record<string, string> = {
  invalid_credentials: 'That email and password don’t match.',
  user_already_exists: 'There’s already an account with that email. Try signing in.',
  weak_password: 'Pick a stronger password, with at least 8 characters.',
  email_address_invalid: 'That email address didn’t work. Check the spelling.',
  confirm_email: 'Almost there. Open the link we emailed you, then sign in here.',
  email_not_confirmed: 'Confirm your email first. Open the link we emailed you, then sign in here.',
  over_email_send_rate_limit: 'Too many emails went out this hour. Try again later.',
  over_request_rate_limit: 'Too many tries. Wait a minute and try again.',
  gone: 'That account was deleted, so we signed you out. Sign in or make a new one here.',
  otp_expired: 'That link has expired or was already used. Ask for a new one.',
  email_address_not_authorized: 'We can’t send email to that address while the app is being tested.',
  photos_waiting: 'Some journal photos aren’t in your account yet, and signing out would lose them. Tap Sign out again to leave without them.',
  wrong_password: 'That isn’t your current password.',
  same_password: 'That’s the password you have now. Pick a new one.',
  '23505': 'Someone has that one. Try another.',
  '23514': 'Use 3 to 20 letters, numbers or underscores.',
};
const say = (e: unknown) => SAY[(e as { code?: string })?.code ?? ''] ?? 'That didn’t go through. Check your connection and try again.';

/** Remembered until the app closes, so going back and changing the date doesn't get around it. The birthday itself is never saved or sent. */
let tooYoung = false;
const AGREE = 'I agree to the Terms and Privacy Policy. If I’m under 18, my parent or guardian agrees too.';
const Field = ({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) => <Col gap={6}><T v="item">{title}</T>{children}{!!hint && <Muted>{hint}</Muted>}</Col>;

const clean = (x: string) => x.toLowerCase().replace(/^@/, '').trim();

/** Change your username or password. One is open at a time. */
function Details({ username }: { username: string }) {
  const [open, setOpen] = useState<'name' | 'password' | null>(null), [name, setName] = useState(username), [current, setCurrent] = useState(''), [fresh, setFresh] = useState(''), [seen, setSeen] = useState(false);
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState('');
  const show = (x: typeof open) => { setOpen(x); setMsg(''); setName(username); setCurrent(''); setFresh(''); setSeen(false); };
  const save = async (problem: string | null, job: () => Promise<string>) => {
    if (busy) return;
    if (problem) return setMsg(problem);
    setBusy(true); setMsg('');
    try { const done = await job(); show(null); setMsg(done); } catch (e) { setMsg(say(e)); }
    setBusy(false);
  };
  const rename = () => save(!USERNAME.test(name) ? BAD_USERNAME : name === username ? 'That’s already your username.' : null, async () => { await claimUsername(name); return `You’re @${name} now.`; });
  const repass = () => save(passwordProblem(current, fresh), async () => ((await changePassword(current, fresh)).othersOut ? 'Password changed. Your other devices will need to sign in again.' : 'Password changed. Other devices may still be signed in.'));
  const forgot = () => save(null, async () => { const { email } = useSync.getState(); await emailReset(email!); return `We emailed a reset link to ${email}. It works for an hour.`; });
  const buttons = (go: () => void, title: string) => <Row gap={20} wrap><Button title={busy ? 'One moment…' : title} disabled={busy} onPress={go} /><Button kind="plain" title="Cancel" disabled={busy} onPress={() => show(null)} /></Row>;
  return (
    <Col gap={18}>
      {open === 'name' && <Field title="New username" hint={`You keep everyone you follow and who follows you, but invite links you’ve already sent will stop working. Someone else can take @${username} once you change it.`}><Input label="New username" value={name} onChangeText={(x) => setName(clean(x))} autoCapitalize="none" autoCorrect={false} autoComplete="off" maxLength={20} onSubmitEditing={rename} /></Field>}
      {open === 'password' && <>
        <Field title="Current password"><Input label="Current password" value={current} onChangeText={setCurrent} secureTextEntry={!seen} autoCapitalize="none" autoCorrect={false} autoComplete="current-password" /></Field>
        <Field title="New password" hint="At least 8 characters."><Input label="New password" value={fresh} onChangeText={setFresh} secureTextEntry={!seen} autoCapitalize="none" autoCorrect={false} autoComplete="new-password" onSubmitEditing={repass} />
          <View style={{ alignItems: 'flex-start' }}><Button kind="plain" title={seen ? 'Hide passwords' : 'Show passwords'} onPress={() => setSeen(!seen)} /><Button kind="plain" title="Forgot it? Email me a reset link" disabled={busy} onPress={forgot} /></View></Field>
      </>}
      {!!msg && <T>{msg}</T>}
      {open === 'name' ? buttons(rename, 'Save username') : open === 'password' ? buttons(repass, 'Save password')
        : <Row wrap><Button kind="quiet" title="Change username" onPress={() => show('name')} /><Button kind="quiet" title="Change password" onPress={() => show('password')} /></Row>}
    </Col>
  );
}

/** Asking for a reset email, or choosing the new password once its link has been opened. */
function Reset({ email: typed, onDone }: { email: string; onDone: () => void }) {
  const link = useRecovery((s) => s.link), choosing = !!link && link !== 'expired', [email, setEmail] = useState(typed), [fresh, setFresh] = useState(''), [seen, setSeen] = useState(false);
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState(''), [sent, setSent] = useState(false);
  const run = (problem: string | null, job: () => Promise<unknown>) => { if (busy) return; if (problem) return setMsg(problem); setBusy(true); setMsg(''); job().catch((e) => setMsg(say(e))).finally(() => setBusy(false)); };
  const ask = () => run(/^\S+@\S+\.\S+$/.test(email.trim()) ? null : 'Check your email address.', async () => { await emailReset(email); setSent(true); });
  const choose = () => run(newPasswordProblem(fresh), async () => { await finishReset(fresh); router.replace(useSync.getState().nameless ? '/account' : useStore.getState().onboarded ? '/feed' : '/onboarding'); });
  const leave = () => { useRecovery.setState({ link: null }); onDone(); };
  if (choosing) return (
    <Page>
      <Col gap={6}><T v="title">Choose a new password</T><T>Your other devices will need to sign in again.</T></Col>
      <Field title="New password" hint="At least 8 characters."><Input label="New password" value={fresh} onChangeText={setFresh} secureTextEntry={!seen} autoCapitalize="none" autoCorrect={false} autoComplete="new-password" onSubmitEditing={choose} />
        <View style={{ alignItems: 'flex-start' }}><Button kind="plain" title={seen ? 'Hide password' : 'Show password'} onPress={() => setSeen(!seen)} /></View></Field>
      {!!msg && <T>{msg}</T>}<Button title={busy ? 'One moment…' : 'Save password'} disabled={busy} onPress={choose} /><Button kind="plain" title="Never mind" disabled={busy} onPress={leave} />
    </Page>
  );
  return (
    <Page back>
      <Col gap={6}><T v="title">Reset your password</T><T>{sent ? `If ${email.trim()} has an account, a link is on its way. It works for an hour. Check your spam folder too.` : link === 'expired' ? SAY.otp_expired : 'We’ll email you a link to choose a new one.'}</T></Col>
      {!sent && <Field title="Email"><Input label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" onSubmitEditing={ask} /></Field>}
      {!!msg && <T>{msg}</T>}{!sent && <Button title={busy ? 'One moment…' : 'Email me a link'} disabled={busy} onPress={ask} />}<Button kind="plain" title="Back to sign in" disabled={busy} onPress={leave} />
    </Page>
  );
}

/** After signing up, or signing in too early: the email has to be confirmed first. Only seen when Supabase is set to ask for that. */
function Confirm({ email, expired, onDone }: { email: string; expired: boolean; onDone: () => void }) {
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState('');
  const again = () => { setBusy(true); setMsg(''); resendConfirm(email).then(() => setMsg('If that email still needs confirming, a new link is on its way.'), (e) => setMsg(say(e))).finally(() => setBusy(false)); };
  return (
    <Page back>
      <Col gap={6}><T v="title">{expired ? 'That link didn’t work' : 'Confirm your email'}</T>
        <T>{expired ? `It has expired or was already used. If you’ve confirmed ${email}, sign in. If not, get a new link.` : `Open the link we emailed to ${email} to finish making your account. Check your spam folder too.`}</T>
        {!expired && <Muted>Already have an account with that email? Sign in instead.</Muted>}</Col>
      {!!msg && <T>{msg}</T>}<Button title={busy ? 'One moment…' : 'Email me a new link'} disabled={busy} onPress={again} /><Button kind="plain" title="Back to sign in" disabled={busy} onPress={onDone} />
    </Page>
  );
}

export default function Account() {
  const sync = useSync(), { make } = useLocalSearchParams<{ make?: string }>(), [mode, setMode] = useState<'in' | 'new'>(make ? 'new' : 'in'), [email, setEmail] = useState(''), [password, setPassword] = useState(''), [name, setName] = useState('');
  const t = useTheme(), [birthday, setBirthday] = useState(''), [agreed, setAgreed] = useState(false), [first, setFirst] = useState(''), [seen, setSeen] = useState(false);
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState(''), [forgot, setForgot] = useState(false), link = useRecovery((s) => s.link);
  const [waiting, setWaiting] = useState(''), confirming = useConfirm((s) => s.link), pending = useConfirm((s) => s.pending);
  const run = (job: () => Promise<unknown>) => { setBusy(true); setMsg(''); job().catch((e) => { if (['confirm_email', 'email_not_confirmed'].includes(e?.code)) setWaiting(email.trim()); else setMsg(say(e)); }).finally(() => setBusy(false)); };
  const next = () => { if (!useSync.getState().nameless) router.replace(useInvite.getState().from ? '/invite' : useArrival.getState().at ? '/together' : useStore.getState().onboarded ? '/feed' : '/onboarding'); };
  useEffect(() => {
    if (!confirming || !ACCOUNTS) return;
    const { email: theirs } = useConfirm.getState().pending ?? {};
    run(async () => { if (await finishConfirm()) return next(); setMode('in'); if (theirs) setEmail(theirs); setMsg('Your email is confirmed. Sign in to carry on.'); });
  }, [confirming]); // eslint-disable-line react-hooks/exhaustive-deps
  const note = !!msg && <T>{msg}</T>;
  if (!ACCOUNTS) return <Page back><T v="title">Accounts</T><T>Accounts aren’t switched on in this version. Everything saves on this device.</T></Page>;
  const lapsed = link === 'expired' && !!pending && !forgot; // an expired link doesn't say what it was for, but there's a sign-up waiting here
  if (waiting || lapsed) return <Confirm email={waiting || pending!.email} expired={!waiting} onDone={() => { setEmail(waiting || pending!.email); useRecovery.setState({ link: null }); setWaiting(''); setMode('in'); setMsg(''); }} />;
  if (link || forgot) return <Reset email={email} onDone={() => { setForgot(false); setMsg(''); }} />;
  if (sync.username) return (
    <Page back>
      <Col gap={6}><T v="title">@{sync.username}</T><Muted>{sync.email}</Muted></Col>
      <T>{sync.line}</T>
      <Details username={sync.username} />{note}
      <Col><Button title="Sign out" disabled={busy} onPress={() => run(async () => { await signOut(); router.replace('/'); })} /><Muted>Signing out clears your places from this device. They’ll be back when you sign in.</Muted></Col>
    </Page>
  );
  if (sync.nameless) {
    const save = () => run(async () => { await claimUsername(name); next(); });
    return (
      <Page back>
        <Col gap={6}><T v="title">Pick a username</T><T>People use it to find you.</T>{!!sync.email && <Muted>Signed in as {sync.email}</Muted>}</Col>
        <Input label="Username" placeholder="Username" value={name} onChangeText={(x) => { setName(clean(x)); setMsg(''); }} autoCapitalize="none" autoCorrect={false} maxLength={20} onSubmitEditing={() => name && !busy && save()} />
        {note}<Button title={busy ? 'One moment…' : 'That’s me'} disabled={busy || !name} onPress={save} />
        <Button kind="plain" title="Use a different account" disabled={busy} onPress={() => run(async () => { await signOut(); setName(''); setMode('in'); })} />
      </Page>
    );
  }
  const isNew = mode === 'new';
  const go = () => {
    if (busy) return;
    if (!isNew) return email.trim() && password ? run(async () => { await signIn(email.trim(), password); next(); }) : setMsg('Add your email and password.');
    const form = { name: first, username: name.trim(), birthday, email, password, agreed }, problem = tooYoung ? TOO_YOUNG : signUpProblem(form);
    if (problem) { tooYoung = problem === TOO_YOUNG; return setMsg(problem); }
    run(async () => { await signUp(form); next(); });
  };
  return (
    <Page back>
      <Col gap={6}><T v="title">{isNew ? 'Make an account' : 'Welcome back'}</T><T>{isNew ? 'Follow friends, rate places and keep your plans on every device.' : 'Your places, rankings and plans, on every device you use.'}</T></Col>
      <Segments label="Sign in or make an account" value={mode} onChange={(m) => { setMode(m); setMsg(''); }} options={[{ id: 'in', title: 'Sign in' }, { id: 'new', title: 'New account' }]} />
      <Col gap={18}>
        {isNew && <>
          <Field title="First name"><Input label="First name" value={first} onChangeText={setFirst} autoComplete="given-name" maxLength={40} /></Field>
          <Field title="Username" hint="People use it to find you."><Input label="Username" value={name} onChangeText={(x) => setName(x.toLowerCase().replace(/^@/, ''))} autoCapitalize="none" autoCorrect={false} autoComplete="username-new" maxLength={20} /></Field>
          <Field title="Date of birth" hint="Only used to check your age. It isn’t saved."><Input label="Date of birth, month, day and year" placeholder="MM/DD/YYYY" value={birthday} onChangeText={(x) => setBirthday(typeBirthday(x))} keyboardType="number-pad" autoComplete="off" maxLength={10} /></Field>
        </>}
        <Field title="Email"><Input label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" /></Field>
        <Field title="Password" hint={isNew ? 'At least 8 characters.' : undefined}>
          <Input label="Password" value={password} onChangeText={setPassword} secureTextEntry={!seen} autoCapitalize="none" autoCorrect={false} autoComplete={isNew ? 'new-password' : 'current-password'} onSubmitEditing={go} />
          <View style={{ alignItems: 'flex-start' }}><Button kind="plain" title={seen ? 'Hide password' : 'Show password'} onPress={() => setSeen(!seen)} /></View>
        </Field>
      </Col>
      {isNew && <Col gap={4}>
        <Press role="checkbox" selected={agreed} label={AGREE} onPress={() => setAgreed(!agreed)}>
          <Row gap={12}><View style={{ width: 28, height: 28, borderRadius: 9, borderWidth: 2, alignItems: 'center', justifyContent: 'center', borderColor: agreed ? t.c.accent : t.c.muted, backgroundColor: agreed ? t.c.accent : 'transparent' }}>{agreed && <Check size={18} color={t.c.onAccent} strokeWidth={3} />}</View><T style={{ flex: 1 }}>{AGREE}</T></Row>
        </Press>
        <Row gap={20} wrap><Button kind="plain" title="Read the Terms" onPress={() => router.push('/terms')} /><Button kind="plain" title="Read the Privacy Policy" onPress={() => router.push('/privacy')} /></Row>
      </Col>}
      {note}<Button title={busy ? 'One moment…' : isNew ? 'Make my account' : 'Sign in'} disabled={busy} onPress={go} />
      {!isNew && <Button kind="plain" title="Forgot your password?" disabled={busy} onPress={() => setForgot(true)} />}
    </Page>
  );
}
