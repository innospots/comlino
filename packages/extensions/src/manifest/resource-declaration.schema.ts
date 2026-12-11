/** JSON Schema for a plugin resource-catalog declaration. */
export const resourceDeclarationSchema = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  $id: 'https://schemas.comlino.example/v1/resource-declaration.schema.json',
  type: 'object',
  required: ['apiVersion', 'kind', 'metadata', 'domains'],
  additionalProperties: false,
  properties: {
    apiVersion: { const: 'comlino.resources/v1' },
    kind: { const: 'ResourceCatalog' },
    metadata: {
      type: 'object',
      required: ['catalogId', 'version'],
      additionalProperties: false,
      properties: {
        catalogId: { type: 'string', minLength: 1, pattern: '^[a-z][a-z0-9-]*(\\.[a-z][a-z0-9-]*)+$' },
        version: { type: 'string', minLength: 1 },
        displayName: { $ref: '#/$defs/text' },
        description: { $ref: '#/$defs/text' }
      }
    },
    domains: {
      type: 'array',
      minItems: 1,
      items: {
        type: 'object',
        required: ['key', 'displayName', 'modules'],
        additionalProperties: false,
        properties: {
          key: { type: 'string', minLength: 1 },
          displayName: { $ref: '#/$defs/text' },
          description: { $ref: '#/$defs/text' },
          orderIndex: { type: 'number' },
          modules: {
            type: 'array',
            minItems: 1,
            items: {
              type: 'object',
              required: ['key', 'displayName', 'resources'],
              additionalProperties: false,
              properties: {
                key: { type: 'string', minLength: 1 },
                displayName: { $ref: '#/$defs/text' },
                description: { $ref: '#/$defs/text' },
                orderIndex: { type: 'number' },
                icon: { type: 'string' },
                entryPageKey: { type: 'string' },
                resources: {
                  type: 'array',
                  minItems: 1,
                  items: {
                    type: 'object',
                    required: ['code', 'displayName', 'group'],
                    additionalProperties: false,
                    properties: {
                      code: {
                        type: 'string',
                        pattern: '^[a-z][a-z0-9-]*(\\.[a-z][a-z0-9-]*)*:[a-z][a-z0-9-]*$'
                      },
                      displayName: { $ref: '#/$defs/text' },
                      description: { $ref: '#/$defs/text' },
                      group: { enum: ['view', 'operation'] },
                      orderIndex: { type: 'number' }
                    }
                  }
                }
              }
            }
          }
        }
      }
    }
  },
  $defs: {
    text: {
      type: 'object',
      minProperties: 1,
      additionalProperties: { type: 'string', minLength: 1 }
    }
  }
} as const
