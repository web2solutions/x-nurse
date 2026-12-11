export const areas = [
  'identity',
  'catalog',
  'inventory',
  'protocol',
  'progress',
  'sharing',
  'affiliate',
  'platform',
] as const;

export type Area = (typeof areas)[number];

export type Obligation = 'required' | 'optional' | 'unspecified' | 'conditional';

export type Persistence = 'stored' | 'derived';

export type Cardinality = 'exactly-one' | 'zero-or-one' | 'one-or-more' | 'many';

export type FieldMarker = {
  obligation: Obligation;
  persistence: Persistence;
  rule: string;
  unique?: string;
  unit?: string;
  source?: string;
};

export type Relation = {
  name: string;
  target: string;
  cardinality: Cardinality;
  rule: string;
};

export type SchemaNode = {
  type?: string | readonly string[];
  format?: string;
  /** JSON Schema allows any JSON value; the schemas use strings and `null`. */
  enum?: readonly (string | number | boolean | null)[];
  description?: string;
  readOnly?: boolean;
  minimum?: number;
  maximum?: number;
  minItems?: number;
  maxItems?: number;
  maxLength?: number;
  items?: SchemaNode;
  properties?: Record<string, SchemaNode>;
  oneOf?: readonly SchemaNode[];
  'x-field'?: FieldMarker;
};

export type EntitySchema = {
  $id: string;
  title: string;
  description: string;
  type: 'object';
  properties: Record<string, SchemaNode>;
  required?: readonly string[];
  'x-entity': {
    id: string;
    source: string;
    area: Area;
    immutable?: boolean;
    generated?: boolean;
    gaps?: readonly string[];
  };
  'x-relations': readonly Relation[];
};

export type CatalogError = {
  file: string;
  message: string;
};

export type Catalog = {
  readAt: string;
  entities: EntitySchema[];
  errors: CatalogError[];
};
