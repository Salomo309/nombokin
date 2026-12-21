// Transisi status yang diizinkan. PAID bersifat final agar pembukuan tidak bisa diubah.
export type Status = "DRAFT" | "SENT" | "PAID" | "OVERDUE" | "EXPIRED" | "CANCELLED";

const TRANSITIONS: Record<Status, Status[]> = {
  DRAFT: ["SENT", "PAID", "CANCELLED"],
  SENT: ["DRAFT", "PAID", "OVERDUE", "EXPIRED", "CANCELLED"],
  OVERDUE: ["SENT", "PAID", "EXPIRED", "CANCELLED"],
  EXPIRED: ["SENT", "CANCELLED"],
  CANCELLED: ["DRAFT"],
  PAID: [],
};

export function allowedStatuses(current: string, type: "INVOICE" | "QUOTATION"): Status[] {
  const next = TRANSITIONS[current as Status] ?? [];
  return type === "QUOTATION" ? next.filter((s) => s !== "PAID" && s !== "OVERDUE") : next;
}

export function isPayable(status: string): boolean {
  return status === "SENT" || status === "OVERDUE";
}
