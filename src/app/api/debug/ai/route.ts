import { NextResponse } from "next/server";

export async function GET() {
  const key = process.env.OPENROUTER_API_KEY;
  const results: any = {
    key_present: !!key,
    key_length: key?.length ?? 0,
    key_prefix: key?.slice(0, 12) ?? "MISSING",
    timestamp: new Date().toISOString(),
    tests: []
  };

  if (!key) {
    return NextResponse.json({ ...results, error: "OPENROUTER_API_KEY is not set" });
  }

  // Test one model directly
  try {
    const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${key}`,
        "Content-Type": "application/json",
        "HTTP-Referer": process.env.NEXT_PUBLIC_APP_URL || "https://i-pass-ai-platform.vercel.app",
        "X-Title": "I-Pass-A"
      },
      body: JSON.stringify({
        model: "nvidia/nemotron-3-super-120b-a12b:free",
        messages: [{ role: "user", content: "Say hello in 3 words" }],
        max_tokens: 20
      })
    });

    const text = await res.text();
    if (res.ok) {
      const data = JSON.parse(text);
      results.tests.push({ model: "nemotron-super", status: "OK", reply: data.choices?.[0]?.message?.content });
    } else {
      results.tests.push({ model: "nemotron-super", status: res.status, error: text });
    }
  } catch (e: any) {
    results.tests.push({ model: "nemotron-super", status: "EXCEPTION", error: e.message });
  }

  // Test openrouter/free router
  try {
    const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${key}`,
        "Content-Type": "application/json",
        "HTTP-Referer": process.env.NEXT_PUBLIC_APP_URL || "https://i-pass-ai-platform.vercel.app",
        "X-Title": "I-Pass-A"
      },
      body: JSON.stringify({
        model: "openrouter/free",
        messages: [{ role: "user", content: "Say hello in 3 words" }],
        max_tokens: 20
      })
    });

    const text = await res.text();
    if (res.ok) {
      const data = JSON.parse(text);
      results.tests.push({ model: "openrouter/free", status: "OK", reply: data.choices?.[0]?.message?.content });
    } else {
      results.tests.push({ model: "openrouter/free", status: res.status, error: text });
    }
  } catch (e: any) {
    results.tests.push({ model: "openrouter/free", status: "EXCEPTION", error: e.message });
  }

  return NextResponse.json(results);
}
