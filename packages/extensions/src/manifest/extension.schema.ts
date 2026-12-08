/** Extension manifest JSON Schema (Draft 2020-12). Mirrors schemas/config/extension.schema.json. */
export const extensionSchema = {
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://schemas.comlino.example/v1/extension.schema.json",
  "type": "object",
  "properties": {
    "schemaVersion": {
      "const": "1.0"
    },
    "id": {
      "type": "string",
      "minLength": 1,
      "pattern": "^[a-z][a-z0-9-]*(\\.[a-z][a-z0-9-]*)+$"
    },
    "name": {
      "type": "string",
      "minLength": 1
    },
    "version": {
      "type": "string",
      "minLength": 1,
      "pattern": "^\\d+\\.\\d+\\.\\d+(?:-[0-9A-Za-z.-]+)?(?:\\+[0-9A-Za-z.-]+)?$"
    },
    "description": {
      "type": "string",
      "minLength": 1
    },
    "publisher": {
      "type": "string",
      "minLength": 1
    },
    "license": {
      "type": "string",
      "minLength": 1
    },
    "category": {
      "enum": [
        "foundation",
        "integration",
        "domain",
        "ui",
        "fullstack",
        "application"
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
    "compatibility": {
      "type": "object",
      "properties": {
        "comlino": {
          "type": "string",
          "minLength": 1
        },
        "cordis": {
          "type": "string",
          "minLength": 1
        },
        "pactor": {
          "type": "string",
          "minLength": 1
        },
        "databases": {
          "type": "array",
          "items": {
            "enum": [
              "sqlite",
              "mysql",
              "postgresql"
            ]
          },
          "minItems": 1,
          "uniqueItems": true
        }
      },
      "required": [
        "comlino",
        "databases"
      ],
      "additionalProperties": false
    },
    "dependencies": {
      "type": "object",
      "properties": {
        "extensions": {
          "type": "object",
          "propertyNames": {
            "type": "string",
            "minLength": 1,
            "pattern": "^[a-z][a-z0-9-]*(\\.[a-z][a-z0-9-]*)+$"
          },
          "additionalProperties": {
            "type": "string",
            "minLength": 1
          }
        },
        "optionalExtensions": {
          "type": "object",
          "propertyNames": {
            "type": "string",
            "minLength": 1,
            "pattern": "^[a-z][a-z0-9-]*(\\.[a-z][a-z0-9-]*)+$"
          },
          "additionalProperties": {
            "type": "string",
            "minLength": 1
          }
        }
      },
      "required": [],
      "additionalProperties": false
    },
    "backend": {
      "type": "object",
      "properties": {
        "contributions": {
          "type": "string",
          "minLength": 1,
          "pattern": "^\\./(?!.*(?:^|/)\\.\\.(?:/|$))[^\\\\]+$"
        },
        "components": {
          "type": "object",
          "properties": {
            "shared": {
              "type": "string",
              "minLength": 1,
              "pattern": "^\\./(?!.*(?:^|/)\\.\\.(?:/|$))[^\\\\]+$"
            },
            "admin": {
              "type": "string",
              "minLength": 1,
              "pattern": "^\\./(?!.*(?:^|/)\\.\\.(?:/|$))[^\\\\]+$"
            },
            "portal": {
              "type": "string",
              "minLength": 1,
              "pattern": "^\\./(?!.*(?:^|/)\\.\\.(?:/|$))[^\\\\]+$"
            },
            "standalone": {
              "type": "string",
              "minLength": 1,
              "pattern": "^\\./(?!.*(?:^|/)\\.\\.(?:/|$))[^\\\\]+$"
            }
          },
          "required": [],
          "additionalProperties": false,
          "minProperties": 1
        }
      },
      "required": [
        "contributions",
        "components"
      ],
      "additionalProperties": false
    },
    "frontend": {
      "type": "object",
      "properties": {
        "modules": {
          "type": "array",
          "items": {
            "type": "object",
            "properties": {
              "id": {
                "type": "string",
                "minLength": 1,
                "pattern": "^[a-z][a-z0-9-]*(\\.[a-z][a-z0-9-]*)*$",
                "description": "Pactor module id (manifest.id). Dots are optional: upstream modules use hyphenated ids such as pactor-app-profile."
              },
              "package": {
                "type": "string",
                "minLength": 1
              },
              "path": {
                "type": "string",
                "minLength": 1,
                "pattern": "^\\./(?!.*(?:^|/)\\.\\.(?:/|$))[^\\\\]+$"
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
              }
            },
            "required": [
              "id",
              "targets"
            ],
            "additionalProperties": false,
            "oneOf": [
              {
                "required": [
                  "package"
                ],
                "not": {
                  "required": [
                    "path"
                  ]
                }
              },
              {
                "required": [
                  "path"
                ],
                "not": {
                  "required": [
                    "package"
                  ]
                }
              }
            ]
          },
          "minItems": 1
        }
      },
      "required": [
        "modules"
      ],
      "additionalProperties": false
    },
    "persistence": {
      "type": "object",
      "properties": {
        "namespace": {
          "type": "string",
          "minLength": 1,
          "pattern": "^[a-z][a-z0-9_]*$"
        },
        "migrations": {
          "type": "string",
          "minLength": 1,
          "pattern": "^\\./(?!.*(?:^|/)\\.\\.(?:/|$))[^\\\\]+$"
        }
      },
      "required": [
        "namespace",
        "migrations"
      ],
      "additionalProperties": false
    },
    "configuration": {
      "type": "object",
      "properties": {
        "schema": {
          "type": "string",
          "minLength": 1,
          "pattern": "^\\./(?!.*(?:^|/)\\.\\.(?:/|$))[^\\\\]+$"
        },
        "defaults": {
          "type": "string",
          "minLength": 1,
          "pattern": "^\\./(?!.*(?:^|/)\\.\\.(?:/|$))[^\\\\]+$"
        }
      },
      "required": [
        "schema",
        "defaults"
      ],
      "additionalProperties": false
    },
    "lifecycle": {
      "type": "object",
      "properties": {
        "activation": {
          "const": "restart"
        },
        "preserveData": {
          "const": true
        }
      },
      "required": [
        "activation",
        "preserveData"
      ],
      "additionalProperties": false
    }
  },
  "required": [
    "schemaVersion",
    "id",
    "name",
    "version",
    "publisher",
    "targets",
    "compatibility",
    "lifecycle"
  ],
  "additionalProperties": false,
  "anyOf": [
    {
      "required": [
        "backend"
      ]
    },
    {
      "required": [
        "frontend"
      ]
    }
  ]
} as const
