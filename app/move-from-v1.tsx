import { Redirect } from 'expo-router';
import { Platform } from 'react-native';
import { MoveFromV1 } from '@/components/move-from-v1';
import { UtilityPage } from '@/components/ui/utility-page';
import { MOVE_FROM_V1_ENABLED } from '@/config/v1-move';
import { v1MoveAvailable } from '@/services/v1-move/public-feed';

/** Web only: the phrase and the proof live in a Web Worker. */
export default function MoveFromV1Screen() {
  if (!MOVE_FROM_V1_ENABLED || Platform.OS !== 'web' || !v1MoveAvailable()) return <Redirect href="/" />;
  return (
    <UtilityPage title="Migrate from v1">
      <MoveFromV1 />
    </UtilityPage>
  );
}
