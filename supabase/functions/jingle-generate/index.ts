import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const allowedKinds = new Set(["station", "advertising"]);
const allowedStructures = new Set(["JINGLE HOOK", "SWEEPER", "STINGER", "SHOTGUN", "WERBE-SPOT", "EIGENE"]);
const allowedLengths = new Set(["3S", "5S", "10S", "15S", "20S", "30S", "45S", "60S"]);

const voiceProfiles: Record<string, { stability: number; similarity_boost: number; style: number; use_speaker_boost: boolean }> = {
  "RADIO-ANSAGE": { stability: 0.62, similarity_boost: 0.78, style: 0.16, use_speaker_boost: true },
  "WARM": { stability: 0.76, similarity_boost: 0.78, style: 0.24, use_speaker_boost: true },
  "ENERGISCH": { stability: 0.36, similarity_boost: 0.78, style: 0.68, use_speaker_boost: true },
  "EMOTIONAL": { stability: 0.30, similarity_boost: 0.78, style: 0.74, use_speaker_boost: true },
  "RUHIG": { stability: 0.84, similarity_boost: 0.78, style: 0.12, use_speaker_boost: true },
};

function jsonError(message: string, status: number, headers: HeadersInit) {
  return Response.json({ error: message }, { status, headers });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return jsonError("POST required", 405, corsHeaders);

  const auth = req.headers.get("Authorization") || "";
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const apiKey = Deno.env.get("ELEVENLABS_API_KEY");

  if (!supabaseUrl || !anonKey) return jsonError("Supabase-Serverkonfiguration fehlt.", 503, corsHeaders);
  if (!apiKey) return jsonError("Server-Secret ELEVENLABS_API_KEY fehlt.", 503, corsHeaders);
  if (!auth.startsWith("Bearer ")) return jsonError("Anmeldung erforderlich.", 401, corsHeaders);

  const userClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: auth } } });
  const { data: { user }, error: userError } = await userClient.auth.getUser();
  if (userError || !user) return jsonError("Ungültige Sitzung.", 401, corsHeaders);

  const { data: profile, error: profileError } = await userClient
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();

  if (profileError || !profile || !["owner", "admin", "editor", "dj"].includes(profile.role)) {
    return jsonError("Keine Berechtigung für Audio-Produktion.", 403, corsHeaders);
  }

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return jsonError("Ungültiger JSON-Body.", 400, corsHeaders);
  }

  if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
    return jsonError("Ungültiger Anfrageinhalt.", 400, corsHeaders);
  }

  const body = rawBody as Record<string, unknown>;
  const title = String(body.title || "Reckless Records Jingle").trim().slice(0, 100);
  const text = String(body.text || "").trim().slice(0, 2500);
  const voiceId = String(body.voiceId || "").trim();
  const kind = String(body.kind || "station").toLowerCase();
  const structure = String(body.structure || "JINGLE HOOK").toUpperCase();
  const voiceProfile = String(body.voiceProfile || "RADIO-ANSAGE").toUpperCase();
  const durationLabel = String(body.durationLabel || "10S").toUpperCase();
  const style = String(body.style || "Energetic Pop").trim().slice(0, 80);

  if (!text || text.length < 2) return jsonError("Bitte einen Jingle-Text mit mindestens zwei Zeichen eingeben.", 400, corsHeaders);
  if (!voiceId || voiceId.length < 5 || voiceId.length > 100 || !/^[A-Za-z0-9_-]+$/.test(voiceId)) {
    return jsonError("Bitte eine gültige ElevenLabs Voice-ID eingeben.", 400, corsHeaders);
  }
  if (!allowedKinds.has(kind)) return jsonError("Unbekannte Jingle-Kategorie.", 400, corsHeaders);
  if (!allowedStructures.has(structure)) return jsonError("Unbekannte Jingle-Struktur.", 400, corsHeaders);
  if (!allowedLengths.has(durationLabel)) return jsonError("Unbekannte Ziel-Länge.", 400, corsHeaders);
  if (!voiceProfiles[voiceProfile]) return jsonError("Unbekannter Stimmcharakter.", 400, corsHeaders);

  const { data: job, error: jobError } = await userClient.from("audio_generation_jobs").insert({
    title,
    prompt_text: text,
    kind,
    style,
    structure,
    voice_profile: voiceProfile,
    voice: voiceId,
    duration_label: durationLabel + " · Richtwert",
    vocal: true,
    status: "processing",
    created_by: user.id,
  }).select("id").single();

  if (jobError || !job) return jsonError("Generierungsauftrag konnte nicht angelegt werden: " + (jobError?.message || "unbekannter Datenbankfehler"), 400, corsHeaders);

  const path = "jingles/ai/" + user.id + "/" + job.id + ".mp3";
  let assetId: string | null = null;
  let uploaded = false;

  try {
    const generated = await fetch(
      "https://api.elevenlabs.io/v1/text-to-speech/" + encodeURIComponent(voiceId) + "?output_format=mp3_44100_128",
      {
        method: "POST",
        headers: {
          "xi-api-key": apiKey,
          "Content-Type": "application/json",
          "Accept": "audio/mpeg",
        },
        body: JSON.stringify({
          text,
          model_id: "eleven_multilingual_v2",
          voice_settings: voiceProfiles[voiceProfile],
        }),
        signal: AbortSignal.timeout(90_000),
      },
    );

    if (!generated.ok) {
      const details = (await generated.text()).slice(0, 300);
      throw new Error("ElevenLabs API (" + generated.status + "): " + details);
    }

    const contentType = generated.headers.get("content-type") || "";
    if (!contentType.toLowerCase().includes("audio/")) {
      throw new Error("ElevenLabs hat keine Audiodatei zurückgegeben.");
    }

    const audio = new Uint8Array(await generated.arrayBuffer());
    if (!audio.length) throw new Error("ElevenLabs hat eine leere Audiodatei zurückgegeben.");
    if (audio.length > 50 * 1024 * 1024) throw new Error("Generierte Datei überschreitet 50 MB.");

    const { error: uploadError } = await userClient.storage.from("studio-media").upload(path, audio, {
      contentType: "audio/mpeg",
      upsert: false,
    });
    if (uploadError) throw uploadError;
    uploaded = true;

    const { data: asset, error: assetError } = await userClient.from("media_assets").insert({
      bucket: "studio-media",
      object_path: path,
      file_name: title.replace(/[^a-z0-9-_]+/gi, "-") + ".mp3",
      mime_type: "audio/mpeg",
      size_bytes: audio.length,
      alt_text: kind + " · " + structure + " · " + voiceProfile + " · KI-Stimme · privat",
      uploaded_by: user.id,
    }).select("id").single();

    if (assetError || !asset) throw assetError || new Error("Medieneintrag konnte nicht angelegt werden.");
    assetId = asset.id;

    const { error: completionError } = await userClient.from("audio_generation_jobs").update({
      status: "completed",
      media_asset_id: asset.id,
      completed_at: new Date().toISOString(),
      error_message: null,
    }).eq("id", job.id);

    if (completionError) throw completionError;

    return Response.json({
      ok: true,
      jobId: job.id,
      assetId: asset.id,
      path,
      sizeBytes: audio.length,
      mimeType: "audio/mpeg",
      durationTarget: durationLabel,
      note: "Gesprochene KI-Stimme; keine Musikkomposition.",
    }, { headers: corsHeaders });
  } catch (error) {
    if (assetId) {
      await userClient.from("media_assets").delete().eq("id", assetId);
    }
    if (uploaded) {
      await userClient.storage.from("studio-media").remove([path]);
    }
    const message = String(error instanceof Error ? error.message : error).slice(0, 1000);
    await userClient.from("audio_generation_jobs").update({
      status: "failed",
      error_message: message,
    }).eq("id", job.id);

    return jsonError(message || "KI-Audiogenerierung fehlgeschlagen.", 502, corsHeaders);
  }
});
