import crypto from "crypto";
import nodemailer from "nodemailer";
import { NextRequest, NextResponse } from "next/server";
import {
  OTP_COOKIE_NAME,
  getSessionFromRequest,
  hashOtpWithNonce,
  signOtpChallenge,
  verifyOtpChallenge,
} from "@/lib/server-auth";

export const runtime = "nodejs";

const OTP_TTL_MS = 5 * 60 * 1000; // 5 minutes
const RESEND_COOLDOWN_MS = 60 * 1000; // 60 seconds
const RATE_WINDOW_MS = 10 * 60 * 1000; // 10 minutes
const MAX_OTP_REQUESTS = 5;

const otpRateMap = new Map<string, { count: number; resetAt: number }>();

function checkOtpRateLimit(key: string): boolean {
  const now = Date.now();
  const entry = otpRateMap.get(key);
  if (!entry || now > entry.resetAt) {
    otpRateMap.set(key, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return true;
  }
  if (entry.count >= MAX_OTP_REQUESTS) {
    return false;
  }
  entry.count += 1;
  return true;
}

function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  if (!local || !domain) return email;
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}${"*".repeat(Math.max(3, local.length - visible.length))}@${domain}`;
}

export async function POST(req: NextRequest) {
  try {
    const session = getSessionFromRequest(req);
    if (!session) {
      return NextResponse.json(
        { error: "Sesi login tidak ditemukan atau telah berakhir. Silakan login ulang." },
        { status: 401 }
      );
    }

    if (session.role !== "OWNER" || !session.accountId) {
      return NextResponse.json(
        { error: "Fitur verifikasi OTP Gmail ini khusus untuk akun Owner." },
        { status: 403 }
      );
    }

    const body = await req.json();
    const rawEmail = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const reqAccountId = typeof body.accountId === "string" ? body.accountId : "";
    const storeName = typeof body.storeName === "string" ? body.storeName.trim() : "KELOKRA";

    if (reqAccountId && reqAccountId !== session.accountId) {
      return NextResponse.json(
        { error: "Forbidden: Anda hanya dapat meminta OTP untuk akun Owner Anda sendiri." },
        { status: 403 }
      );
    }

    const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
    if (!emailRegex.test(rawEmail)) {
      return NextResponse.json(
        { error: "Format alamat email Gmail tidak valid." },
        { status: 400 }
      );
    }

    // Enforce 60s resend cooldown via signed cookie timestamp
    const existingChallenge = verifyOtpChallenge(req.cookies.get(OTP_COOKIE_NAME)?.value);
    if (
      existingChallenge &&
      existingChallenge.accountId === session.accountId &&
      Date.now() - existingChallenge.issuedAt < RESEND_COOLDOWN_MS
    ) {
      const waitSec = Math.ceil(
        (RESEND_COOLDOWN_MS - (Date.now() - existingChallenge.issuedAt)) / 1000
      );
      return NextResponse.json(
        { error: `Tunggu ${waitSec} detik sebelum meminta ulang kode OTP.` },
        { status: 429 }
      );
    }

    const ip =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
    if (!checkOtpRateLimit(`${ip}:${session.accountId}`)) {
      return NextResponse.json(
        { error: "Batas permintaan OTP tercapai (maks. 5 kali per 10 menit). Coba lagi nanti." },
        { status: 429 }
      );
    }

    const otp = String(crypto.randomInt(100000, 1000000));
    const nonce = crypto.randomBytes(16).toString("hex");
    const now = Date.now();
    const exp = now + OTP_TTL_MS;
    const otpHash = hashOtpWithNonce(nonce, otp);

    const token = signOtpChallenge({
      accountId: session.accountId,
      email: rawEmail,
      otpHash,
      nonce,
      attempts: 0,
      issuedAt: now,
      exp,
    });

    const safeStoreName = storeName.replace(/[<>&"]/g, "");
    const subject = `Kode Verifikasi KELOKRA (${storeName})`;
    const textBody = [
      `Halo ${storeName},`,
      "",
      `Berikut adalah kode verifikasi 6 digit untuk pembaruan kata sandi akun Owner Anda di KELOKRA:`,
      "",
      `    ${otp}`,
      "",
      `Kode ini berlaku selama 5 menit. Demi keamanan toko Anda, jangan bagikan kode ini kepada siapa pun.`,
      "",
      `Salam,`,
      `Tim KELOKRA POS`,
    ].join("\n");

    const htmlBody = `<!DOCTYPE html>
<html lang="id">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"></head>
<body style="margin:0;padding:24px;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;">
  <div style="max-width:480px;margin:0 auto;background:#ffffff;padding:28px;border:1px solid #e2e8f0;border-radius:16px;color:#0f2933;">
    <h2 style="margin:0 0 8px;font-size:18px;color:#0f2933;">Kode Verifikasi KELOKRA POS</h2>
    <p style="font-size:14px;line-height:1.5;color:#475569;margin:0 0 20px;">
      Halo <b>${safeStoreName}</b>, gunakan kode verifikasi berikut untuk melanjutkan pembaruan kata sandi akun Owner Anda:
    </p>
    <div style="background:#ecfdf5;border:1px solid #a7f3d0;border-radius:12px;padding:18px;text-align:center;margin-bottom:20px;">
      <p style="font-size:11px;color:#047857;margin:0 0 6px;font-weight:700;letter-spacing:1px;">KODE VERIFIKASI (BERLAKU 5 MENIT)</p>
      <p style="font-size:32px;font-weight:800;letter-spacing:6px;margin:0;color:#0f2933;">${otp}</p>
    </div>
    <p style="font-size:12px;line-height:1.5;color:#64748b;margin:0;">
      Jangan bagikan kode ini kepada siapa pun. Jika Anda tidak melakukan permintaan ini, Anda dapat mengabaikan email ini.
    </p>
  </div>
</body>
</html>`;

    const resendApiKey = process.env.RESEND_API_KEY?.trim();
    const resendFrom =
      process.env.RESEND_FROM_EMAIL?.trim() || "KELOKRA POS <noreply@kelokra.web.id>";

    const gmailUser = (
      process.env.GMAIL_USER || process.env.GMAIL_SMTP_USER
    )?.trim();
    const gmailAppPassword = (
      process.env.GMAIL_APP_PASSWORD || process.env.GMAIL_SMTP_APP_PASSWORD
    )
      ?.replace(/\s+/g, "")
      .trim();
    let deliveryMode: "GMAIL_SMTP" | "SIMULATION" = "SIMULATION";

    if (resendApiKey) {
      try {
        const resendRes = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${resendApiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            from: resendFrom,
            to: [rawEmail],
            subject,
            text: textBody,
            html: htmlBody,
          }),
        });
        if (!resendRes.ok) {
          const errText = await resendRes.text();
          throw new Error(`Resend HTTP ${resendRes.status}: ${errText}`);
        }
        deliveryMode = "GMAIL_SMTP";
      } catch (resendErr) {
        console.error(
          "Resend email error:",
          resendErr instanceof Error ? resendErr.message : resendErr
        );
        return NextResponse.json(
          {
            error:
              "Gagal mengirim email OTP via Resend. Periksa RESEND_API_KEY dan verifikasi domain pengirim.",
          },
          { status: 502 }
        );
      }
    } else if (gmailUser && gmailAppPassword) {
      try {
        const transporter = nodemailer.createTransport({
          host: "smtp.gmail.com",
          port: 465,
          secure: true,
          connectionTimeout: 10000,
          greetingTimeout: 10000,
          auth: {
            user: gmailUser,
            pass: gmailAppPassword,
          },
        });

        await transporter.sendMail({
          from: `"KELOKRA POS" <${gmailUser}>`,
          replyTo: gmailUser,
          to: rawEmail,
          subject,
          headers: {
            "X-Entity-Ref-ID": nonce,
          },
          text: textBody,
          html: htmlBody,
        });

        deliveryMode = "GMAIL_SMTP";
      } catch (smtpErr) {
        console.error(
          "Gmail SMTP error:",
          smtpErr instanceof Error ? smtpErr.message : smtpErr
        );
        return NextResponse.json(
          {
            error:
              "Gagal mengirim email via Gmail SMTP. Periksa GMAIL_USER dan GMAIL_APP_PASSWORD (16 huruf Sandi Aplikasi) pada konfigurasi server.",
          },
          { status: 502 }
        );
      }
    }

    const res = NextResponse.json({
      success: true,
      deliveryMode,
      maskedEmail: maskEmail(rawEmail),
      expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
      resendCooldownSeconds: Math.floor(RESEND_COOLDOWN_MS / 1000),
      ...(deliveryMode === "SIMULATION" ? { simulationOtp: otp } : {}),
    });

    res.cookies.set(OTP_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: Math.floor(OTP_TTL_MS / 1000),
    });

    return res;
  } catch {
    return NextResponse.json(
      { error: "Gagal memproses permintaan kode OTP." },
      { status: 500 }
    );
  }
}
