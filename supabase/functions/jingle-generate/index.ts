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

  const voicePath = "jingle-sources/" + user.id + "/" + job.id + "-voice.mp3";
  const musicPath = "jingle-sources/" + user.id + "/" + job.id + "-music.mp3";
  const uploadedPaths: string[] = [];

  try {
    const musicLengthMs = Math.max(3000, Math.min(60000, Number(durationLabel.slice(0, -1)) * 1000));
    const musicPrompt = String(body.musicPrompt || "").trim().slice(0, 1200) ||
      "A polished, short instrumental radio imaging bed for a German-language broadcast. " +
      "Genre and production style: " + style + ". Structure: " + structure + ". " +
      "Punchy branded opening, energetic groove, clear midrange space for a spoken voice, " +
      "broadcast-ready transients, controlled bass and a decisive ending. No vocals, no lyrics, " +
      "no spoken words, no recognizable melodies, no artist imitation.";
    const [generated, musicGenerated] = await Promise.all([
      fetch(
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
        signal: AbortSignal.timeout(120_000),
      },
      fetch(
        "https://api.elevenlabs.io/v1/music/compose?output_format=mp3_48000_192",
        {
          method: "POST",
          headers: {
            "xi-api-key": apiKey,
            "Content-Type": "application/json",
            "Accept": "audio/mpeg",
          },
          body: JSON.stringify({
            prompt: musicPrompt,
            music_length_ms: musicLengthMs,
            model_id: "music_v2_5",
            force_instrumental: true,
          }),
          signal: AbortSignal.timeout(180_000),
        },
      ),
    ]);

    if (!generated.ok) {
      const details = (await generated.text()).slice(0, 300);
      throw new Error("ElevenLabs API (" + generated.status + "): " + details);
    }

    const contentType = generated.headers.get("content-type") || "";
    if (!contentType.toLowerCase().includes("audio/")) {
      throw new Error("ElevenLabs hat keine Audiodatei zurückgegeben.");
    }

    if (!musicGenerated.ok) {
      const details = (await musicGenerated.text()).slice(0, 500);
      throw new Error(
        "ElevenLabs Music API (" + musicGenerated.status + "): " + details +
        ((musicGenerated.status === 401 || musicGenerated.status === 403)
          ? " · Prüfe den API-Zugang zu Eleven Music für deinen Tarif."
          : ""),
      );
    }
    const musicType = musicGenerated.headers.get("content-type") || "";
    if (!musicType.toLowerCase().includes("audio/")) {
      throw new Error("ElevenLabs Music API hat keine Audiodatei zurückgegeben.");
    }

    const voiceAudio = new Uint8Array(await generated.arrayBuffer());
    const musicAudio = new Uint8Array(await musicGenerated.arrayBuffer());
    if (!voiceAudio.length || !musicAudio.length) {
      throw new Error("ElevenLabs hat eine leere Audioquelle zurückgegeben.");
    }
    if (voiceAudio.length + musicAudio.length > 50 * 1024 * 1024) {
      throw new Error("Die generierten Audioquellen überschreiten zusammen 50 MB.");
    }

    const { error: voiceUploadError } = await userClient.storage.from("studio-media").upload(voicePath, voiceAudio, {
      contentType: "audio/mpeg",
      upsert: false,
    });
    if (voiceUploadError) throw voiceUploadError;
    uploadedPaths.push(voicePath);

    const { error: musicUploadError } = await userClient.storage.from("studio-media").upload(musicPath, musicAudio, {
      contentType: "audio/mpeg",
      upsert: false,
    });
    if (musicUploadError) throw musicUploadError;
    uploadedPaths.push(musicPath);

    return Response.json({
      ok: true,
      jobId: job.id,
      voicePath,
      musicPath,
      durationTarget: durationLabel,
      musicModel: "music_v2_5",
      note: "KI-Sprechstimme und Instrumentalbett sind bereit zum automatischen Mastering im Jingle Maker.",
    }, { headers: corsHeaders });
  } catch (error) {
    if (uploadedPaths.length) {
      await userClient.storage.from("studio-media").remove(uploadedPaths);
    }
    const message = String(error instanceof Error ? error.message : error).slice(0, 1000);
    await userClient.from("audio_generation_jobs").update({
      status: "failed",
      error_message: message,
    }).eq("id", job.id);

    return jsonError(message || "KI-Audiogenerierung fehlgeschlagen.", 502, corsHeaders);
  }
});
