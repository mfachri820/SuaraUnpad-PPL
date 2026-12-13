import { GetObjectCommand } from "@aws-sdk/client-s3";
import { getS3Client, getStorageConfig, signedUrlForKey } from "@/lib/storage";

export type AiDamageType = "pothole" | "crack" | "korosi" | "sampah";

export interface AiDetection {
  class: string;
  confidence: number;
  bbox: number[];
}

export interface AiDetectionResult {
  status: "success";
  model_used: string;
  runtime_seconds: number;
  has_detection: boolean;
  total_detections: number;
  detections: AiDetection[];
}

export interface AiEvaluation {
  decision: "accept" | "warn" | "reject";
  message: string;
  topConfidence: number | null;
}

// Service AI deteksi kerusakan (sekarang HF Space; nanti bisa service FastAPI di cluster kampus).
//   AI_ENDPOINT     URL endpoint predict. Kosong = pakai HF Space default.
//   AI_INPUT_MODE   "url"  -> kirim JSON { image_url, type }, image_url = temporary URL 10 menit
//                   "file" -> kirim multipart (file + type); AI tidak perlu akses MinIO/internet
//   AI_TIMEOUT_MS   batas waktu panggilan AI (default 20000)
// Bucket tetap privat di kedua mode: yang membuat temporary URL / mengambil file adalah app ini.
const DEFAULT_AI_ENDPOINT = "https://unagisupreme-ai-objectdamagedetection.hf.space/predict";
const AI_URL_TTL_SECONDS = 10 * 60;

function aiConfig() {
  const timeout = Number(process.env.AI_TIMEOUT_MS);
  return {
    endpoint: process.env.AI_ENDPOINT?.trim() || DEFAULT_AI_ENDPOINT,
    mode: process.env.AI_INPUT_MODE?.trim().toLowerCase() === "file" ? "file" : "url",
    timeoutMs: Number.isFinite(timeout) && timeout > 0 ? timeout : 20_000
  } as const;
}

async function readObject(key: string) {
  const config = getStorageConfig();
  const object = await getS3Client().send(new GetObjectCommand({ Bucket: config.bucket, Key: key }));
  if (!object.Body) throw new Error("Gambar tidak ditemukan di storage.");
  return {
    bytes: Buffer.from(await object.Body.transformToByteArray()),
    contentType: object.ContentType || "application/octet-stream"
  };
}

/** imageKey = object key hasil /api/uploads. */
export async function detectDamage(imageKey: string, type: AiDamageType) {
  const normalizedType = type.toLowerCase() as AiDamageType;
  const { endpoint, mode, timeoutMs } = aiConfig();

  let init: RequestInit;
  if (mode === "file") {
    const { bytes, contentType } = await readObject(imageKey);
    const form = new FormData();
    const fileName = imageKey.split("/").pop() || "image";
    form.append("file", new Blob([new Uint8Array(bytes)], { type: contentType }), fileName);
    form.append("type", normalizedType);
    init = { method: "POST", body: form };
  } else {
    const imageUrl = await signedUrlForKey(imageKey, { ttlSeconds: AI_URL_TTL_SECONDS, roundToHour: false });
    init = {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ image_url: imageUrl, type: normalizedType })
    };
  }

  let res: Response;
  try {
    res = await fetch(endpoint, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  } catch (error) {
    if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
      throw new Error("Layanan AI tidak merespons. Coba lagi beberapa saat lagi.");
    }
    throw error;
  }

  if (!res.ok) {
    const errorText = await res.text();
    const detail = errorText ? `: ${errorText.slice(0, 300)}` : "";
    throw new Error(`AI check failed with status ${res.status}${detail}`);
  }

  return (await res.json()) as AiDetectionResult;
}

export function evaluateAiResult(result: AiDetectionResult): AiEvaluation {
  if (!result.has_detection || result.total_detections === 0) {
    return {
      decision: "reject",
      message: "Tidak ada kerusakan terdeteksi. Silakan foto ulang.",
      topConfidence: null
    };
  }

  const topConfidence = result.detections.reduce((max, det) => {
    return det.confidence > max ? det.confidence : max;
  }, 0);

  if (topConfidence < 0.2) {
    return {
      decision: "reject",
      message: "Hasil deteksi sangat rendah. Silakan foto ulang.",
      topConfidence
    };
  }

  if (topConfidence < 0.6) {
    return {
      decision: "warn",
      message: "Foto kurang jelas. Disarankan foto ulang.",
      topConfidence
    };
  }

  return {
    decision: "accept",
    message: "Foto terdeteksi jelas.",
    topConfidence
  };
}

// ========================================================
// Klasifikasi teks laporan (IndoBERT Labeler)
// ========================================================

export type TextAiLabel = "SAMPAH" | "LUBANG" | "KARATAN" | "RETAKAN";
export type SuggestableCategory = "POTHOLE" | "CRACK" | "CORROSION" | "SAMPAH";

export interface TextAiPrediction {
  labels: string[];
  probabilities: Record<string, number>;
  threshold: number;
}

export interface CategorySuggestionItem {
  category: SuggestableCategory;
  probability: number;
}

export interface CategorySuggestion {
  /** Kategori dengan probabilitas tertinggi di atas threshold, atau null jika tidak ada yang cocok. */
  suggestedCategory: SuggestableCategory | null;
  /** Semua kategori yang lolos threshold, urut dari probabilitas tertinggi. */
  matches: CategorySuggestionItem[];
}

export const TEXT_AI_LABEL_TO_CATEGORY: Record<TextAiLabel, SuggestableCategory> = {
  LUBANG: "POTHOLE",
  RETAKAN: "CRACK",
  KARATAN: "CORROSION",
  SAMPAH: "SAMPAH"
};

export const TEXT_AI_MAX_LENGTH = 20000;
const DEFAULT_TEXT_AI_ENDPOINT = "https://ai-labelling-tool.streamlit.app/~/+/predict";
const DEFAULT_TEXT_AI_TIMEOUT_MS = 15000;

function getTextAiEndpoint() {
  return process.env.REPORT_TEXT_AI_URL?.trim() || DEFAULT_TEXT_AI_ENDPOINT;
}

export async function predictReportLabels(
  text: string,
  options: { threshold?: number; timeoutMs?: number } = {}
): Promise<TextAiPrediction> {
  const res = await fetch(getTextAiEndpoint(), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, threshold: options.threshold ?? 0.5 }),
    signal: AbortSignal.timeout(options.timeoutMs ?? DEFAULT_TEXT_AI_TIMEOUT_MS)
  });

  if (!res.ok) {
    const errorText = await res.text().catch(() => "");
    const detail = errorText ? `: ${errorText}` : "";
    throw new Error(`AI klasifikasi teks gagal dengan status ${res.status}${detail}`);
  }

  const json = (await res.json()) as Partial<TextAiPrediction>;
  if (!Array.isArray(json.labels) || typeof json.probabilities !== "object" || json.probabilities === null) {
    throw new Error("Respons AI klasifikasi teks tidak valid.");
  }

  return {
    labels: json.labels,
    probabilities: json.probabilities,
    threshold: typeof json.threshold === "number" ? json.threshold : options.threshold ?? 0.5
  };
}

export function toCategorySuggestion(prediction: TextAiPrediction): CategorySuggestion {
  const matches = prediction.labels
    .filter((label): label is TextAiLabel => label in TEXT_AI_LABEL_TO_CATEGORY)
    .map((label) => ({
      category: TEXT_AI_LABEL_TO_CATEGORY[label],
      probability: prediction.probabilities[label] ?? 0
    }))
    .sort((a, b) => b.probability - a.probability);

  return {
    suggestedCategory: matches[0]?.category ?? null,
    matches
  };
}

// ========================================================
// Mode lokal (tanpa AI pihak ketiga)
// ========================================================

/**
 * AI (IndoBERT di Streamlit + CV di HF Space) adalah layanan pihak ketiga, jadi harus dinyalakan
 * eksplisit dengan REPORT_AI_ENABLED=true. Tanpa itu kategori ditebak dari kata kunci judul
 * secara lokal dan foto tidak dicek CV, supaya demo bisa jalan offline.
 */
export function isReportAiEnabled() {
  return process.env.REPORT_AI_ENABLED?.trim().toLowerCase() === 'true';
}

const CATEGORY_KEYWORDS: [SuggestableCategory, RegExp][] = [
  ["POTHOLE", /\b(lubang|berlubang|bolong|amblas)/i],
  ["CRACK", /\b(retak|retakan|pecah|patah)/i],
  ["CORROSION", /\b(karat|berkarat|karatan|korosi)/i],
  ["SAMPAH", /\b(sampah|kotor|limbah|tumpukan)/i]
];

/** Saran kategori dari kata kunci, urut sesuai posisi kata pertama yang cocok di teks. */
export function keywordCategorySuggestion(text: string): CategorySuggestion {
  const matches = CATEGORY_KEYWORDS.map(([category, pattern]) => ({ category, index: text.search(pattern) }))
    .filter((match) => match.index >= 0)
    .sort((a, b) => a.index - b.index)
    .map(({ category }) => ({ category, probability: 1 }));
  return { suggestedCategory: matches[0]?.category ?? null, matches };
}

export async function suggestReportCategory(text: string): Promise<CategorySuggestion> {
  if (!isReportAiEnabled()) return keywordCategorySuggestion(text);
  return toCategorySuggestion(await predictReportLabels(text));
}

// ========================================================
// Penilaian laporan: teks (IndoBERT) -> kategori -> foto (CV)
// ========================================================

export const CATEGORY_TO_CV_TYPE: Record<SuggestableCategory, AiDamageType> = {
  POTHOLE: "pothole",
  CRACK: "crack",
  CORROSION: "korosi",
  SAMPAH: "sampah"
};

export interface CvCheck {
  category: SuggestableCategory;
  textProbability: number;
  evaluation: AiEvaluation;
}

export type ReportAssessment =
  | {
      decision: "accept" | "warn";
      category: SuggestableCategory | "OTHER";
      /** Hasil CV untuk kategori yang dipakai; null jika CV dilewati (kategori OTHER). */
      evaluation: AiEvaluation | null;
      textLabels: CategorySuggestionItem[];
      cvChecks: CvCheck[];
    }
  | {
      decision: "reject";
      message: string;
      textLabels: CategorySuggestionItem[];
      cvChecks: CvCheck[];
    };

/**
 * Menentukan kategori laporan secara otomatis:
 * 1. Judul diklasifikasi IndoBERT. Tidak ada label (atau AI teks tidak tersedia) -> OTHER, CV dilewati.
 * 2. Setiap label dicek ke model CV sesuai jenisnya (paralel).
 * 3. Kategori = label dengan probabilitas teks tertinggi yang tidak ditolak CV.
 *    Jika semua label ditolak CV -> laporan ditolak.
 * Error dari model CV dilempar ke pemanggil.
 * Tanpa REPORT_AI_ENABLED=true: kategori dari kata kunci judul, foto tidak dicek CV.
 */
export async function assessReport(title: string, imageKey: string): Promise<ReportAssessment> {
  if (!isReportAiEnabled()) {
    const textLabels = keywordCategorySuggestion(title).matches;
    return { decision: "accept", category: textLabels[0]?.category ?? "OTHER", evaluation: null, textLabels, cvChecks: [] };
  }

  let textLabels: CategorySuggestionItem[] = [];
  try {
    textLabels = (await suggestReportCategory(title)).matches;
  } catch (error) {
    console.error("Text classification failed, falling back to OTHER:", error);
  }

  if (textLabels.length === 0) {
    return { decision: "accept", category: "OTHER", evaluation: null, textLabels, cvChecks: [] };
  }

  const cvChecks: CvCheck[] = await Promise.all(
    textLabels.map(async (label) => ({
      category: label.category,
      textProbability: label.probability,
      evaluation: evaluateAiResult(await detectDamage(imageKey, CATEGORY_TO_CV_TYPE[label.category]))
    }))
  );

  const chosen = cvChecks.find((check) => check.evaluation.decision !== "reject");
  if (!chosen) {
    return { decision: "reject", message: cvChecks[0].evaluation.message, textLabels, cvChecks };
  }

  return {
    decision: chosen.evaluation.decision as "accept" | "warn",
    category: chosen.category,
    evaluation: chosen.evaluation,
    textLabels,
    cvChecks
  };
}
