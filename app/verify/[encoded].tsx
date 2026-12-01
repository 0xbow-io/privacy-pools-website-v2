import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import { AuditVerifyView } from '@/components/audit-verify-view';

export default function VerifyEncodedScreen() {
  const params = useLocalSearchParams<{ encoded?: string | string[] }>();
  const encoded = Array.isArray(params.encoded) ? params.encoded[0] : params.encoded;
  return <AuditVerifyView key={encoded} initialEncoded={encoded} />;
}
