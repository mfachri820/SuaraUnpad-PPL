import { FiMail, FiMessageCircle, FiPhone, FiUser } from "react-icons/fi";
import type { ReporterContact } from "@/lib/api/types";
import { formatPhone, whatsappUrl } from "@/lib/phone";

const ROLE_LABELS: Record<ReporterContact["role"], string> = {
  STUDENT: "Mahasiswa",
  LECTURER: "Dosen",
  ADMIN: "Admin"
};

// Kontak pelapor di antrean admin, supaya admin bisa menghubungi pelapor untuk klarifikasi
// atau kabar tindak lanjut. Data ini hanya dikirim oleh endpoint admin.
export default function ReporterContactCard({ reporter }: Readonly<{ reporter: ReporterContact }>) {
  const program = [reporter.program, reporter.studentId].filter(Boolean).join(" · ");

  return (
    <section aria-label={`Kontak pelapor ${reporter.name}`} className="mt-3 rounded-xl border border-slate-200 bg-white p-3 text-xs">
      <p className="mb-2 font-semibold uppercase tracking-wide text-slate-700">Kontak pelapor</p>
      <dl className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
        <div className="flex min-w-0 items-start gap-2">
          <FiUser aria-hidden="true" className="mt-0.5 shrink-0 text-slate-600" />
          <div className="min-w-0">
            <dt className="sr-only">Nama</dt>
            <dd className="break-words font-semibold text-slate-900">{reporter.name}</dd>
            <dd className="break-words text-slate-700">
              {ROLE_LABELS[reporter.role]}{program && <> · {program}</>}
            </dd>
          </div>
        </div>

        <div className="flex min-w-0 items-start gap-2">
          <FiMail aria-hidden="true" className="mt-0.5 shrink-0 text-slate-600" />
          <div className="min-w-0">
            <dt className="sr-only">Email</dt>
            <dd>
              <a href={`mailto:${reporter.email}`} className="break-all font-medium text-wacana underline-offset-2 hover:underline">
                {reporter.email}
              </a>
            </dd>
          </div>
        </div>

        <div className="flex min-w-0 items-start gap-2 sm:col-span-2">
          <FiPhone aria-hidden="true" className="mt-0.5 shrink-0 text-slate-600" />
          <div className="min-w-0">
            <dt className="sr-only">Nomor HP</dt>
            {reporter.phone ? (
              <dd className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <a href={`tel:+${reporter.phone}`} className="font-medium tabular-nums text-slate-900 underline-offset-2 hover:underline">
                  {formatPhone(reporter.phone)}
                </a>
                <a
                  href={whatsappUrl(reporter.phone)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-pengumuman-foreground underline-offset-2 hover:underline"
                >
                  <FiMessageCircle aria-hidden="true" /> WhatsApp
                </a>
              </dd>
            ) : (
              <dd className="italic text-slate-600">Belum mengisi nomor HP</dd>
            )}
          </div>
        </div>
      </dl>
    </section>
  );
}
