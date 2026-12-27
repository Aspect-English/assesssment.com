import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
    },
  });

// Audio is the only source of the student's words. Do not feed the full read-aloud
// passage or invented example phrases to either recognition pass.
const VERBATIM_PROMPT = "English exam candidate recording. Transcribe only what is spoken, in its original language. For English speech, output English, never a Chinese translation. Preserve every audible word in order, including repeated phrases, fillers, stutters, false starts, incomplete sentences, mispronounced or nonstandard wording and self-corrections. Do not correct grammar, complete sentences, insert a missing word, copy exam text, or add a summary. Listen through the end. Do not guess inaudible words.";
const VERIFY_PROMPT = "Listen independently from start to finish. Return the actual spoken words, not a translation or a corrected answer. Keep the student's English in English. Include repeated words, hesitations, unfinished phrases, grammatical errors, and the final audible words. Omit words not heard.";

function configureRecognition(form: FormData, model: string, prompt: string) {
  form.append("model", model);
  if (model === "gpt-transcribe") form.append("languages[]", "en");
  else form.append("language", "en");
  form.append("response_format", "json");
  if (!model.includes("diarize")) form.append("prompt", prompt);
  if (model === "gpt-transcribe" || /^gpt-4o-(?:mini-)?transcribe(?:$|-\d)/.test(model)) {
    form.append("include[]", "logprobs");
  }
}
function transcriptKey(text: string) {
  return text.normalize("NFKC").toLowerCase().replace(/[\p{P}\p{S}]+/gu, " ").replace(/\s+/g, " ").trim();
}
function predominantlyCjk(text: string) {
  const cjk = (text.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/gu) || []).length;
  const latin = (text.match(/[a-z]/gi) || []).length;
  return cjk > 0 && cjk * 2 >= latin;
}
function hasLowConfidence(result: any) {
  const logs = Array.isArray(result?.logprobs) ? result.logprobs
    .map((x: any) => x?.logprob).filter((x: unknown) => typeof x === "number" && Number.isFinite(x)) : [];
  // Heuristic review flag only; token probabilities are not an accuracy score.
  return logs.length >= 3 && logs.filter((x: number) => x < -1.5).length / logs.length >= 0.15;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", {
      headers: corsHeaders,
    });
  }

  if (req.method !== "POST") {
    return json(
      { error: "Method not allowed" },
      405,
    );
  }

  try {
    console.log("STEP 1: request received");

    const openaiKey =
      Deno.env.get("OPENAI_API_KEY");

    const body = await req.json();

    const responseId = body?.responseId;
    const legacyAudioUrl = body?.audioUrl;

    console.log(
      "STEP 2: responseId =",
      responseId,
    );

    let audioBlob: Blob;
    let filename = "recording.webm";

    let responseRecord: any = null;
    let questionRecord: any = null;

    let userId: string | null = null;
    let admin: any = null;

    if (responseId) {
      const url =
        Deno.env.get("SUPABASE_URL");

      const anon =
        Deno.env.get(
          "SUPABASE_ANON_KEY",
        );

      const service =
        Deno.env.get(
          "SUPABASE_SERVICE_ROLE_KEY",
        );

      if (!url || !anon || !service) {
        throw new Error(
          "Supabase server secrets are incomplete.",
        );
      }

      const authHeader =
        req.headers.get(
          "Authorization",
        ) || "";

      const userClient =
        createClient(url, anon, {
          global: {
            headers: {
              Authorization:
                authHeader,
            },
          },
        });

      admin =
        createClient(url, service);

      const {
        data: userData,
        error: userError,
      } =
        await userClient.auth.getUser();

      if (userError) {
        console.error(
          "AUTH ERROR:",
          userError,
        );
      }

      if (!userData.user) {
        return json(
          {
            error:
              "Authentication required.",
          },
          401,
        );
      }

      userId = userData.user.id;

      console.log(
        "STEP 3: authenticated user =",
        userId,
      );

      const {
        data: profile,
        error: profileError,
      } =
        await admin
          .from("profiles")
          .select(
            "id,role,status",
          )
          .eq("id", userId)
          .single();

      if (profileError) {
        throw profileError;
      }

      if (
        !profile ||
        profile.status !== "active" ||
        !["teacher", "admin"].includes(
          profile.role,
        )
      ) {
        return json(
          {
            error:
              "Teacher access required.",
          },
          403,
        );
      }

      console.log(
        "STEP 4: teacher verified",
      );

      const {
        data: record,
        error: recordError,
      } =
        await admin
          .from("responses")
          .select(
            `
            id,
            session_id,
            question_id,
            question_order,
            recording_bucket,
            recording_path,
            mime_type
          `,
          )
          .eq("id", responseId)
          .single();

      if (recordError) {
        throw recordError;
      }

      if (!record) {
        return json(
          {
            error:
              "Response record not found.",
          },
          404,
        );
      }

      if (!record.recording_path) {
        return json(
          {
            error:
              "此作答沒有可轉錄的錄音檔。",
          },
          400,
        );
      }

      // 老師人工確認逐字稿：沿用同一身分驗證與 responseId 權限檢查。
      // 不再呼叫 OpenAI，也不需要下載錄音。
      if (body?.action === "confirm_transcript") {
        const confirmedText = typeof body?.transcript === "string" ? body.transcript.trim() : "";
        if (!confirmedText || confirmedText.length > 20000) {
          return json({ error: "確認版逐字稿必須介於 1 至 20000 字元。" }, 400);
        }
        const { data: saved, error: saveError } = await admin
          .from("ai_assessments")
          .upsert({
            session_id: record.session_id,
            response_id: record.id,
            question_id: record.question_id,
            question_order: record.question_order,
            transcript: confirmedText,
            transcription_model: "teacher_confirmed",
            verification_warning: null,
            requested_by: userId,
            error_message: null,
          }, { onConflict: "response_id" })
          .select("*").single();
        if (saveError) throw saveError;
        return json({ transcript: confirmedText, assessment: saved, confirmed: true });
      }

      // Do not accidentally overwrite teacher-confirmed text on a background or stale request.
      const {data: previous, error: previousError} = await admin.from("ai_assessments")
        .select("transcription_model").eq("response_id", record.id).maybeSingle();
      if (previousError) throw previousError;
      if (previous?.transcription_model === "teacher_confirmed" && body?.replaceConfirmed !== true) {
        return json({error:"已有老師核對版，請明確確認後再重新轉換。"},409);
      }
      responseRecord = record;

      console.log(
        "STEP 5: response record found",
      );

      // Keep question metadata for diagnostics only; never use the prompt as a transcription source.
      if (record.question_id) {
        const {
          data: question,
          error: questionError,
        } =
          await admin
            .from("question_bank")
            .select(
              `
              id,
              question_code,
              section_type,
              question_type,
              title,
              directions,
              passage,
              prompt
            `,
            )
            .eq("id", record.question_id)
            .maybeSingle();

        if (questionError) {
          // 題目 context 不是轉錄必要條件，
          // 查詢失敗仍繼續使用純音檔轉錄。
          console.warn(
            "QUESTION CONTEXT WARNING:",
            questionError.message,
          );
        } else if (question) {
          questionRecord = question;

          console.log(
            "STEP 5A: question context found =",
            question.question_code,
            question.question_type,
          );
        } else {
          console.warn(
            "STEP 5A: no question_bank row found",
          );
        }
      }

      const bucket =
        record.recording_bucket ||
        "speaking-recordings";

      const {
        data: audio,
        error: audioError,
      } =
        await admin.storage
          .from(bucket)
          .download(
            record.recording_path,
          );

      if (audioError || !audio) {
        throw new Error(
          audioError?.message ||
            "Unable to download recording.",
        );
      }

      audioBlob = audio;

      if (audioBlob.size < 1000) {
        throw new Error("錄音檔過小，請確認學生錄音是否完整上傳。");
      }

      console.log(
        "STEP 6: audio downloaded",
        audioBlob.size,
      );

      const extension =
        record.mime_type?.includes(
          "mp4",
        )
          ? "m4a"
          : record.mime_type?.includes(
                "mpeg",
              )
            ? "mp3"
            : record.mime_type?.includes(
                  "wav",
                )
              ? "wav"
              : "webm";

      filename =
        `student-response.${extension}`;
    } else if (legacyAudioUrl) {
      const audioResponse =
        await fetch(legacyAudioUrl);

      if (!audioResponse.ok) {
        throw new Error(
          "無法下載題目音檔",
        );
      }

      audioBlob =
        await audioResponse.blob();

      filename =
        "question-audio.mp3";
    } else {
      throw new Error(
        "缺少 responseId 或 audioUrl",
      );
    }

    if (!openaiKey) throw new Error("OPENAI_API_KEY 尚未設定");
    if (audioBlob.size > 25 * 1024 * 1024) {
      throw new Error("錄音檔超過 25 MB，請先壓縮或分段處理。");
    }

    const transcriptionModel =
      Deno.env.get(
        "OPENAI_TRANSCRIPTION_MODEL",
      ) ||
      "gpt-4o-transcribe";

    console.log(
      "STEP 7: calling OpenAI",
      transcriptionModel,
    );

    const form =
      new FormData();

    form.append(
      "file",
      new File(
        [audioBlob],
        filename,
        {
          type:
            audioBlob.type ||
            "audio/webm",
        },
      ),
    );

    configureRecognition(form, transcriptionModel, VERBATIM_PROMPT);

    const response =
      await fetch(
        "https://api.openai.com/v1/audio/transcriptions",
        {
          method: "POST",
          headers: {
            Authorization:
              `Bearer ${openaiKey}`,
          },
          body: form,
          signal: AbortSignal.timeout(60000),
        },
      );

    const result =
      await response.json();

    console.log(
      "STEP 8: OpenAI status =",
      response.status,
    );

    if (!response.ok) {
      throw new Error(
        result?.error?.message ||
          "轉錄 API 發生錯誤",
      );
    }

    const transcript =
      String(
        result?.text || "",
      ).trim();

    console.log(
      "STEP 9: transcript length =",
      transcript.length,
    );

    if (!transcript) {
      throw new Error(
        "轉錄結果為空白",
      );
    }

    // Keep the two recognition results independent, never concatenate/rewrite them.
    const warnings: string[] = [];
    if (predominantlyCjk(transcript)) warnings.push("主要辨識結果出現非預期的中文／日文文字，請播放錄音確認是否為翻譯或實際語音。");
    if (hasLowConfidence(result)) warnings.push("部分語音辨識信心偏低，請核對漏字與重複字句。");
    let verificationTranscript: string | null = null;
    if (responseRecord && Deno.env.get("TRANSCRIPTION_SECOND_PASS") === "true") {
      try {
        const verificationForm = new FormData();
        verificationForm.append("file", new File([audioBlob], filename, {type: audioBlob.type || "audio/webm"}));
        const verificationModel = Deno.env.get("TRANSCRIPTION_VERIFICATION_MODEL") || transcriptionModel;
        configureRecognition(verificationForm, verificationModel, VERIFY_PROMPT);
        const verificationResponse = await fetch("https://api.openai.com/v1/audio/transcriptions", {
          method:"POST", headers:{Authorization:`Bearer ${openaiKey}`}, body:verificationForm,
          signal: AbortSignal.timeout(60000)
        });
        const verificationResult = await verificationResponse.json();
        if (!verificationResponse.ok) throw new Error("Second pass failed");
        verificationTranscript = String(verificationResult?.text || "").trim() || null;
        if (!verificationTranscript) warnings.push("第二次辨識沒有文字，請播放原始錄音核對。");
        else {
          if (predominantlyCjk(verificationTranscript)) warnings.push("第二次辨識出現非預期的中文／日文文字；請勿當成英文逐字稿。");
          if (transcriptKey(verificationTranscript) !== transcriptKey(transcript)) warnings.push("兩次辨識結果不同，請老師播放原始錄音核對。");
          if (hasLowConfidence(verificationResult)) warnings.push("第二次辨識部分語音信心偏低。");
        }
      } catch (verificationError) {
        console.warn("SECOND PASS WARNING:", verificationError);
        warnings.push("第二次辨識未成功；已保留第一次結果。");
      }
    }
    const verificationWarning = warnings.join(" ") || null;

    let assessment = null;

    if (
      responseRecord &&
      admin &&
      userId
    ) {
      const {data: latest, error: latestError} = await admin.from("ai_assessments")
        .select("transcription_model").eq("response_id", responseRecord.id).maybeSingle();
      if (latestError) throw latestError;
      if (latest?.transcription_model === "teacher_confirmed" && body?.replaceConfirmed !== true) {
        return json({error:"辨識期間已有老師核對版，請重新載入。"},409);
      }
      const {
        data: saved,
        error: saveError,
      } =
        await admin
          .from(
            "ai_assessments",
          )
          .upsert(
            {
              session_id:
                responseRecord.session_id,

              response_id:
                responseRecord.id,

              question_id:
                responseRecord.question_id,

              question_order:
                responseRecord.question_order,

              transcript,
              verification_transcript: verificationTranscript,
              verification_warning: verificationWarning,

              transcription_model:
                transcriptionModel,

              requested_by:
                userId,

              error_message:
                null,
            },
            {
              onConflict:
                "response_id",
            },
          )
          .select("*")
          .single();

      if (saveError) {
        throw saveError;
      }

      assessment = saved;

      console.log(
        "STEP 10: transcript saved",
      );
    }

    return json({
      text: transcript,
      transcript,
      assessment,
      verificationTranscript,
      verificationWarning,
      transcriptionMode: "strict_verbatim_rc93",

      // RC9.3 never sends the reference passage to the transcription API.
      contextUsed: false,

      questionCode:
        questionRecord?.question_code ||
        null,

      questionType:
        questionRecord?.question_type ||
        null,
    });
  } catch (error) {
    console.error(
      "TRANSCRIBE ERROR:",
      error,
    );

    return json(
      {
        error:
          error instanceof Error
            ? error.message
            : String(error),
      },
      400,
    );
  }
});