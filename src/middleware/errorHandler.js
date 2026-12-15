module.exports = (err, req, res, next) => {
  // broken JSON body
  if (err.type === 'entity.parse.failed')
    return res.status(400).json({ error: 'Invalid JSON body' });

  // body bigger than the limit (100kb)
  if (err.type === 'entity.too.large')
    return res.status(413).json({ error: 'Request body is too large' });

  // Razorpay errors are plain objects like { statusCode, error: { description } }
  if (err?.error?.description && err.statusCode) {
    console.error(`Razorpay error on ${req.method} ${req.path}:`, err.error.description);
    return res.status(502).json({ error: 'Payment provider error, please try again' });
  }

  // anything else: log the details, send a safe message
  const status = err.status || err.statusCode || 500;
  if (status >= 500) {
    console.error(`Error on ${req.method} ${req.path}:`, err);
    return res.status(500).json({ error: 'Something went wrong' });
  }
  res.status(status).json({ error: err.message });
};
