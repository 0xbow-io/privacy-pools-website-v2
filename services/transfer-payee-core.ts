type PayeeRecord = { txHash: string; recipient: string | null | undefined };
type Reader = () => readonly PayeeRecord[];

/** First-match indexes live only for one synchronous filter pass, never across renders. */
export function createPayeeLookup(readSent: Reader, readPaid: Reader, readAudit: Reader) {
  const indexed = (read: Reader) => {
    let index: Map<string, string | null | undefined> | undefined;
    return (hash: string) => {
      if (!index) {
        index = new Map();
        for (const row of read()) {
          // The older sent-stamp parser admits arbitrary array entries. Do not
          // let an unrelated malformed row break an otherwise valid match.
          if (!row || typeof row.txHash !== 'string') continue;
          if (!index.has(row.txHash)) index.set(row.txHash, row.recipient);
        }
      }
      return index.get(hash);
    };
  };
  const sent = indexed(readSent);
  const paid = indexed(readPaid);
  const audit = indexed(readAudit);
  return (txHash: string | null | undefined): string | null => {
    if (!txHash) return null;
    const hash = txHash.toLowerCase();
    return sent(hash) ?? paid(hash) ?? audit(hash) ?? null;
  };
}
