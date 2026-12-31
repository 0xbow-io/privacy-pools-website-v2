import { useCallback } from 'react';

import { useToast } from '@/components/toast-provider';
import { usePoolSession } from '@/hooks/use-pool-session';
import { VIEW_ONLY_MESSAGE } from '@/services/view-only-key';

/** `refuseViewOnly()`: true, with a toast, when the session is a view-only account. */
export function useViewOnlyGuard(): () => boolean {
  const { viewOnly } = usePoolSession();
  const { toast } = useToast();
  return useCallback(() => {
    if (viewOnly) toast({ title: VIEW_ONLY_MESSAGE, variant: 'warning' });
    return viewOnly;
  }, [viewOnly, toast]);
}
