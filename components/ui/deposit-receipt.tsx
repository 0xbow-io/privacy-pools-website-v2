import { OperationSummary } from './operation-summary';
import { SupportingText } from './typography';
import { AmountMetadata } from './action-controls';
export function DepositReceipt({ amount, destination, recipient, needsReview, hasClaimLink }: {
  amount: string;
  destination: string | null;
  recipient: string | null;
  needsReview: boolean;
  hasClaimLink: boolean;
}) {
  const address = recipient && `${recipient.slice(0, 6)}…${recipient.slice(-4)}`;
  return (
    <OperationSummary receipt amount={amount} label={destination ? 'Transfer submitted' : 'Deposit confirmed'}>
      {destination && <AmountMetadata>Destination: {destination}</AmountMetadata>}
      {address && <AmountMetadata>Recipient: {address}</AmountMetadata>}
      {address && !hasClaimLink && <AmountMetadata>The recipient can sync their account to see the deposit{destination ? ' after it arrives' : ''}.</AmountMetadata>}
      {needsReview && !hasClaimLink && <SupportingText>{address ? 'The recipient can spend these funds after they are approved.' : 'You can spend these funds after they are approved.'}</SupportingText>}
    </OperationSummary>
  );
}
