import crypto from "crypto";
import { timingSafeEqualString } from "@/lib/crypto-safe";
import { decryptSecret } from "@/lib/secretBox";
import { appUrl } from "@/lib/appUrl";
import type { SnapItem } from "@/lib/snapItems";

export interface MidtransCredentials {
  serverKey: string;
  clientKey: string;
  isProduction: boolean;
}

// Akun platform: HANYA untuk tagihan langganan Nombokin.
export function platformCredentials(): MidtransCredentials {
  return {
    serverKey: process.env.MIDTRANS_SERVER_KEY ?? "",
    clientKey: process.env.NEXT_PUBLIC_MIDTRANS_CLIENT_KEY ?? "",
    isProduction: process.env.MIDTRANS_IS_PRODUCTION === "true",
  };
}

// Akun milik tenant: untuk pembayaran invoice klien.
export function tenantCredentials(tenant: {
  midtransServerKeyEnc: string | null;
  midtransClientKey: string | null;
  midtransIsProduction: boolean;
}): MidtransCredentials | null {
  if (!tenant.midtransServerKeyEnc) return null;
  return {
    serverKey: decryptSecret(tenant.midtransServerKeyEnc),
    clientKey: tenant.midtransClientKey ?? "",
    isProduction: tenant.midtransIsProduction,
  };
}

export function snapHost(c: MidtransCredentials): string {
  return c.isProduction ? "https://app.midtrans.com" : "https://app.sandbox.midtrans.com";
}

function authHeader(c: MidtransCredentials): string {
  return `Basic ${Buffer.from(`${c.serverKey}:`).toString("base64")}`;
}

export interface MidtransTransaction {
  orderId: string;
  grossAmount: number;
  customerName: string;
  customerEmail?: string;
  items: SnapItem[];
}

export interface MidtransSnapResponse {
  token: string;
  redirect_url: string;
}

export async function createSnapTransaction(
  credentials: MidtransCredentials,
  transaction: MidtransTransaction
): Promise<MidtransSnapResponse> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Authorization: authHeader(credentials),
  };
  // Arahkan notifikasi ke app ini tanpa perlu diset di dashboard tiap tenant.
  const base = appUrl();
  if (base.startsWith("https://")) headers["X-Override-Notification"] = `${base}/api/midtrans/webhook`;

  const response = await fetch(`${snapHost(credentials)}/snap/v1/transactions`, {
    method: "POST",
    headers,
    signal: AbortSignal.timeout(15000),
    body: JSON.stringify({
      transaction_details: {
        order_id: transaction.orderId,
        gross_amount: Math.round(transaction.grossAmount),
      },
      customer_details: {
        first_name: transaction.customerName,
        email: transaction.customerEmail ?? undefined,
      },
      item_details: transaction.items,
      enabled_payments: [
        "credit_card", "bca_va", "bni_va", "bri_va", "mandiri_va",
        "permata_va", "other_va", "gopay", "shopeepay", "qris",
      ],
      credit_card: { secure: true },
    }),
  });

  if (!response.ok) {
    throw new Error(`Midtrans error: ${response.status} ${await response.text()}`);
  }
  return response.json() as Promise<MidtransSnapResponse>;
}

export interface MidtransStatusResult {
  transaction_id: string;
  transaction_status: string;
  fraud_status?: string;
  gross_amount?: string;
}

export async function getTransactionStatus(
  credentials: MidtransCredentials,
  orderId: string
): Promise<MidtransStatusResult> {
  const host = credentials.isProduction ? "https://api.midtrans.com" : "https://api.sandbox.midtrans.com";
  const response = await fetch(`${host}/v2/${encodeURIComponent(orderId)}/status`, {
    headers: { Accept: "application/json", Authorization: authHeader(credentials) },
    signal: AbortSignal.timeout(15000),
  });
  const notFound = { transaction_id: "", transaction_status: "not_found" };
  if (response.status === 404) return notFound;
  if (!response.ok) {
    throw new Error(`Midtrans status error: ${response.status} ${await response.text()}`);
  }
  const json = await response.json();
  if (String(json.status_code) === "404") return notFound;
  if (String(json.status_code) === "401") throw new Error("Midtrans status error: 401");
  return {
    transaction_id: json.transaction_id as string,
    transaction_status: json.transaction_status as string,
    fraud_status: json.fraud_status as string | undefined,
    gross_amount: json.gross_amount !== undefined ? String(json.gross_amount) : undefined,
  };
}

export function verifyMidtransSignature(
  serverKey: string,
  orderId: string,
  statusCode: string,
  grossAmount: string,
  signatureKey: string
): boolean {
  const expected = crypto
    .createHash("sha512")
    .update(`${orderId}${statusCode}${grossAmount}${serverKey}`)
    .digest("hex");
  return timingSafeEqualString(expected, signatureKey);
}

export function isPaymentSuccessful(transactionStatus: string, fraudStatus?: string): boolean {
  if (transactionStatus === "capture") return fraudStatus === "accept" || !fraudStatus;
  return transactionStatus === "settlement";
}

export function isPaymentFailed(transactionStatus: string): boolean {
  return ["deny", "cancel", "expire", "failure"].includes(transactionStatus);
}
