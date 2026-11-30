import React from 'react';
import { AuditVerifyView } from '@/components/audit-verify-view';
import { useShareLinkPayload } from '@/hooks/use-share-link-payload';

export default function VerifyScreen() {
  const encoded = useShareLinkPayload();
  return <AuditVerifyView key={encoded} initialEncoded={encoded} />;
}
