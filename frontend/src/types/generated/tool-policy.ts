/* eslint-disable */
// FICHIER GÉNÉRÉ par scripts/gen-types.mjs depuis schemas/tool-policy.schema.json : ne pas éditer.
// Régénérer : npm run gen:types

/**
 * Permissions par nœud/agent (config/tool_policies.json). Un agent ne peut jamais modifier sa policy ; tout appel hors policy est refusé et journalisé.
 */
export interface ToolPolicy {
  schema_version: '2.0.0'
  /**
   * @minItems 1
   */
  policies: [
    {
      node_id: string
      allowed_tools: (
        | 'tavily_search'
        | 'exa_search'
        | 'firecrawl_search'
        | 'firecrawl_scrape'
        | 'firecrawl_map'
        | 'crawl4ai_scrape'
        | 'playwright_render'
        | 'http_get'
        | 'open_data_search'
        | 'open_data_lines'
        | 'llm_structured'
        | 'llm_vision'
        | 'goodbarber_read'
        | 'goodbarber_write'
        | 'filesystem_read'
        | 'filesystem_write_project'
      )[]
      /**
       * '*' = tout domaine public (SSRF toujours bloqué) ; 'registry' = uniquement les domaines du Source Registry.
       */
      allowed_domains?: string[]
      max_calls: number
      timeout_seconds: number
      max_retries: number
      max_input_tokens_per_call?: number | null
      max_cost_usd?: number | null
      write_access: boolean
      requires_human_approval: boolean
    } & {
      node_id: string
      allowed_tools: (
        | 'tavily_search'
        | 'exa_search'
        | 'firecrawl_search'
        | 'firecrawl_scrape'
        | 'firecrawl_map'
        | 'crawl4ai_scrape'
        | 'playwright_render'
        | 'http_get'
        | 'open_data_search'
        | 'open_data_lines'
        | 'llm_structured'
        | 'llm_vision'
        | 'goodbarber_read'
        | 'goodbarber_write'
        | 'filesystem_read'
        | 'filesystem_write_project'
      )[]
      /**
       * '*' = tout domaine public (SSRF toujours bloqué) ; 'registry' = uniquement les domaines du Source Registry.
       */
      allowed_domains?: string[]
      max_calls: number
      timeout_seconds: number
      max_retries: number
      max_input_tokens_per_call?: number | null
      max_cost_usd?: number | null
      write_access: boolean
      requires_human_approval: boolean
    },
    ...({
      node_id: string
      allowed_tools: (
        | 'tavily_search'
        | 'exa_search'
        | 'firecrawl_search'
        | 'firecrawl_scrape'
        | 'firecrawl_map'
        | 'crawl4ai_scrape'
        | 'playwright_render'
        | 'http_get'
        | 'open_data_search'
        | 'open_data_lines'
        | 'llm_structured'
        | 'llm_vision'
        | 'goodbarber_read'
        | 'goodbarber_write'
        | 'filesystem_read'
        | 'filesystem_write_project'
      )[]
      /**
       * '*' = tout domaine public (SSRF toujours bloqué) ; 'registry' = uniquement les domaines du Source Registry.
       */
      allowed_domains?: string[]
      max_calls: number
      timeout_seconds: number
      max_retries: number
      max_input_tokens_per_call?: number | null
      max_cost_usd?: number | null
      write_access: boolean
      requires_human_approval: boolean
    } & {
      node_id: string
      allowed_tools: (
        | 'tavily_search'
        | 'exa_search'
        | 'firecrawl_search'
        | 'firecrawl_scrape'
        | 'firecrawl_map'
        | 'crawl4ai_scrape'
        | 'playwright_render'
        | 'http_get'
        | 'open_data_search'
        | 'open_data_lines'
        | 'llm_structured'
        | 'llm_vision'
        | 'goodbarber_read'
        | 'goodbarber_write'
        | 'filesystem_read'
        | 'filesystem_write_project'
      )[]
      /**
       * '*' = tout domaine public (SSRF toujours bloqué) ; 'registry' = uniquement les domaines du Source Registry.
       */
      allowed_domains?: string[]
      max_calls: number
      timeout_seconds: number
      max_retries: number
      max_input_tokens_per_call?: number | null
      max_cost_usd?: number | null
      write_access: boolean
      requires_human_approval: boolean
    })[]
  ]
}
