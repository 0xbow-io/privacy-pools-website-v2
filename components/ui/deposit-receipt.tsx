import { CopyableAddress } from './copy-address';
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
  return (
    <OperationSummary receipt amount={amount} label={destination ? 'Transfer submitted' : 'Deposit confirmed'}>
      {destination && <AmountMetadata>Destination: {destination}</AmountMetadata>}
      {recipient && <AmountMetadata>Recipient: <CopyableAddress address={recipient} /></AmountMetadata>}
      {recipient && !hasClaimLink && <AmountMetadata>The recipient can sync their account to see the deposit{destination ? ' after it arrives' : ''}.</AmountMetadata>}
      {needsReview && !hasClaimLink && <SupportingText>{recipient ? 'The recipient can spend these funds after they are approved.' : 'You can spend these funds after they are approved.'}</SupportingText>}
    </OperationSummary>
  );
}
