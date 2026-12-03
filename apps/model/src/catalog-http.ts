import { readSchemas } from './read-schemas';

export type CatalogResponse = {
  setHeader(name: string, value: string): void;
  end(body: string): void;
};

export type RouteUse = (
  route: string,
  handler: (
    request: { method?: string },
    response: CatalogResponse,
    next: () => void,
  ) => void,
) => void;

export function writeEntityCatalog(response: CatalogResponse, directory: string): void {
  const catalog = readSchemas(directory);
  response.setHeader('content-type', 'application/json; charset=utf-8');
  response.setHeader('cache-control', 'no-store');
  response.end(JSON.stringify(catalog));
}

export function attachEntityRoute(use: RouteUse, directory: string): void {
  use('/entities.json', (request, response, next) => {
    if (request.method !== 'GET') {
      next();
      return;
    }
    writeEntityCatalog(response, directory);
  });
}
