"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "react-hot-toast";
import { FiArrowLeft, FiLoader, FiTrash2 } from "react-icons/fi";
import { fetchPolicyDetail, deletePolicy } from "@/components/features/policies/PolicyFetch";
import PolicyCard from "@/components/features/policies/PolicyCard";
import CommentSection from "@/components/features/policies/CommentSection";
import { Policy } from "@/components/features/policies/types";
import { useIsAdmin } from "@/lib/clientAuth";

export default function PolicyDetailPage() {
  const id = useParams().id as string;
  const router = useRouter();

  const [policy, setPolicy] = useState<Policy | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const admin = useIsAdmin();

  useEffect(() => {
    fetchPolicyDetail(id)
      .then(setPolicy)
      .catch(() => setPolicy(null))
      .finally(() => setIsLoading(false));
  }, [id]);

  const handleDelete = async () => {
    if (!confirm("Yakin ingin menghapus kebijakan ini?")) return;
    try {
      await deletePolicy(id);
      toast.success("Kebijakan berhasil dihapus");
      router.push("/home");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Gagal menghapus kebijakan");
     }
  };

  if (isLoading)
    return (
      <div className="h-screen w-full flex items-center justify-center bg-white">
        <FiLoader className="animate-spin text-[#F99D26]" size={40} />
      </div>
    );

  return (
    <div className="min-h-screen bg-slate-50/50 pb-20">
      <div className="max-w-3xl mx-auto px-4 py-8">
        <div className="flex items-center justify-between mb-6">
          <Link
            href="/home"
            className="inline-flex items-center gap-2 text-sm font-bold text-slate-500 hover:text-[#2682F9] transition"
          >
            <FiArrowLeft /> Kembali
          </Link>
          {policy && admin && (
            <button
              onClick={handleDelete}
              className="inline-flex items-center gap-2 text-sm font-bold text-red-600 hover:text-red-700 transition"
            >
              <FiTrash2 /> Hapus
            </button>
          )}
        </div>

        {policy ? (
          <>
            <PolicyCard policy={policy} isDetail={true} />
            <CommentSection policyId={policy.id} />
          </>
        ) : (
          <p className="text-center text-slate-500 py-20">Kebijakan tidak ditemukan.</p>
        )}
      </div>
    </div>
  );
}
