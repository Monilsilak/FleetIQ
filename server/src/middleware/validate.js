/** validate({ body, query, params }) with zod schemas; parsed values replace the originals. */
export const validate = (schemas) => (req, _res, next) => {
  try {
    for (const key of ['params', 'query', 'body']) {
      if (schemas[key]) {
        const parsed = schemas[key].parse(req[key]);
        if (key === 'query') Object.defineProperty(req, 'query', { value: parsed, writable: true });
        else req[key] = parsed;
      }
    }
    next();
  } catch (e) {
    next(e);
  }
};
