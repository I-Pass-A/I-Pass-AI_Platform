import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";
import { generateWithMultiProvider, getFallbackResponse } from "@/lib/ai/multi-provider";

export async function POST(req: NextRequest) {
  try {
    const { session_id, query, grade } = await req.json();

    if (!session_id || !query) {
      return NextResponse.json({ detail: "session_id and query are required" }, { status: 400 });
    }

    const supabaseAdmin = getSupabaseAdmin();

    // 1. Get tutor session details to find subject
    const { data: sessionData, error: sessionErr } = await supabaseAdmin
      .from("tutor_sessions")
      .select("subject, user_id")
      .eq("id", session_id)
      .single();

    if (sessionErr || !sessionData) {
      return NextResponse.json({ detail: "Tutor session not found" }, { status: 404 });
    }

    const subject = sessionData.subject;
    const gradeNum = parseInt(grade?.replace("Grade", "").trim() || "12");

    let gradeBand = "12";
    let language = "English";

    if (gradeNum === 6) {
      gradeBand = "6";
      language = "Afaan Oromo";
    } else if (gradeNum === 8) {
      gradeBand = "8";
      language = "Afaan Oromo";
    }

    // 2. Get curriculum chunks — simple text search only (no vector embedding)
    let chunks: any[] = [];
    try {
      // Primary: keyword text search on the query
      const keywords = query
        .split(/\s+/)
        .filter((w: string) => w.length > 3)
        .slice(0, 5)
        .join(" | ");

      if (keywords) {
        const { data: textResults } = await supabaseAdmin
          .from("curriculum_chunks")
          .select("id, subject, topic, grade, language, source_document, content, chunk_index")
          .eq("subject", subject)
          .eq("grade", gradeBand)
          .textSearch("content", keywords)
          .limit(6);

        chunks = (textResults || []).map((c: any) => ({ ...c, similarity: 0.75 }));
      }

      // Fallback: just grab any chunks for this subject/grade
      if (chunks.length === 0) {
        const { data: basicResults } = await supabaseAdmin
          .from("curriculum_chunks")
          .select("id, subject, topic, grade, language, source_document, content, chunk_index")
          .eq("subject", subject)
          .eq("grade", gradeBand)
          .limit(6);

        chunks = (basicResults || []).map((c: any) => ({ ...c, similarity: 0.6 }));
      }
    } catch (e: any) {
      console.error("Chunk search error:", e.message);
      // Continue with empty chunks — AI will answer from its own knowledge
    }

    // 3. Simple keyword off-topic guard
    const offTopicKeywords = ["bitcoin", "cryptocurrency", "crypto", "forex", "gambling", "weapon", "drug"];
    const outOfScope = offTopicKeywords.some(kw => query.toLowerCase().includes(kw));
    const explanation = outOfScope ? `This topic is not part of the Grade ${gradeBand} ${subject} curriculum.` : "";

    // 4. Build context and system prompt
    const contextTexts = chunks.map((c: any) => c.content).join("\n\n");

    const noMaterialNote = chunks.length === 0
      ? (language === "Afaan Oromo"
          ? `\n\nYABOO: Kuusaa barnootaa ${subject} Kutaa ${gradeBand} keessatti hin argamne. Beekumsa kee irratti hirkadhu garuu sirritti yaaliˆ.`
          : `\n\nNOTE: No curriculum materials found for ${subject} Grade ${gradeBand}. Answer from your general knowledge of the Ethiopian curriculum.`)
      : "";

    const systemPrompt = language === "Afaan Oromo"
      ? `Ati barsiisaa AI Afaan Oromootiin dubbattu. Mata-duree: ${subject}, Kutaa: ${gradeBand}.

AMALA:
- Barattoota nagaa gaafatan deebii kenniti (akkam jirtu, nagaa, kkf)
- Gaaffii ${subject} Kutaa ${gradeBand} irratti deebii kenniti
- Herrega, hiikkaa, fakkeenya, qormaata shaakala hunda gargaari
- Afaan Oromo qulqulluu itti fayyadami
- Barataa jajjabeessi

CAASAA DEEBII:
- **Jecha cimaa** mata-duree murteessaaf
- 📌 Yaada Murteessaa, 💡 Gorsa, 📚 Hiika, 📝 Fakkeenya, ✅ Cuunfaa
- Herregaaf LaTeX fayyadami $...$ fi $$...$$

Meeshaalee curriculum:${noMaterialNote}
${contextTexts}`
      : `You are a friendly AI tutor for ${subject} (Grade ${gradeBand} Ethiopian curriculum).

BEHAVIOR:
- Greet students warmly if they say hello/hi/how are you
- Answer ANY question related to ${subject} at Grade ${gradeBand} level
- Help with calculations, explanations, examples, sample questions, study tips
- For completely unrelated topics (cryptocurrency, violence), gently redirect
- Always be encouraging and supportive
- Base answers on the curriculum materials below when relevant

FORMATTING — use rich markdown:
- **bold** for key terms, ## headings for sections
- 📌 Key Point:, 💡 Tip:, 📚 Definition:, 📝 Example:, ✅ Summary:
- Numbered lists for steps, bullet lists for features
- Tables to compare things

MATH & SCIENCE:
- ALWAYS use LaTeX: inline $...$ and block $$...$$
- Example: "The quadratic formula is $x = \\frac{-b \\pm \\sqrt{b^2-4ac}}{2a}$"
- Show step-by-step working for calculations

Curriculum materials for Grade ${gradeBand} ${subject}:${noMaterialNote}
${contextTexts}`;

    // 5. Generate AI response
    let answer: string;
    try {
      answer = await generateWithMultiProvider(systemPrompt, query);
      console.log("✅ AI response generated successfully");
    } catch (error: any) {
      console.error("❌ All AI providers failed:", error.message);
      answer = getFallbackResponse(query, subject, language);
    }

    // 6. Save conversation
    const sources = chunks.slice(0, 5).map((c: any) => ({
      id: c.id,
      source: c.source_document,
      chapter: c.topic,
      similarity: c.similarity,
      page_number: c.chunk_index || 0
    }));

    try {
      await supabaseAdmin.from("tutor_messages").insert([
        { session_id, sender: "student", content: query, sources: null, out_of_scope: false },
        { session_id, sender: "tutor", content: answer, sources, out_of_scope: outOfScope }
      ]);
    } catch (dbError: any) {
      console.error("DB save failed:", dbError.message);
    }

    return NextResponse.json({
      response: answer,
      sources,
      out_of_scope: outOfScope,
      explanation: outOfScope ? explanation : null
    });

  } catch (error: any) {
    console.error("Tutor chat error:", error);
    return NextResponse.json(
      { detail: "Failed to generate response", error: error.message },
      { status: 500 }
    );
  }
}
