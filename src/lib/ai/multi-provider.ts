/**
 * OpenRouter-Only AI Service
 * Uses ONLY free models — no paid models in the fallback chain
 */

interface AIProvider {
  name: string;
  model: string;
  call: (messages: any[], jsonMode?: boolean) => Promise<string>;
  timeout: number;
}

async function callOpenRouter(
  messages: any[],
  model: string,
  providerName: string,
  jsonMode = false
): Promise<string> {
  const body: any = {
    model,
    messages,
    max_tokens: 800,   // Keep low — free tier has token budget limits
    temperature: 0.3,
  };

  if (jsonMode) {
    body.response_format = { type: "json_object" };
  }

  const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${process.env.OPENROUTER_API_KEY}`,
      "Content-Type": "application/json",
      "HTTP-Referer": process.env.NEXT_PUBLIC_APP_URL || "https://i-pass-ai-platform.vercel.app",
      "X-Title": "I-Pass-A Tutor"
    },
    body: JSON.stringify(body)
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`${providerName} API error: ${response.status} - ${errorText}`);
  }

  const data = await response.json();
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error(`${providerName} returned empty response`);
  return content;
}

// ONLY free models — verified September 2026
// No paid models (no claude, no gpt-4o-mini, no gpt-4o)
const AI_PROVIDERS: AIProvider[] = [
  {
    // Auto-router: OpenRouter picks the best available free model
    name: "OpenRouter-Auto-Free",
    model: "openrouter/free",
    call: (messages, jsonMode) => callOpenRouter(messages, "openrouter/free", "OpenRouter-Auto-Free", jsonMode),
    timeout: 25000
  },
  {
    name: "Nvidia-Nemotron-Super",
    model: "nvidia/nemotron-3-super-120b-a12b:free",
    call: (messages, jsonMode) => callOpenRouter(messages, "nvidia/nemotron-3-super-120b-a12b:free", "Nvidia-Nemotron-Super", jsonMode),
    timeout: 25000
  },
  {
    name: "Nvidia-Nemotron-Ultra",
    model: "nvidia/nemotron-3-ultra-550b-a55b:free",
    call: (messages, jsonMode) => callOpenRouter(messages, "nvidia/nemotron-3-ultra-550b-a55b:free", "Nvidia-Nemotron-Ultra", jsonMode),
    timeout: 25000
  },
  {
    name: "Nvidia-Nemotron-Lightning",
    model: "nvidia/nemotron-3.5-lightning:free",
    call: (messages, jsonMode) => callOpenRouter(messages, "nvidia/nemotron-3.5-lightning:free", "Nvidia-Nemotron-Lightning", jsonMode),
    timeout: 25000
  },
  {
    name: "Gemma-4-31B",
    model: "google/gemma-4-31b-it:free",
    call: (messages, jsonMode) => callOpenRouter(messages, "google/gemma-4-31b-it:free", "Gemma-4-31B", jsonMode),
    timeout: 25000
  },
  {
    name: "Gemma-4-26B",
    model: "google/gemma-4-26b-a4b-it:free",
    call: (messages, jsonMode) => callOpenRouter(messages, "google/gemma-4-26b-a4b-it:free", "Gemma-4-26B", jsonMode),
    timeout: 25000
  },
  {
    name: "Inkling",
    model: "thinkingmachines/inkling:free",
    call: (messages, jsonMode) => callOpenRouter(messages, "thinkingmachines/inkling:free", "Inkling", jsonMode),
    timeout: 25000
  },
  {
    name: "Laguna-S",
    model: "poolside/laguna-s-2.1:free",
    call: (messages, jsonMode) => callOpenRouter(messages, "poolside/laguna-s-2.1:free", "Laguna-S", jsonMode),
    timeout: 25000
  },
];

/**
 * Generate AI response — tries free models in order, stops at first success
 */
export async function generateWithMultiProvider(
  systemPrompt: string,
  userPrompt: string,
  jsonMode = false
): Promise<string> {
  const messages = [
    { role: "system", content: systemPrompt },
    { role: "user", content: userPrompt }
  ];

  let lastError: Error | null = null;

  for (const provider of AI_PROVIDERS) {
    try {
      console.log(`🚀 Trying ${provider.name}...`);
      const response = await Promise.race([
        provider.call(messages, jsonMode),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error(`${provider.name} timeout`)), provider.timeout)
        )
      ]);
      console.log(`✅ ${provider.name} succeeded`);
      return response;
    } catch (error: any) {
      lastError = error;
      console.log(`❌ ${provider.name} failed: ${error.message}`);
      continue;
    }
  }

  throw new Error(`All AI models failed. Last error: ${lastError?.message}`);
}

/**
 * Quick scope check — uses free auto-router, 5s timeout
 */
export async function quickScopeCheck(
  scopePrompt: string
): Promise<{ out_of_scope: boolean; explanation: string }> {
  try {
    const messages = [
      {
        role: "system",
        content: "You are a curriculum scope checker. Respond ONLY with valid JSON: {\"out_of_scope\": boolean, \"explanation\": \"text\"}"
      },
      { role: "user", content: scopePrompt }
    ];
    const response = await Promise.race([
      callOpenRouter(messages, "openrouter/free", "ScopeCheck"),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("Scope check timeout")), 5000)
      )
    ]);
    return JSON.parse(response);
  } catch {
    return { out_of_scope: false, explanation: "Scope check unavailable" };
  }
}

/**
 * Fallback when ALL providers fail
 */
export function getFallbackResponse(
  query: string,
  subject: string,
  language: string
): string {
  if (language === "Afaan Oromo") {
    return `Dhiifama, yeroo ammaa tajaajilli AI hin argamne. Gaaffii kee "${query}" irratti:\n\n• Kitaaba barumsa keessan ilaali\n• Barsiisaa kee gaafadhu\n• Yeroo muraasa booda deebi'ii yaali`;
  }
  return `Sorry, the AI tutoring service is temporarily unavailable. For "${query}" about ${subject}:\n\n• Check your textbook\n• Ask your teacher\n• Try again in a few minutes`;
}
