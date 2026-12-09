import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const allowedRoles = new Set(["owner", "admin", "editor", "dj"]);
const allowedKinds = new Set(["song", "moderation", "news", "traffic", "jingle", "advertisement", "intro", "interview"]);

const planSchema = {
  type: "object",
  properties: {
    summary: { type: "string" },
    blocks: {
      type: "array",
      items: {
        type: "object",
        properties: {
          kind: { type: "string", enum: ["song", "moderation", "news", "traffic", "jingle", "advertisement", "intro", "interview"] },
          start_minute: { type: "integer" },
          duration_minute: { type: "integer" },
          title: { type: "string" },
          host: { type: "string" },
          track_id: { type: "string" },
          media_asset_id: { type: "string" },
          campaign_id: { type: "string" },
          note: { type: "string" },
        },
        required: ["kind", "start_minute", "duration_minute", "title", "host", "track_id", "media_asset_id", "campaign_id", "note"],
        additionalProperties: false,
      },
    },
  },
  required: ["summary", "blocks"],
  additionalProperties: false,
};

function fail(message: string, status: number) {
  return Response.json({ error: message }, { status, headers: corsHeaders });
}

function cleanText(value: unknown, max = 180): string {
  return String(value ?? "").trim().slice(0, max);
}

function safeInventory(items: unknown, limit: number, label: string) {
  if (!Array.isArray(items)) return [];
  return items.slice(0, limit).map((value) => {
    const item = value && typeof value === "object" ? value as Record<string, unknown> : {};
    return {
      id: cleanText(item.id, 180),
      title: cleanText(item.title ?? item.name ?? item.file_name, 180),
      artist: cleanText(item.artist, 120),
      genre: cleanText(item.genre, 100),
      rotation: cleanText(item.rotation, 30),
      duration_min: Math.max(1, Math.min(20, Math.round(Number(item.duration_min) || 4))),
      kind: cleanText(item.kind ?? label, 40),
      client: cleanText(item.client, 120),
      media_asset_id: cleanText(item.media_asset_id ?? item.mediaId, 180),
    };
  }).filter((item) => item.id);
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return fail("POST required", 405);

  const auth = req.headers.get("Authorization") || "";
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const openAiKey = Deno.env.get("OPENAI_API_KEY");
  if (!supabaseUrl || !supabaseAnonKey) return fail("Supabase-Serverkonfiguration fehlt.", 503);
  if (!auth.startsWith("Bearer ")) return fail("Anmeldung erforderlich.", 401);

  const userClient = createClient(supabaseUrl, supabaseAnonKey, { global: { headers: { Authorization: auth } } });
  const { data: { user }, error: userError } = await userClient.auth.getUser();
  if (userError || !user) return fail("Ungültige Sitzung.", 401);

  const { data: profile, error: profileError } = await userClient
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();
  if (profileError || !profile || !allowedRoles.has(profile.role)) {
    return fail("Keine Berechtigung für den AI Radio Producer.", 403);
  }
  if (!openAiKey) return fail("Server-Secret OPENAI_API_KEY fehlt. Bitte in Supabase Edge Functions → Secrets hinterlegen.", 503);

  let body: Record<string, unknown>;
  try {
    const raw = await req.json();
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("invalid");
    body = raw as Record<string, unknown>;
  } catch {
    return fail("Ungültiger JSON-Body.", 400);
  }

  const brief = cleanText(body.brief, 3000);
  const title = cleanText(body.title, 120) || "Reckless Records Live";
  const date = cleanText(body.date, 10);
  const startMinute = Number(body.start_minute);
  const endMinute = Number(body.end_minute);
  const topHour = body.top_hour === true;
  const commercialBreaks = body.commercial_breaks === true;
  const moderation = body.moderation === true;

  if (!brief) return fail("Bitte ein kurzes Sendungs-Briefing eingeben.", 400);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return fail("Ungültiges Sendungsdatum.", 400);
  if (!Number.isInteger(startMinute) || !Number.isInteger(endMinute) || startMinute < 0 || endMinute > 1440 || endMinute <= startMinute) {
    return fail("Ungültiges Sendezeitfenster.", 400);
  }

  const tracks = safeInventory(body.tracks, 300, "music");
  const jingles = safeInventory(body.jingles, 120, "station");
  const advertisements = safeInventory(body.advertisements, 120, "advertising");
  const campaigns = safeInventory(body.campaigns, 80, "campaign");
  if (!tracks.length) return fail("Die Musikbibliothek enthält keine verknüpften Tracks. Bitte zuerst Musik importieren.", 422);

  const input = {
    show: { title, date, start_minute: startMinute, end_minute: endMinute, duration_minute: endMinute - startMinute },
    brief,
    rules: {
      top_hour_news_and_traffic: topHour,
      jingle_and_ad_breaks_at_minute_25_and_55: commercialBreaks,
      moderation_markers: moderation,
      do_not_overlap_blocks: true,
      respect_the_start_and_end_window: true,
      use_only_supplied_inventory_ids: true,
    },
    music_inventory: tracks,
    station_jingles: jingles,
    advertising_audio: advertisements,
    active_ad_campaigns: campaigns,
  };

  const model = Deno.env.get("OPENAI_RADIO_PRODUCER_MODEL") || "gpt-6.2-sol";
  let openAiResponse: Response;
  try {
    openAiResponse = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { Authorization: "Bearer " + openAiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        store: false,
        max_output_tokens: 9000,
        reasoning: { effort: "medium" },
        input: [
          {
            role: "developer",
            content: "Du bist der AI Radio Producer von Reckless Records. Erstelle einen realistischen, vollständig sortierten Sendeablauf für ein deutsches Online-Radio. Verwende nur die übergebenen Inventory-IDs: erfinde niemals Track-, Asset- oder Kampagnen-IDs. Plane Musik mit passenden Genres und Rotation, erkennbare Dramaturgie und kurze Moderationsmarker. Ein Song-Block muss eine existierende track_id besitzen. Ein Jingle darf nur eine id aus station_jingles benutzen. Ein Werbeblock darf entweder eine existierende id aus advertising_audio oder campaign_id aus active_ad_campaigns benutzen. Wenn kein passendes Audio vorhanden ist, lasse die jeweilige ID leer und weise in note auf die fehlende Zuordnung hin. Alle Zeiten sind Minuten ab Mitternacht am selben Datum. Keine Überschneidungen. Wenn top_hour_news_and_traffic aktiv ist, setze News exakt auf :00 (3 Minuten) und Traffic direkt danach auf :03 (2 Minuten). Wenn jingle_and_ad_breaks_at_minute_25_and_55 aktiv ist, plane um :25 und :55 jeweils einen 1-Minuten-Jingle und direkt danach einen 1-Minuten-Werbespot. Fülle verbleibende Zeit mit Musikblöcken, die vorhandene Track-IDs verwenden. Die letzte Minute darf nicht über das Zeitfenster hinausgehen. Antworte nur im geforderten JSON-Schema."
          },
          { role: "user", content: JSON.stringify(input) },
        ],
        text: { format: { type: "json_schema", name: "reckless_radio_show_plan", strict: true, schema: planSchema } },
      }),
      signal: AbortSignal.timeout(90_000),
    });
  } catch (error) {
    return fail("OpenAI Responses API nicht erreichbar: " + String(error instanceof Error ? error.message : error).slice(0, 300), 502);
  }

  const apiResult = await openAiResponse.json().catch(() => ({}));
  if (!openAiResponse.ok) {
    const detail = cleanText(apiResult?.error?.message || apiResult?.message || "OpenAI API request failed", 500);
    return fail("OpenAI Responses API (" + openAiResponse.status + "): " + detail, 502);
  }
  if (apiResult.status && apiResult.status !== "completed") {
    return fail("AI Radio Producer hat keine vollständige Antwort geliefert (" + apiResult.status + "). Bitte erneut versuchen.", 502);
  }

  const outputText = (Array.isArray(apiResult.output) ? apiResult.output : [])
    .filter((item: Record<string, unknown>) => item.type === "message")
    .flatMap((item: Record<string, unknown>) => Array.isArray(item.content) ? item.content : [])
    .filter((part: Record<string, unknown>) => part.type === "output_text")
    .map((part: Record<string, unknown>) => String(part.text || ""))
    .join("");
  if (!outputText) return fail("OpenAI hat keinen strukturierten Sendeplan zurückgegeben.", 502);

  let plan: { summary: string; blocks: Record<string, unknown>[] };
  try { plan = JSON.parse(outputText); }
  catch { return fail("Der AI Sendeplan konnte nicht gelesen werden.", 502); }
  if (!Array.isArray(plan.blocks) || !plan.blocks.length || plan.blocks.length > 180) {
    return fail("Der AI Sendeplan enthält keine gültige Blockliste oder zu viele Blöcke.", 422);
  }

  const trackIds = new Set(tracks.map((x) => x.id));
  const jingleIds = new Set(jingles.map((x) => x.id));
  const advertIds = new Set(advertisements.map((x) => x.id));
  const campaignIds = new Set(campaigns.map((x) => x.id));
  const campaignMediaAssetIds = new Set(campaigns.map((x) => x.media_asset_id).filter(Boolean));
  const normalized: Record<string, unknown>[] = [];
  for (const rawBlock of plan.blocks) {
    const kind = cleanText(rawBlock.kind, 30);
    const start = Number(rawBlock.start_minute);
    const duration = Number(rawBlock.duration_minute);
    const trackId = cleanText(rawBlock.track_id, 180);
    const mediaAssetId = cleanText(rawBlock.media_asset_id, 180);
    const campaignId = cleanText(rawBlock.campaign_id, 180);
    if (!allowedKinds.has(kind)) return fail("Der AI Sendeplan enthält einen unbekannten Blocktyp.", 422);
    if (!Number.isInteger(start) || !Number.isInteger(duration) || duration < 1 || duration > 240) return fail("Der AI Sendeplan enthält ungültige Start- oder Dauerdaten.", 422);
    if (start < startMinute || start + duration > endMinute) return fail("Der AI Sendeplan verlässt das gewählte Sendezeitfenster.", 422);
    if (kind === "song" && (!trackId || !trackIds.has(trackId))) return fail("Der AI Sendeplan referenziert einen Song, der nicht in deiner Musikbibliothek existiert.", 422);
    if (kind !== "song" && trackId) return fail("Ein Nicht-Musikblock enthält eine ungültige Track-Zuordnung.", 422);
    if (topHour && kind === "news" && start % 60 !== 0) return fail("Ein News-Block liegt nicht exakt auf der vollen Stunde.", 422);
    if (topHour && kind === "traffic" && start % 60 !== 3) return fail("Der Server-Traffic muss direkt nach dem News-Slot beginnen.", 422);
    if (kind === "jingle" && mediaAssetId && !jingleIds.has(mediaAssetId)) return fail("Ein Jingle referenziert eine unbekannte Audio-Datei.", 422);
    if (kind === "advertisement" && mediaAssetId && !advertIds.has(mediaAssetId) && !campaignMediaAssetIds.has(mediaAssetId)) return fail("Ein Werbeblock referenziert eine unbekannte Audio-Datei.", 422);
    if (campaignId && !campaignIds.has(campaignId)) return fail("Ein Werbeblock referenziert eine unbekannte Werbekampagne.", 422);
    normalized.push({
      kind,
      start_minute: start,
      duration_minute: duration,
      title: cleanText(rawBlock.title, 180) || title,
      host: cleanText(rawBlock.host, 160),
      track_id: trackId,
      media_asset_id: mediaAssetId,
      campaign_id: campaignId,
      note: cleanText(rawBlock.note, 240),
    });
  }

  const addMandatory = (kind: string, start: number, duration: number, blockTitle: string, mediaAssetId = "", campaignId = "") => {
    if (normalized.some((x) => x.kind === kind && x.start_minute === start)) return;
    normalized.push({
      kind, start_minute: start, duration_minute: duration, title: blockTitle, host: "",
      track_id: "", media_asset_id: mediaAssetId, campaign_id: campaignId,
      note: "Vom Sendeplan-Regelwerk ergänzt.",
    });
  };

  if (topHour) {
    for (let hour = Math.floor(startMinute / 60); hour < Math.ceil(endMinute / 60); hour++) {
      const minute = hour * 60;
      if (minute >= startMinute && minute + 5 <= endMinute) {
        addMandatory("news", minute, 3, "News · Top of the Hour");
        addMandatory("traffic", minute + 3, 2, "Server-Traffic · Top of the Hour");
      }
    }
  }
  if (commercialBreaks) {
    for (let hour = Math.floor(startMinute / 60); hour < Math.ceil(endMinute / 60); hour++) {
      for (const minute of [hour * 60 + 25, hour * 60 + 55]) {
        if (minute < startMinute || minute + 2 > endMinute) continue;
        const chosenJingle = jingles[0];
        const chosenAd = campaigns[0] || advertisements[0];
        const existingJingle = normalized.find((x) => x.kind === "jingle" && x.start_minute === minute);
        if (!existingJingle) {
          addMandatory("jingle", minute, 1, chosenJingle?.title || "Station-Jingle · Audio zuordnen", chosenJingle?.id || "");
        } else if (!existingJingle.media_asset_id && chosenJingle) {
          existingJingle.media_asset_id = chosenJingle.id;
          existingJingle.title = chosenJingle.title;
        }
        const existingAd = normalized.find((x) => x.kind === "advertisement" && x.start_minute === minute + 1);
        const defaultAdIsCampaign = chosenAd?.kind === "campaign";
        const defaultMediaId = defaultAdIsCampaign ? chosenAd.media_asset_id : chosenAd?.id || "";
        const defaultCampaignId = defaultAdIsCampaign ? chosenAd.id : "";
        if (!existingAd) {
          normalized.push({
            kind: "advertisement", start_minute: minute + 1, duration_minute: 1,
            title: chosenAd?.title || "Werbespot · Audio zuordnen", host: "",
            track_id: "", media_asset_id: defaultMediaId || "",
            campaign_id: defaultCampaignId || "",
            note: "Vom Sendeplan-Regelwerk ergänzt.",
          });
        } else if (!existingAd.media_asset_id && !existingAd.campaign_id && chosenAd) {
          existingAd.media_asset_id = defaultMediaId || "";
          existingAd.campaign_id = defaultCampaignId || "";
          existingAd.title = chosenAd.title || existingAd.title;
        }
      }
    }
  }

  normalized.sort((a, b) => Number(a.start_minute) - Number(b.start_minute));
  for (let i = 1; i < normalized.length; i++) {
    const previous = normalized[i - 1], current = normalized[i];
    if (Number(current.start_minute) < Number(previous.start_minute) + Number(previous.duration_minute)) {
      return fail("Der AI Sendeplan enthält eine Zeitüberschneidung zwischen zwei Blöcken. Bitte einmal neu generieren.", 422);
    }
  }

  return Response.json({
    ok: true,
    model,
    summary: cleanText(plan.summary, 800),
    blocks: normalized,
  }, { headers: corsHeaders });
});
