// Checks req.body against a zod schema.
// Bad data  → 400 with every problem listed.
// Good data → req.body is replaced with the clean version (trimmed, lowercased, extra fields removed).
module.exports = (schema) => (req, res, next) => {
  const result = schema.safeParse(req.body ?? {});
  if (!result.success) {
    return res.status(400).json({
      error: 'Validation failed',
      details: result.error.issues.map((i) => ({
        field: i.path.join('.') || 'body',
        message: i.message,
      })),
    });
  }
  req.body = result.data;
  next();
};
