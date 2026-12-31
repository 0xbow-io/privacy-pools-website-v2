import { useRouter } from 'expo-router';
import { Platform } from 'react-native';
import { ArrowAction } from '@/components/ui/card-action';
import { MOVE_FROM_V1_ENABLED } from '@/config/v1-move';
import { v1MoveAvailable } from '@/services/v1-move/public-feed';

/** Opens /move-from-v1. Shown to everyone, so it says nothing about who has v1 deposits. */
export function MoveFromV1Action() {
  const router = useRouter();
  if (!MOVE_FROM_V1_ENABLED || Platform.OS !== 'web' || !v1MoveAvailable()) return null;
  return <ArrowAction label="Migrate from v1" phoneLabel="From v1" testID="move-from-v1" onPress={() => router.push('/move-from-v1')} />;
}
