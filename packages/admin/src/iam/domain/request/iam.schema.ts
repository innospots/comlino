/** JSON Schema for the matching request body. */
export const ROLE_UPDATE_SCHEMA = {
  type: 'object',
  properties: {
    name: { type: 'string' },
    description: { type: 'string' },
    status: { type: 'string', enum: ['ACTIVE', 'DISABLED'] }
  },
  additionalProperties: false
}

/** JSON Schema for the matching request body. */
export const GRANTS_SCHEMA = {
  type: 'object',
  required: ['grants'],
  properties: {
    grants: {
      type: 'array',
      items: {
        type: 'object',
        required: ['resourceKey'],
        properties: {
          resourceKey: { type: 'string' },
          effect: { type: 'string', enum: ['ALLOW', 'DENY'] },
          fieldPolicy: { type: 'object', additionalProperties: { type: 'string', enum: ['omit', 'mask', 'read'] } },
          // The Pactor permission panel echoes this opaque constraint token.
          constraintDefinition: { type: 'string' }
        },
        additionalProperties: false
      }
    }
  },
  additionalProperties: false
}

/** JSON Schema for the matching request body. */
export const BINDING_SCHEMA = {
  type: 'object',
  required: ['roleId', 'subjectType', 'subjectId', 'scope'],
  properties: {
    roleId: { type: 'string', minLength: 1 },
    subjectType: { type: 'string', enum: ['user', 'membership', 'service'] },
    subjectId: { type: 'string', minLength: 1 },
    scope: {
      type: 'object',
      required: ['type'],
      properties: {
        type: { type: 'string', enum: ['system', 'platform', 'tenant', 'workspace', 'project'] },
        tenantId: { type: 'string' },
        workspaceId: { type: 'string' },
        projectId: { type: 'string' }
      },
      additionalProperties: false
    },
    validFrom: { type: 'string', format: 'date-time' },
    validUntil: { type: 'string', format: 'date-time' }
  },
  additionalProperties: false
}

/** Request body for creating a role. */
export const ROLE_CREATE_SCHEMA = {
  type: 'object',
  required: ['code', 'name'],
  properties: { code: { type: 'string' }, name: { type: 'string' }, description: { type: 'string' } },
  additionalProperties: false
}

/** Request body for replacing a role's grants from a resource-key list. */
export const GRANT_KEYS_SCHEMA = {
  type: 'object',
  required: ['resourceKeys'],
  properties: {
    resourceKeys: { type: 'array', items: { type: 'string', minLength: 1 }, uniqueItems: true }
  },
  additionalProperties: false
}
