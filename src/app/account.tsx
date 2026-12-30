import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { ACCOUNTS } from '@/data/account';
import { signUpProblem, TOO_YOUNG, typeBirthday } from '@/logic/age';
import { useStore } from '@/store';
import { claimUsername, signIn, signOut, signUp, useSync } from '@/store/sync';
import { Check } from '@/ui/icons';
import { Button, Col, Input, Muted, Page, Press, Row, Segments, T } from '@/ui/kit';
import { useTheme } from '@/ui/theme';

const SAY: Record<string, string> = {
  invalid_credentials: 'That email and password don’t match.',
  user_already_exists: 'There’s already an account with that email. Try signing in.',
  weak_password: 'Pick a stronger password, with at least 8 characters.',
  email_address_invalid: 'That email address didn’t work. Check the spelling.',
  confirm_email: 'Almost there. Open the link we emailed you, then sign in here.',
  over_email_send_rate_limit: 'Too many emails went out this hour. Try again later.',
  over_request_rate_limit: 'Too many tries. Wait a minute and try again.',
  '23505': 'Someone has that one. Try another.',
  '23514': 'Use 3 to 20 letters, numbers or underscores.',
};
const say = (e: unknown) => SAY[(e as { code?: string })?.code ?? ''] ?? 'That didn’t go through. Check your connection and try again.';

/** Remembered until the app closes, so going back and changing the date doesn't get around it. The birthday itself is never saved or sent. */
let tooYoung = false;
const AGREE = 'I agree to the Terms and Privacy Policy. If I’m under 18, my parent or guardian agrees too.';
const Field = ({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) => <Col gap={6}><T v="item">{title}</T>{children}{!!hint && <Muted>{hint}</Muted>}</Col>;

export default function Account() {
  const sync = useSync(), [mode, setMode] = useState<'in' | 'new'>('in'), [email, setEmail] = useState(''), [password, setPassword] = useState(''), [name, setName] = useState('');
  const t = useTheme(), [birthday, setBirthday] = useState(''), [agreed, setAgreed] = useState(false), [first, setFirst] = useState(''), [seen, setSeen] = useState(false);
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState('');
  const run = (job: () => Promise<unknown>) => { setBusy(true); setMsg(''); job().catch((e) => setMsg(say(e))).finally(() => setBusy(false)); };
  const next = () => { if (!useSync.getState().nameless) router.replace(useStore.getState().onboarded ? '/home' : '/onboarding'); };
  const note = !!msg && <T>{msg}</T>;
  if (!ACCOUNTS) return <Page back><T v="title">Accounts</T><T>Accounts aren’t switched on in this version. Everything saves on this device.</T></Page>;
  if (sync.username) return (
    <Page back>
      <Col gap={6}><T v="title">@{sync.username}</T><Muted>{sync.email}</Muted></Col>
      <T>{sync.line}</T>{note}
      <Col><Button title="Sign out" disabled={busy} onPress={() => run(async () => { await signOut(); router.replace('/'); })} /><Muted>Signing out clears your places from this device. They’ll be back when you sign in.</Muted></Col>
    </Page>
  );
  if (sync.nameless) {
    const save = () => run(async () => { await claimUsername(name); next(); });
    return (
      <Page back>
        <Col gap={6}><T v="title">Pick a username</T><T>{name && !msg ? `@${name} is taken. ` : ''}Friends use it to find you.</T></Col>
        <Input label="Username" placeholder="Username" value={name} onChangeText={(x) => setName(x.toLowerCase())} autoCapitalize="none" autoCorrect={false} maxLength={20} onSubmitEditing={() => name.trim() && save()} />
        {note}<Button title={busy ? 'One moment…' : 'That’s me'} disabled={busy || !name.trim()} onPress={save} />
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
      <Col gap={6}><T v="title">{isNew ? 'Make an account' : 'Welcome back'}</T><T>{isNew ? 'Add friends, rate places and keep your plans on every device.' : 'Your places, rankings and plans, on every device you use.'}</T></Col>
      <Segments label="Sign in or make an account" value={mode} onChange={(m) => { setMode(m); setMsg(''); }} options={[{ id: 'in', title: 'Sign in' }, { id: 'new', title: 'New account' }]} />
      <Col gap={18}>
        {isNew && <>
          <Field title="First name"><Input label="First name" value={first} onChangeText={setFirst} autoComplete="given-name" maxLength={40} /></Field>
          <Field title="Username" hint="Friends use it to find you."><Input label="Username" value={name} onChangeText={(x) => setName(x.toLowerCase().replace(/^@/, ''))} autoCapitalize="none" autoCorrect={false} autoComplete="username-new" maxLength={20} /></Field>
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
    </Page>
  );
}
