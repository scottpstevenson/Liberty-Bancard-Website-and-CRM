/** Finds the columns of a processor statement by their headings. An unmatched column is an empty string. */
export function detectColumnMap(headers: string[]): Record<string, string> {
  const lower = headers.map(h => h.toLowerCase().trim());
  const find = (...keys: string[]) => {
    for (const k of keys) {
      const idx = lower.findIndex(h => h.includes(k));
      if (idx !== -1) return headers[idx];
    }
    return "";
  };
  // A plain "Residual" column. "Net sales" is volume and must never be read as the residual.
  const residual = headers[lower.findIndex(h => h.includes("residual") && !h.includes("net"))] ?? "";
  return {
    mid: find("mid", "merchant id", "merchant_id", "account number", "account") || "",
    merchantName: find("dba", "merchant name", "merchant_name", "business name") || "",
    volume: find("volume", "net sales", "gross sales", "sales vol") || "",
    grossResidual: find("gross residual", "gross_residual", "total residual") || residual,
    netResidual: find("net residual", "net_residual", "net income", "net revenue", "net payout", "net amount") || headers[lower.indexOf("net")] || "",
    transactions: find("transactions", "txn count", "txn_count", "transaction count", "trans count", "item count", "items") || "",
    processingCost: find("processing cost", "processing_cost", "interchange", "fees", "cost", "expense") || "",
  };
}
