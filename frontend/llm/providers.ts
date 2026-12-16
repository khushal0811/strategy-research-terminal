import { supabase } from '@/lib/supabaseClient'

const API = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:8000'

export interface Message {
  role: 'system' | 'user' | 'assistant'
  content: string
}

export interface LLMProvider {
  complete(messages: Message[], systemPrompt?: string, jsonMode?: boolean): Promise<string>
}

export class GroqProvider implements LLMProvider {
  private apiKey: string

  constructor(apiKey: string) {
    this.apiKey = apiKey
  }

  async complete(messages: Message[], systemPrompt?: string, jsonMode = true): Promise<string> {
    // The Groq key lives on the backend. We send the user's Supabase token, and the
    // backend verifies it, rate-limits per user, and forwards the request.
    const { data } = await supabase.auth.getSession()
    const token = data.session?.access_token
    if (!token) {
      throw new Error('Sign in to use the copilot.')
    }

    const response = await fetch(`${API}/api/llm/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        messages: messages.filter((m) => m.role !== 'system'),
        system_prompt: systemPrompt ?? messages.find((m) => m.role === 'system')?.content,
        json_mode: jsonMode,
        user_api_key: this.apiKey || undefined,
      }),
    })

    if (!response.ok) {
      let errText = 'Failed to reach the copilot service'
      try {
        const errJson = await response.json()
        if (typeof errJson?.detail === 'string') {
          errText = errJson.detail
        } else if (Array.isArray(errJson?.detail) && errJson.detail[0]?.msg) {
          errText = errJson.detail[0].msg
        }
      } catch {
        // Fallback
      }
      throw new Error(errText)
    }

    const result = await response.json()
    return result.content
  }
}

/**
 * Clean Markdown code blocks and parse JSON safely
 */
export function cleanAndParseJSON<T>(rawText: string): T {
  let cleaned = rawText.trim()

  // Strip starting ```json or ```
  if (cleaned.startsWith('```')) {
    const lines = cleaned.split('\n')
    if (lines[0].startsWith('```')) {
      lines.shift()
    }
    if (lines.length > 0 && lines[lines.length - 1].trim() === '```') {
      lines.pop()
    }
    cleaned = lines.join('\n').trim()
  }

  // Find first '{' or '[' and last '}' or ']'
  const firstBrace = cleaned.indexOf('{')
  const firstBracket = cleaned.indexOf('[')
  let startIdx = -1
  let endChar = ''

  if (firstBrace !== -1 && (firstBracket === -1 || firstBrace < firstBracket)) {
    startIdx = firstBrace
    endChar = '}'
  } else if (firstBracket !== -1) {
    startIdx = firstBracket
    endChar = ']'
  }

  if (startIdx !== -1) {
    const endIdx = cleaned.lastIndexOf(endChar)
    if (endIdx !== -1 && endIdx > startIdx) {
      cleaned = cleaned.slice(startIdx, endIdx + 1)
    }
  }

  return JSON.parse(cleaned) as T
}
