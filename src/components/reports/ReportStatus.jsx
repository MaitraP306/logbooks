function ReportStatus({ status }) {
  if (status === '✓') {
    return <span className="report-status complete">✓</span>
  }

  if (status === '—') {
    return <span className="report-status" aria-label="No matching checklist for this period">—</span>
  }

  return <span className="report-status missing">NC</span>
}

export default ReportStatus
