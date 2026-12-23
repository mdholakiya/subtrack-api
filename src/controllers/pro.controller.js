// GET /pro/reports: sample report, Pro users only (requirePro runs first)
function getReports(req, res) {
  res.json({
    report: {
      title: 'Monthly usage report',
      generatedAt: new Date().toISOString(),
      data: [
        { metric: 'Active projects', value: 12 },
        { metric: 'Tasks completed', value: 248 },
        { metric: 'Hours saved', value: 37 },
      ],
    },
  });
}

module.exports = { getReports };
