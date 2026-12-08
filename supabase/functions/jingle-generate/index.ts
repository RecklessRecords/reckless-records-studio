import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return Response.json({ error: "POST required" }, { status: 405, headers: cors });

  const auth = req.headers.get("Authorization") || "";
  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const apiKey = Deno.env.get("ELEVENLABS_API_KEY");
  if (!apiKey) return Response.json({ error: "Server-Secret ELEVENLABS_API_KEY fehlt." }, { status: 503, headers: cors });
  if (!auth.startsWith("Bearer ")) return Response.json({ error: "Anmeldung erforderlich." }, { status: 401, headers: cors });

  const userClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: auth } } });
  const { data: { user }, error: userError } = await userClient.auth.getUser();
  if (userError || !user) return Response.json({ error: "Ungültige Sitzung." }, { status: 401, headers: cors });
  const { data: profile } = await userClient.from("profiles").select("role").eq("id", user.id).single();
  if (!profile || !["owner", "admin", "editor", "dj"].includes(profile.role)) {
    return Response.json({ error: "Keine Berechtigung für Audio-Produktion." }, { status: 403, headers: cors });
  }

  let body: { title?: string; text?: string; voiceId?: string; kind?: string; style?: string };
  try { body = await req.json(); } catch { return Response.json({ error: "Ungültiger JSON-Body." }, { status: 400, headers: cors }); }
  const title = String(body.title || "Reckless Records Jingle").trim().slice(0, 100);
  const text = String(body.text || "").trim().slice(0, 2500);
  const voiceId = String(body.voiceId || "").trim();
  if (!text || !voiceId) return Response.json({ error: "Text und Voice-ID sind erforderlich." }, { status: 400, headers: cors });

  const { data: job, error: jobError } = await userClient.from("audio_generation_jobs").insert({
    title, prompt_text: text, kind: body.kind || "station", style: body.style || null,
    voice: voiceId, duration_label: "TTS", status: "processing", created_by: user.id
  }).select("id").single();
  if (jobError) return Response.json({ error: jobError.message }, { status: 400, headers: cors });

  try {
    const generated = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128`, {
      method: "POST",
      headers: { "xi-api-key": apiKey, "Content-Type": "application/json", "Accept": "audio/mpeg" },
      body: JSON.stringify({ text, model_id: "eleven_multilingual_v2", voice_settings: { stability: 0.48, similarity_boost: 0.78, style: 0.35, use_speaker_boost: true } })
    });
    if (!generated.ok) throw new Error("ElevenLabs API: " + generated.status + " " + (await generated.text()).slice(0, 240));
    const audio = new Uint8Array(await generated.arrayBuffer());
    if (audio.length > 50 * 1024 * 1024) throw new Error("Generierte Datei überschreitet 50 MB.");
    const path = `jingles/ai/${user.id}/${job.id}.mp3`;
    const { error: uploadError } = await userClient.storage.from("studio-media").upload(path, audio, { contentType: "audio/mpeg", upsert: false });
    if (uploadError) throw uploadError;
    const { data: asset, error: assetError } = await userClient.from("media_assets").insert({
      bucket: "studio-media", object_path: path, file_name: title.replace(/[^a-z0-9-_]+/gi, "-") + ".mp3",
      mime_type: "audio/mpeg", size_bytes: audio.length, alt_text: (body.kind || "station") + " · KI-Stimme · privat"
    }).select("id").single();
    if (assetError) throw assetError;
    await userClient.from("audio_generation_jobs").update({ status: "completed", media_asset_id: asset.id, completed_at: new Date().toISOString() }).eq("id", job.id);
    return Response.json({ ok: true, jobId: job.id, assetId: asset.id, path, sizeBytes: audio.length }, { headers: cors });
  } catch (error) {
    await userClient.from("audio_generation_jobs").update({ status: "failed", error_message: String(error?.message || error) }).eq("id", job.id);
    return Response.json({ error: String(error?.message || error) }, { status: 502, headers: cors });
  }
});
