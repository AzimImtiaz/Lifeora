/** What people should know about each AI service before they write to it. Checked on 28 December 2026; sources are in docs/ai.md. */
export const SERVICES: Record<
  string,
  {
    name: string
    company: string
    note: string
    /** Entries may go to it, because it does not learn from what it gets. */ entries?: true
  }
> = {
  gemini: {
    name: 'Gemini',
    company: 'Google',
    note: 'On the free plan Google may use questions and answers to improve its products, and people at Google may read them.',
  },
  chatgpt: {
    name: 'ChatGPT',
    company: 'OpenAI',
    entries: true,
    note: 'OpenAI does not use questions and answers to train its models by default, and keeps them for up to 30 days to detect abuse.',
  },
  claude: {
    name: 'Claude',
    company: 'Anthropic',
    entries: true,
    note: 'Anthropic does not use questions and answers to train its models, and deletes them within 30 days, or later if they break its rules.',
  },
  deepseek: {
    name: 'DeepSeek',
    company: 'DeepSeek',
    note: 'DeepSeek stores questions and answers in China, may use them to train its models, and names no date for deleting them.',
  },
}
