import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";

export async function GET() {
  const key = process.env.OPENROUTER_API_KEY;
  const results: any = {
    key_present: !!key,
    key_length: key?.length ?? 0,
    key_prefix: key?.slice(0, 12) ?? "MISSING",
    timestamp: new Date().toISOString(),
    ai_test: null,
    db_test: null,
    chunk_test: null,
  };

  // 1. Test AI
  try {
    const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${key}`,
        "Content-Type": "application/json",
        "HTTP-Referer": "https://i-pass-ai-platform.vercel.app",
        "X-Title": "I-Pass-A"
      },
      body: JSON.stringify({
        model: "nvidia/nemotron-3-super-120b-a12b:free",
        messages: [{ role: "user", content: "Say hello" }],
        max_tokens: 10
      })
    });
    const data = await res.json();
    results.ai_test = res.ok ? { status: "OK", reply: data.choices?.[0]?.message?.content } : { status: res.status, error: JSON.stringify(data) };
  } catch (e: any) {
    results.ai_test = { status: "EXCEPTION", error: e.message };
  }

  // 2. Test DB
  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase.from("tutor_sessions").select("id, subject").limit(1);
    results.db_test = error ? { status: "ERROR", error: error.message } : { status: "OK", sample: data };
  } catch (e: any) {
    results.db_test = { status: "EXCEPTION", error: e.message };
  }

  // 3. Test chunk search
  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("curriculum_chunks")
      .select("id, subject, grade, topic")
      .eq("grade", "12")
      .limit(3);
    results.chunk_test = error ? { status: "ERROR", error: error.message } : { status: "OK", count: data?.length, sample: data };
  } catch (e: any) {
    results.chunk_test = { status: "EXCEPTION", error: e.message };
  }

  return NextResponse.json(results);
}
