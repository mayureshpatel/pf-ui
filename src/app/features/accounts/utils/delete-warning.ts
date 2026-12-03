export function deleteWarning(transactionCount: number | undefined): string {
  if (transactionCount === undefined) {
    return 'This permanently deletes the account, all of its transactions and its balance history.';
  }
  if (transactionCount === 0) {
    return 'It has no transactions. This permanently deletes the account and its balance history.';
  }
  const goes: string =
    transactionCount === 1 ? 'its 1 transaction' : `all ${transactionCount} of its transactions`;
  return `This permanently deletes the account, ${goes} and its balance history.`;
}
