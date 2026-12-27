# AI

LIFEORA can ask an AI service (Gemini, ChatGPT, Claude or DeepSeek) through its own server function. So far there is a test page only. AI chat, plans from text or pictures, and automatic tasks do not exist yet.

**Status on 28 December 2026:** Gemini and ChatGPT have answered through the real services. Claude and DeepSeek are tested only with imitations.

## How a question travels

1. The page sends a feature's name and the text to the Supabase Edge Function `ai`, with the person's sign-in.
2. The function asks the sign-in service whose token it is, checks the request, and asks the database to count it. Without access, or past a limit, it stops here.
3. It sends LIFEORA's rules and the text, separately, to the chosen service.
4. The answer goes back as plain text. Only counts are stored: person, feature, time, status, model, tokens.

| Where | What |
|---|---|
| `supabase/functions/ai/handler.ts` | Sign-in, checks, limits, errors |
| `supabase/functions/ai/features.ts` | What the app may ask for, with its rules and sizes |
| `supabase/functions/ai/providers/` | `provider.ts` describes any AI service, one file per company knows its details, `services.ts` lists them |
| `supabase/migrations/20261228090000_ai_foundation.sql` | Access, limits, counts |
| `web/src/ai/` | The app's side: `api.ts` and the test page |

**A new feature:** add it to `features.ts` and call `createAiApi(client).ask('its_name', text)`. Pictures and answers as JSON are already part of `provider.ts`, but the function accepts neither from the app until a feature needs them.

**Another AI service:** add a file next to `gemini.ts`, a line in `services.ts`, and what people should know about it in `web/src/ai/services.ts`.

## The services

The app offers a service only while its key is among the server's secrets. Without a choice, the first one in this table with a key answers.

| Service | Name of the secret | Model | Price per million tokens (in / out) | What happens to the text |
|---|---|---|---|---|
| Gemini | `GEMINI_API_KEY` | `gemini-3.5-flash-lite` | [Free plan, or $0.30 / $2.50](https://ai.google.dev/gemini-api/docs/pricing) | [Free plan: used to improve products, people may read it](https://ai.google.dev/gemini-api/terms) |
| ChatGPT | `OPENAI_API_KEY` | `gpt-6-luna` | [$0.10 / $0.50](https://developers.openai.com/api/docs/pricing) | [Not used for training by default, kept up to 30 days](https://developers.openai.com/api/docs/guides/your-data) |
| Claude | `ANTHROPIC_API_KEY` | `claude-haiku-5-5` | [$0.10 / $0.50](https://platform.claude.com/docs/en/models/haiku-5-5/overview) | [Not used for training](https://www.anthropic.com/legal/commercial-terms), [deleted within 30 days](https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data) |
| DeepSeek | `DEEPSEEK_API_KEY` | `deepseek-flash` | [$0.15 / $0.60, twice that at peak hours](https://api-docs.deepseek.com/quick_start/pricing) | [Stored in China, may be used for training](https://cdn.deepseek.com/policies/en-US/deepseek-privacy-policy.html) |

Checked on 28 December 2026. No free plan was found for the last three; they need prepaid credit or a payment method. A ChatGPT Plus or Claude Pro subscription does not include them. Set a spending limit with each company as well: LIFEORA's own limits count requests, not money.

## Setting it up

Do this in order. Never write the key in a chat, an e-mail, a file of this project or `web/.env.local`.

1. **Database.** Apply the migration: `npx supabase db push --remote --dry-run`, then without `--dry-run`.
2. **Access.** In the Supabase dashboard, open SQL Editor and run this with your own address. Nobody has access before this.

   ```sql
   insert into private.ai_access (user_id)
   select id from auth.users where email = 'you@example.com'
   on conflict do nothing;
   select count(*) from private.ai_access;
   ```

   The result should be 1.
3. **Key.** In [Google AI Studio](https://aistudio.google.com/api-keys), create a key in a project without billing, so that it cannot cost anything. In the Supabase dashboard, open Edge Functions, Secrets, and add it with the name `GEMINI_API_KEY`. Keys of the other services go to the same place under the names in the table above; no new deployment is needed. Deleting a secret takes the service out of the app.
4. **Function.** `npx supabase functions deploy ai --use-api`
5. Sign in to LIFEORA and open Settings, AI test.

## Changing limits, or turning AI off

In the SQL Editor. It applies to the next request.

```sql
update private.ai_settings set user_per_day = 10, user_per_minute = 3, everyone_per_day = 200;
update private.ai_settings set enabled = false;  -- off for everyone
```

`everyone_per_day` should stay below the limit [AI Studio shows](https://aistudio.google.com/rate-limit) for `gemini-3.5-flash-lite`. The day starts at midnight in California, like Google's. A request that failed does not use up the person's own allowance, but counts for the other two limits.

## Before other people get access

Checked on 28 December 2026 in [Google's terms](https://ai.google.dev/gemini-api/terms):

- On the free plan Google may use questions and answers to improve its products, people may read them, and personal or confidential information must not be sent. So entries from LIFEORA must not be sent on the free plan.
- The API may not be used in apps directed at, or likely to be used by, people under 18.
- People in the European Economic Area, Switzerland and the United Kingdom may only be served on the paid plan.
- The terms describe the API as being for professional or business use, not consumer use. [Anthropic's](https://www.anthropic.com/legal/commercial-terms) say something similar. Clarify what this means for LIFEORA first.
- [OpenAI](https://openai.com/policies/services-agreement/) does not allow minors without their parents' consent.

Then update the privacy policy and the notice on the page.

## Protection against manipulated text

No filter reliably recognizes text that tries to give the AI orders. LIFEORA therefore limits what an answer can do: the model gets no tools and no entries, nothing it writes is run or saved, and the app shows it as plain text. Later features that suggest tasks or plans must ask the person before saving anything.
