import type { OperationsReportData } from "@shared/operations-report";
import { formatBusinessDateTime, formatMoney } from "@shared/crm-format";
import { residualExportCell } from "./residual-observation-export";

type Cell = string | number | null;

/** The file opens with a short block saying what it covers, then the table. Times are Eastern. */
export function operationsReportCsv(headers: string[], rows: Cell[][], report: OperationsReportData) {
  const { meta } = report;
  const line = (row: Cell[]) => row.map(cell => `"${String(residualExportCell(cell)).replace(/"/g, '""')}"`).join(",");
  return [
    line(["Report period", `${formatBusinessDateTime(meta.period.startInclusive)} to ${formatBusinessDateTime(meta.period.endExclusive)}`]),
    line(["Read at", formatBusinessDateTime(meta.asOf)]),
    line(["Time zone", "Eastern (America/New_York)"]),
    line(["What is counted", meta.period.basis]),
    line(["Ad spend entered by the user", report.adSpend > 0 ? formatMoney(report.adSpend, { currency: meta.spendAllocation.currency, cents: true }) : "None entered"]),
    line(["How spend is split (estimate)", meta.spendAllocation.assumption]),
    line([rows.length ? "Rows" : "No rows in this period", rows.length]),
    "",
    line(headers),
    ...rows.map(line),
  ].join("\r\n");
}
