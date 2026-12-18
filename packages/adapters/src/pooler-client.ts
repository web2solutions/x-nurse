import pg from 'pg';

/** A copy of a query config with no statement name. Strings pass through. */
function unnamed(query: unknown): unknown {
  if (typeof query !== 'object' || query === null || !('name' in query)) {
    return query;
  }
  const copy = { ...query };
  Reflect.deleteProperty(copy, 'name');
  return copy;
}

/**
 * A pg client that never sends a named prepared statement.
 * The preview function talks to Supabase's transaction pooler, which may hand
 * the next request a different session; a named prepare would not be there.
 */
export default class PoolerClient extends pg.Client {
  constructor(config?: ConstructorParameters<typeof pg.Client>[0]) {
    super(config);
    const original = this.query.bind(this);
    this.query = ((first: unknown, ...rest: unknown[]) => {
      const text = unnamed(first);
      return (original as (queryText: unknown, ...more: unknown[]) => unknown)(text, ...rest);
    }) as PoolerClient['query'];
  }
}
