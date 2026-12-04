/** Generated from schemas/config/extensions.schema.json. */
export const extensionsStateSchema = {
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://schemas.comlino.example/v1/extensions.schema.json",
  "type": "object",
  "properties": {
    "schemaVersion": {
      "const": "1.0"
    },
    "extensions": {
      "type": "object",
      "propertyNames": {
        "type": "string",
        "minLength": 1,
        "pattern": "^[a-z][a-z0-9-]*(\\.[a-z][a-z0-9-]*)+$"
      },
      "additionalProperties": {
        "type": "object",
        "properties": {
          "version": {
            "type": "string",
            "minLength": 1,
            "pattern": "^\\d+\\.\\d+\\.\\d+(?:-[0-9A-Za-z.-]+)?(?:\\+[0-9A-Za-z.-]+)?$"
          },
          "targets": {
            "type": "object",
            "properties": {
              "admin": {
                "type": "boolean"
              },
              "portal": {
                "type": "boolean"
              },
              "standalone": {
                "type": "boolean"
              }
            },
            "required": [],
            "additionalProperties": false,
            "minProperties": 1
          },
          "config": {
            "type": "object"
          }
        },
        "required": [
          "version",
          "targets"
        ],
        "additionalProperties": false
      }
    }
  },
  "required": [
    "schemaVersion",
    "extensions"
  ],
  "additionalProperties": false
} as const
