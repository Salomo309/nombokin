"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  MoreVertical,
  Eye,
  Edit,
  Copy,
  Trash2,
  Share2,
  FileSignature,
  CreditCard,
  ExternalLink,
  MessageSquare,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { toast } from "@/components/ui/toast";
import { Checkbox } from "@/components/ui/checkbox";
import { formatRupiah, formatDateShort, STATUS_COLORS, STATUS_LABELS } from "@/lib/utils";
import { softDeleteInvoiceAction, duplicateInvoiceAction, convertQuotationToInvoiceAction } from "@/server/actions/invoice";

interface InvoiceTableItem {
  id: string;
  number: string;
  type: "INVOICE" | "QUOTATION";
  status: string;
  issueDate: string | Date;
  dueDate: string | Date;
  total: number | string;
  customer?: {
    name: string;
    company?: string | null;
    whatsapp?: string | null;
  } | null;
  midtransPaymentUrl?: string | null;
}

interface InvoiceTableProps {
  invoices: InvoiceTableItem[];
  type: "INVOICE" | "QUOTATION";
  onRefresh?: () => void;
}

export function InvoiceTable({ invoices, type, onRefresh }: InvoiceTableProps) {
  const router = useRouter();
  const confirm = useConfirm();
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const allSelected = invoices.length > 0 && invoices.every((inv) => selectedIds.has(inv.id));
  const someSelected = invoices.some((inv) => selectedIds.has(inv.id));

  const toggleRow = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAll = (checked: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (checked) invoices.forEach((inv) => next.add(inv.id));
      else invoices.forEach((inv) => next.delete(inv.id));
      return next;
    });
  };

  const handleDelete = async (id: string) => {
    const ok = await confirm({
      title: "Delete document?",
      description: "Are you sure you want to delete this document?",
      confirmLabel: "Delete",
      destructive: true,
    });
    if (!ok) return;
    try {
      const result = await softDeleteInvoiceAction(id);
      if (!result.ok) {
        toast({ variant: "destructive", title: result.error });
        return;
      }
      toast({
        variant: "success",
        title: "Document deleted successfully",
      });
      if (onRefresh) onRefresh();
      else router.refresh();
    } catch (err) {
      toast({
        variant: "destructive",
        title: err instanceof Error ? err.message : "Failed to delete document",
      });
    }
  };

  const handleDuplicate = async (id: string) => {
    try {
      const result = await duplicateInvoiceAction(id);
      if (!result.ok) {
        toast({ variant: "destructive", title: result.error });
        return;
      }
      const duplicated = result.data;
      router.push(type === "INVOICE" ? `/invoices/${duplicated.id}/edit` : `/quotations/${duplicated.id}/edit`);
      router.refresh();
    } catch (err) {
      toast({
        variant: "destructive",
        title: err instanceof Error ? err.message : "Failed to duplicate document",
      });
    }
  };

  const handleConvert = async (id: string) => {
    try {
      const result = await convertQuotationToInvoiceAction(id);
      if (!result.ok) {
        toast({ variant: "destructive", title: result.error });
        return;
      }
      const invoice = result.data;
      router.push(`/invoices/${invoice.id}`);
      router.refresh();
    } catch (err) {
      toast({
        variant: "destructive",
        title: err instanceof Error ? err.message : "Failed to convert quotation",
      });
    }
  };

  const handleSendWA = async (id: string) => {
    try {
      const res = await fetch(`/api/invoices/${id}/send`, { method: "POST" });
      if (res.ok) {
        const data = await res.json();
        if (data.waLink) {
          window.open(data.waLink, "_blank");
        } else {
          toast({
            variant: "success",
            title: `Invoice sent! Public link: ${data.shareLink}`,
          });
        }
        if (onRefresh) onRefresh();
        else router.refresh();
      }
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm border-collapse">
          <thead>
            <tr className="border-b border-border/80 bg-muted/20 text-muted-foreground font-semibold">
              <th className="py-3 px-4 w-10">
                <Checkbox
                  checked={allSelected}
                  indeterminate={someSelected && !allSelected}
                  onCheckedChange={toggleAll}
                  aria-label="Pilih semua"
                />
              </th>
              <th className="py-3 px-4">No. Dokumen</th>
              <th className="py-3 px-4">Pelanggan</th>
              <th className="py-3 px-4">Tanggal Terbit</th>
              <th className="py-3 px-4">Jatuh Tempo</th>
              <th className="py-3 px-4 text-right">Total</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4 w-12"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60">
            {invoices.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-12 text-center text-muted-foreground">
                  Tidak ada dokumen ditemukan.
                </td>
              </tr>
            ) : (
              invoices.map((inv) => {
                const colorConfig = STATUS_COLORS[inv.status] || {
                  bg: "bg-stone-100",
                  text: "text-stone-700",
                  dot: "bg-stone-400",
                };

                const detailHref =
                  type === "INVOICE" ? `/invoices/${inv.id}` : `/quotations/${inv.id}`;

                return (
                  <tr
                    key={inv.id}
                    onDoubleClick={() => router.push(detailHref)}
                    title="Klik dua kali untuk melihat detail"
                    className="hover:bg-secondary/20 transition-colors text-foreground font-medium cursor-pointer"
                  >
                    <td
                      className="py-3.5 px-4"
                      onDoubleClick={(e) => e.stopPropagation()}
                    >
                      <Checkbox
                        checked={selectedIds.has(inv.id)}
                        onCheckedChange={() => toggleRow(inv.id)}
                        aria-label={`Pilih ${inv.number}`}
                      />
                    </td>
                    <td className="py-3.5 px-4 font-serif text-sm font-bold tracking-tight text-foreground tabular-nums">
                      {inv.number}
                    </td>
                    <td className="py-3.5 px-4">
                      <div>
                        <p className="font-semibold text-foreground">
                          {inv.customer?.name ?? "—"}
                        </p>
                        {inv.customer?.company && (
                          <p className="text-[11px] text-muted-foreground mt-0.5">
                            {inv.customer.company}
                          </p>
                        )}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-xs tabular-nums text-muted-foreground">
                      {formatDateShort(inv.issueDate)}
                    </td>
                    <td className="py-3.5 px-4 text-xs tabular-nums text-muted-foreground">
                      {formatDateShort(inv.dueDate)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-serif font-bold text-foreground tabular-nums">
                      {formatRupiah(parseFloat(inv.total.toString()))}
                    </td>
                    <td className="py-3.5 px-4">
                      <Badge
                        variant="stone"
                        className={`${colorConfig.bg} ${colorConfig.text}`}
                        showDot
                        dotColorClass={colorConfig.dot}
                      >
                        {STATUS_LABELS[inv.status] || inv.status}
                      </Badge>
                    </td>
                    <td
                      className="py-3.5 px-4"
                      onDoubleClick={(e) => e.stopPropagation()}
                    >
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" className="h-8 w-8">
                            <MoreVertical className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem asChild>
                            <Link
                              href={
                                type === "INVOICE"
                                  ? `/invoices/${inv.id}`
                                  : `/quotations/${inv.id}`
                              }
                              className="flex items-center gap-2 cursor-pointer"
                            >
                              <Eye className="h-4 w-4 text-muted-foreground" />
                              Lihat Detail
                            </Link>
                          </DropdownMenuItem>

                          {inv.status === "DRAFT" && (
                            <DropdownMenuItem asChild>
                              <Link
                                href={
                                  type === "INVOICE"
                                    ? `/invoices/${inv.id}/edit`
                                    : `/quotations/${inv.id}/edit`
                                }
                                className="flex items-center gap-2 cursor-pointer"
                              >
                                <Edit className="h-4 w-4 text-muted-foreground" />
                                Edit Dokumen
                              </Link>
                            </DropdownMenuItem>
                          )}

                          {inv.customer?.whatsapp && inv.status !== "PAID" && (
                            <DropdownMenuItem
                              onClick={() => handleSendWA(inv.id)}
                              className="flex items-center gap-2 cursor-pointer"
                            >
                              <MessageSquare className="h-4 w-4 text-emerald-600" />
                              Kirim WA (Pengingat)
                            </DropdownMenuItem>
                          )}

                          <DropdownMenuItem
                            onClick={() => handleDuplicate(inv.id)}
                            className="flex items-center gap-2 cursor-pointer"
                          >
                            <Copy className="h-4 w-4 text-muted-foreground" />
                            Duplikat
                          </DropdownMenuItem>

                          {type === "QUOTATION" && inv.status !== "PAID" && (
                            <DropdownMenuItem
                              onClick={() => handleConvert(inv.id)}
                              className="flex items-center gap-2 cursor-pointer font-semibold text-primary"
                            >
                              <FileSignature className="h-4 w-4 text-primary" />
                              Konversi ke Invoice
                            </DropdownMenuItem>
                          )}

                          {inv.midtransPaymentUrl && inv.status !== "PAID" && (
                            <DropdownMenuItem asChild>
                              <a
                                href={inv.midtransPaymentUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="flex items-center gap-2 cursor-pointer text-indigo-600 font-semibold"
                              >
                                <CreditCard className="h-4 w-4" />
                                Link Pembayaran
                              </a>
                            </DropdownMenuItem>
                          )}

                          {inv.status !== "PAID" && (
                            <>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                onClick={() => handleDelete(inv.id)}
                                className="flex items-center gap-2 cursor-pointer text-destructive focus:text-destructive"
                              >
                                <Trash2 className="h-4 w-4" />
                                Hapus
                              </DropdownMenuItem>
                            </>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
