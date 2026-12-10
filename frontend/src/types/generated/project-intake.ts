/* eslint-disable */
// FICHIER GÉNÉRÉ par scripts/gen-types.mjs depuis schemas/project-intake.schema.json : ne pas éditer.
// Régénérer : npm run gen:types

import type { ProjectId, RunId, Timestamp } from './common'

/**
 * Entrée du système : nom, description, lien(s) ou références. Au moins un nom ou une URL est requis.
 */
export type ProjectIntake = (
  | {
      entity_name?: string
    }
  | {
      urls?: {
        [k: string]: unknown | undefined
      }
    }
) & {
  schema_version: '2.0.0'
  project_id: ProjectId
  created_at: Timestamp
  entity_name: string | null
  description?: string | null
  /**
   * @maxItems 20
   */
  urls:
    | []
    | [string]
    | [string, string]
    | [string, string, string]
    | [string, string, string, string]
    | [string, string, string, string, string]
    | [string, string, string, string, string, string]
    | [string, string, string, string, string, string, string]
    | [string, string, string, string, string, string, string, string]
    | [string, string, string, string, string, string, string, string, string]
    | [string, string, string, string, string, string, string, string, string, string]
    | [string, string, string, string, string, string, string, string, string, string, string]
    | [string, string, string, string, string, string, string, string, string, string, string, string]
    | [string, string, string, string, string, string, string, string, string, string, string, string, string]
    | [
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string
      ]
    | [
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string
      ]
    | [
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string
      ]
    | [
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string
      ]
    | [
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string
      ]
    | [
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string
      ]
    | [
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string
      ]
  /**
   * @maxItems 20
   */
  references?:
    | []
    | [
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        }
      ]
    | [
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        }
      ]
    | [
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        }
      ]
    | [
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        }
      ]
    | [
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        }
      ]
    | [
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        }
      ]
    | [
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        }
      ]
    | [
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        }
      ]
    | [
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        }
      ]
    | [
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        }
      ]
    | [
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        }
      ]
    | [
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        }
      ]
    | [
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        }
      ]
    | [
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        }
      ]
    | [
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        }
      ]
    | [
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        }
      ]
    | [
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        }
      ]
    | [
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        }
      ]
    | [
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        }
      ]
    | [
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        },
        {
          kind: 'url' | 'text' | 'social_handle' | 'open_data_dataset' | 'file_path'
          value: string
          note?: string | null
        }
      ]
  organization_type_hint?:
    'business' | 'public_body' | 'association' | 'public_figure' | 'event' | 'tourism' | 'other' | 'unknown'
  location_hint?: string | null
  country?: string | null
  language?: string | null
  run_settings: {
    /**
     * live = vrais appels ; replay = rejoue un run enregistré (démo sur scène).
     */
    mode: 'live' | 'replay'
    replay_run_id?: RunId | null
    /**
     * auto = aucune pause sauf seuils non atteints ; review_before_sync = une seule validation avant écriture GoodBarber (défaut) ; review_each_stage = pauses DNA + Blueprint + Sync.
     */
    autonomy: 'auto' | 'review_before_sync' | 'review_each_stage'
    limits_profile: 'demo' | 'full'
    max_cost_usd?: number | null
    /**
     * Identifiant de l'app/template GoodBarber créé manuellement (format observé lors du spike P01).
     */
    goodbarber_app_ref?: string | null
  }
}
