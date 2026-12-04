/** Generated from schemas/config/extension-lock.schema.json. */
export const extensionLockSchema = {
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://schemas.comlino.example/v1/extension-lock.schema.json",
  "type": "object",
  "properties": {
    "schemaVersion": {
      "const": "1.0"
    },
    "revision": {
      "type": "string",
      "minLength": 1
    },
    "extensions": {
      "type": "array",
      "items": {
        "type": "object",
        "properties": {
          "id": {
            "type": "string",
            "minLength": 1,
            "pattern": "^[a-z][a-z0-9-]*(\\.[a-z][a-z0-9-]*)+$"
          },
          "version": {
            "type": "string",
            "minLength": 1,
            "pattern": "^\\d+\\.\\d+\\.\\d+(?:-[0-9A-Za-z.-]+)?(?:\\+[0-9A-Za-z.-]+)?$"
          },
          "digest": {
            "type": "string",
            "minLength": 1,
            "pattern": "^sha256:[0-9a-f]{64}$"
          },
          "source": {
            "type": "object",
            "properties": {
              "type": {
                "enum": [
                  "zip",
                  "tgz",
                  "git",
                  "npm",
                  "local"
                ]
              },
              "uri": {
                "type": "string",
                "minLength": 1
              },
              "commit": {
                "type": "string",
                "minLength": 1,
                "pattern": "^[0-9a-f]{40,64}$"
              },
              "integrity": {
                "type": "string",
                "minLength": 1
              }
            },
            "required": [
              "type",
              "uri"
            ],
            "additionalProperties": false,
            "allOf": [
              {
                "if": {
                  "properties": {
                    "type": {
                      "const": "git"
                    }
                  }
                },
                "then": {
                  "required": [
                    "commit"
                  ]
                }
              }
            ]
          },
          "targets": {
            "type": "array",
            "items": {
              "enum": [
                "admin",
                "portal",
                "standalone"
              ]
            },
            "minItems": 1,
            "uniqueItems": true
          },
          "dependencies": {
            "type": "object",
            "propertyNames": {
              "type": "string",
              "minLength": 1,
              "pattern": "^[a-z][a-z0-9-]*(\\.[a-z][a-z0-9-]*)+$"
            },
            "additionalProperties": {
              "type": "string",
              "minLength": 1,
              "pattern": "^\\d+\\.\\d+\\.\\d+(?:-[0-9A-Za-z.-]+)?(?:\\+[0-9A-Za-z.-]+)?$"
            }
          }
        },
        "required": [
          "id",
          "version",
          "digest",
          "source",
          "targets",
          "dependencies"
        ],
        "additionalProperties": false
      }
    }
  },
  "required": [
    "schemaVersion",
    "revision",
    "extensions"
  ],
  "additionalProperties": false
} as const
