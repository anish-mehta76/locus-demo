import { useLocalSearchParams } from 'expo-router';
import { StartDecision } from '@/features/decide-start';

export default function NewDecision() { const { with: who } = useLocalSearchParams<{ with?: string }>(); return <StartDecision with={who} />; }
