/** Application configuration JSON Schema (Draft 2020-12).
 * Kept in code so the runtime does not depend on repository file paths.
 * Mirrors schemas/config/application.schema.json. */
export const applicationSchema = {
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://schemas.comlino.example/v1/application.schema.json",
  "type": "object",
  "properties": {
    "schemaVersion": {
      "const": "1.0"
    },
    "application": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "minLength": 1
        },
        "name": {
          "type": "string",
          "minLength": 1
        },
        "realm": {
          "enum": [
            "admin",
            "portal",
            "standalone"
          ]
        },
        "profile": {
          "enum": [
            "dev",
            "unit",
            "test",
            "prod"
          ]
        },
        "defaultLocale": {
          "type": "string",
          "minLength": 1
        },
        "timezone": {
          "type": "string",
          "minLength": 1
        }
      },
      "required": [
        "id",
        "realm",
        "profile",
        "defaultLocale",
        "timezone"
      ],
      "additionalProperties": false
    },
    "server": {
      "type": "object",
      "properties": {
        "host": {
          "type": "string",
          "minLength": 1
        },
        "port": {
          "type": "integer",
          "minimum": 1,
          "maximum": 65535
        },
        "cors": {
          "type": "object",
          "properties": {
            "enabled": {
              "type": "boolean"
            },
            "origins": {
              "type": "array",
              "items": {
                "type": "string",
                "minLength": 1
              },
              "uniqueItems": true
            },
            "methods": {
              "type": "array",
              "items": {
                "enum": [
                  "GET",
                  "HEAD",
                  "POST",
                  "PUT",
                  "PATCH",
                  "DELETE",
                  "OPTIONS"
                ]
              },
              "uniqueItems": true
            },
            "allowedHeaders": {
              "type": "array",
              "items": {
                "type": "string",
                "minLength": 1
              },
              "uniqueItems": true
            },
            "exposedHeaders": {
              "type": "array",
              "items": {
                "type": "string",
                "minLength": 1
              },
              "uniqueItems": true
            },
            "credentials": {
              "type": "boolean"
            },
            "maxAge": {
              "type": "integer",
              "minimum": 0,
              "maximum": 86400
            }
          },
          "required": [
            "enabled",
            "origins",
            "credentials"
          ],
          "additionalProperties": false,
          "allOf": [
            {
              "if": {
                "properties": {
                  "credentials": {
                    "const": true
                  }
                }
              },
              "then": {
                "properties": {
                  "origins": {
                    "not": {
                      "contains": {
                        "const": "*"
                      }
                    }
                  }
                }
              }
            }
          ]
        },
        "trustedProxies": {
          "type": "array",
          "items": {
            "type": "string",
            "minLength": 1
          }
        }
      },
      "required": [
        "host",
        "port",
        "cors"
      ],
      "additionalProperties": false
    },
    "database": {
      "oneOf": [
        {
          "type": "object",
          "properties": {
            "driver": {
              "const": "sqlite"
            },
            "connection": {
              "type": "object",
              "properties": {
                "filename": {
                  "type": "string",
                  "minLength": 1
                }
              },
              "required": [
                "filename"
              ],
              "additionalProperties": false
            },
            "options": {
              "type": "object",
              "properties": {
                "journalMode": {
                  "enum": [
                    "WAL",
                    "DELETE"
                  ]
                },
                "busyTimeoutMs": {
                  "type": "integer",
                  "minimum": 0
                }
              },
              "required": [
                "journalMode",
                "busyTimeoutMs"
              ],
              "additionalProperties": false
            }
          },
          "required": [
            "driver",
            "connection",
            "options"
          ],
          "additionalProperties": false
        },
        {
          "type": "object",
          "properties": {
            "driver": {
              "enum": [
                "mysql",
                "postgresql"
              ]
            },
            "connection": {
              "type": "object",
              "properties": {
                "host": {
                  "type": "string",
                  "minLength": 1
                },
                "port": {
                  "type": "integer",
                  "minimum": 1,
                  "maximum": 65535
                },
                "database": {
                  "type": "string",
                  "minLength": 1
                },
                "user": {
                  "type": "string",
                  "minLength": 1
                },
                "password": {
                  "type": "string",
                  "minLength": 1
                },
                "tls": {
                  "type": "boolean"
                }
              },
              "required": [
                "host",
                "port",
                "database",
                "user",
                "password",
                "tls"
              ],
              "additionalProperties": false
            },
            "pool": {
              "type": "object",
              "properties": {
                "max": {
                  "type": "integer",
                  "minimum": 1,
                  "maximum": 200
                },
                "idleTimeoutMs": {
                  "type": "integer",
                  "minimum": 0
                },
                "connectTimeoutMs": {
                  "type": "integer",
                  "minimum": 1
                }
              },
              "required": [
                "max"
              ],
              "additionalProperties": false
            }
          },
          "required": [
            "driver",
            "connection",
            "pool"
          ],
          "additionalProperties": false
        }
      ]
    },
    "web": {
      "type": "object",
      "properties": {
        "enabled": {
          "type": "boolean"
        },
        "mode": {
          "enum": [
            "development",
            "production"
          ]
        },
        "resourceRoot": {
          "type": "string",
          "minLength": 1
        },
        "publicRoot": {
          "type": "string",
          "minLength": 1
        },
        "hmr": {
          "type": "boolean"
        },
        "modules": {
          "type": "array",
          "items": {
            "type": "string",
            "minLength": 1
          },
          "uniqueItems": true
        },
        "clientRoot": {
          "type": "string",
          "minLength": 1
        },
        "moduleAssetsPath": {
          "type": "string",
          "minLength": 1
        },
        "defaultLayout": {
          "type": "string",
          "minLength": 1
        },
        "loginPath": {
          "type": "string",
          "minLength": 1
        },
        "passwordChangePageId": {
          "type": "string",
          "minLength": 1
        }
      },
      "required": [
        "enabled",
        "mode",
        "resourceRoot",
        "publicRoot",
        "hmr",
        "modules"
      ],
      "additionalProperties": false
    },
    "logging": {
      "type": "object",
      "properties": {
        "level": {
          "enum": [
            "trace",
            "debug",
            "info",
            "warn",
            "error",
            "fatal"
          ]
        },
        "format": {
          "enum": [
            "pretty",
            "json"
          ]
        },
        "redact": {
          "type": "array",
          "items": {
            "type": "string",
            "minLength": 1
          },
          "uniqueItems": true
        }
      },
      "required": [
        "level",
        "format"
      ],
      "additionalProperties": false
    },
    "security": {
      "type": "object",
      "properties": {
        "defaultPolicy": {
          "const": "deny"
        },
        "requireAccessDeclaration": {
          "const": true
        },
        "csrf": {
          "type": "boolean"
        },
        "scopeHeaders": {
          "enum": [
            "any",
            "service-only"
          ]
        },
        "cookie": {
          "type": "object",
          "properties": {
            "secure": {
              "type": "boolean"
            },
            "httpOnly": {
              "const": true
            },
            "sameSite": {
              "enum": [
                "lax",
                "strict",
                "none"
              ]
            },
            "names": {
              "type": "object",
              "properties": {
                "session": {
                  "type": "string",
                  "minLength": 1,
                  "maxLength": 64,
                  "pattern": "^[A-Za-z0-9][A-Za-z0-9_.-]*$"
                },
                "csrf": {
                  "type": "string",
                  "minLength": 1,
                  "maxLength": 64,
                  "pattern": "^[A-Za-z0-9][A-Za-z0-9_.-]*$"
                },
                "tenant": {
                  "type": "string",
                  "minLength": 1,
                  "maxLength": 64,
                  "pattern": "^[A-Za-z0-9][A-Za-z0-9_.-]*$"
                },
                "workspace": {
                  "type": "string",
                  "minLength": 1,
                  "maxLength": 64,
                  "pattern": "^[A-Za-z0-9][A-Za-z0-9_.-]*$"
                },
                "project": {
                  "type": "string",
                  "minLength": 1,
                  "maxLength": 64,
                  "pattern": "^[A-Za-z0-9][A-Za-z0-9_.-]*$"
                }
              },
              "additionalProperties": false
            }
          },
          "required": [
            "secure",
            "httpOnly",
            "sameSite"
          ],
          "additionalProperties": false
        },
        "keyProvider": {
          "type": "object",
          "properties": {
            "type": {
              "enum": [
                "environment"
              ]
            },
            "reference": {
              "type": "string",
              "minLength": 1
            }
          },
          "required": [
            "type",
            "reference"
          ],
          "additionalProperties": false
        },
        "authKeyRef": {
          "type": "string",
          "minLength": 1
        },
        "masking": {
          "const": true
        },
        "otp": {
          "type": "object",
          "properties": {
            "enabled": {
              "type": "boolean"
            },
            "ttlSeconds": {
              "type": "integer",
              "minimum": 60,
              "maximum": 3600
            },
            "resendIntervalSeconds": {
              "type": "integer",
              "minimum": 0,
              "maximum": 600
            },
            "maxAttempts": {
              "type": "integer",
              "minimum": 1,
              "maximum": 20
            },
            "codeFormat": {
              "enum": [
                "numeric-4",
                "numeric-6",
                "numeric-8",
                "alphanumeric-6",
                "alphanumeric-8",
                "token"
              ]
            },
            "codeFormats": {
              "type": "object",
              "properties": {
                "register": {
                  "enum": [
                    "numeric-4",
                    "numeric-6",
                    "numeric-8",
                    "alphanumeric-6",
                    "alphanumeric-8",
                    "token"
                  ]
                },
                "password_reset": {
                  "enum": [
                    "numeric-4",
                    "numeric-6",
                    "numeric-8",
                    "alphanumeric-6",
                    "alphanumeric-8",
                    "token"
                  ]
                },
                "bind_email": {
                  "enum": [
                    "numeric-4",
                    "numeric-6",
                    "numeric-8",
                    "alphanumeric-6",
                    "alphanumeric-8",
                    "token"
                  ]
                },
                "bind_phone": {
                  "enum": [
                    "numeric-4",
                    "numeric-6",
                    "numeric-8",
                    "alphanumeric-6",
                    "alphanumeric-8",
                    "token"
                  ]
                }
              },
              "additionalProperties": false
            }
          },
          "additionalProperties": false
        }
      },
      "required": [
        "defaultPolicy",
        "requireAccessDeclaration",
        "csrf",
        "cookie",
        "keyProvider",
        "authKeyRef",
        "masking"
      ],
      "additionalProperties": false
    },
    "extensionsFile": {
      "type": "string",
      "minLength": 1
    },
    "lockFile": {
      "type": "string",
      "minLength": 1
    },
    "extensionsRoot": {
      "type": "string",
      "minLength": 1
    }
  },
  "required": [
    "schemaVersion",
    "application",
    "logging"
  ],
  "additionalProperties": false,
  "allOf": [
    {
      "if": {
        "properties": {
          "application": {
            "properties": {
              "profile": {
                "enum": [
                  "test",
                  "prod"
                ]
              }
            }
          }
        }
      },
      "then": {
        "properties": {
          "database": {
            "not": {
              "properties": {
                "driver": {
                  "const": "sqlite"
                }
              }
            }
          }
        }
      }
    },
    {
      "if": {
        "properties": {
          "application": {
            "properties": {
              "profile": {
                "const": "prod"
              }
            }
          }
        }
      },
      "then": {
        "properties": {
          "web": {
            "properties": {
              "mode": {
                "const": "production"
              },
              "hmr": {
                "const": false
              }
            }
          },
          "security": {
            "properties": {
              "cookie": {
                "properties": {
                  "secure": {
                    "const": true
                  }
                }
              }
            }
          }
        }
      }
    }
  ]
} as const
