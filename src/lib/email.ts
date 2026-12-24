import nodemailer from "nodemailer";

export interface SendOtpEmailOptions {
  to: string;
  otp: string;
  expiresMinutes: number;
}

function buildOtpHtml(to: string, otp: string, expiresMinutes: number): string {
  const requestedAt = new Date().toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  });

  return `
    <div style="margin: 0; padding: 24px 12px; background-color: #07040E; font-family: 'Segoe UI', Arial, sans-serif; color: #F7F3FF;">
      <div style="max-width: 520px; margin: 0 auto; padding: 28px; background: #0B0714; border: 1px solid #2A2042; border-radius: 16px;">
        <div style="display: flex; align-items: center; margin-bottom: 18px;">
          <span style="display: inline-block; padding: 6px 12px; border-radius: 999px; background: linear-gradient(135deg, #FF6B2C, #FF3D81); color: #0B0714; font-weight: 800; font-size: 13px; letter-spacing: 0.4px;">
            TWIGGY GENIE
          </span>
        </div>

        <h1 style="margin: 0 0 8px; font-size: 22px; color: #F7F3FF;">
          Your Sign-In Verification Code
        </h1>
        <p style="margin: 0 0 20px; font-size: 14px; line-height: 1.6; color: #D4CCE6;">
          Hello, we received a request to sign in to <strong>Twiggy Genie</strong> using
          <span style="color: #FF6B2C;">${to}</span>. Enter the 6-digit one-time password below to continue:
        </p>

        <div style="margin: 0 0 20px; padding: 18px; text-align: center; background: #161026; border: 1px solid #382B56; border-radius: 12px;">
          <div style="font-size: 11px; text-transform: uppercase; letter-spacing: 1.5px; color: #A89EC4; margin-bottom: 6px;">
            One-Time Password
          </div>
          <div style="font-size: 36px; font-weight: 800; letter-spacing: 10px; color: #2EE6A6;">
            ${otp}
          </div>
        </div>

        <div style="margin: 0 0 20px; padding: 14px 16px; background: #120D1F; border: 1px solid #251C3B; border-radius: 10px; font-size: 13px; line-height: 1.6; color: #CFC7E2;">
          <div style="font-weight: 700; color: #F7F3FF; margin-bottom: 6px;">Code Details &amp; Security</div>
          <ul style="margin: 0; padding-left: 18px;">
            <li><strong>Valid for:</strong> ${expiresMinutes} minutes (expires automatically)</li>
            <li><strong>Attempts allowed:</strong> Up to 5 verification attempts</li>
            <li><strong>Requested at:</strong> ${requestedAt} IST</li>
            <li><strong>Single use:</strong> This code becomes invalid as soon as you sign in</li>
          </ul>
        </div>

        <div style="margin: 0 0 18px; padding: 12px 14px; border-left: 3px solid #FF6B2C; background: rgba(255, 107, 44, 0.08); border-radius: 6px; font-size: 12.5px; line-height: 1.55; color: #E2DCF0;">
          <strong>Security tip:</strong> Never share this OTP with anyone. Twiggy Genie will never ask you for your code over phone, SMS, or chat.
        </div>

        <p style="margin: 0 0 14px; font-size: 13px; line-height: 1.55; color: #B8AFD0;">
          Once signed in, you can set your diet &amp; allergen guardrails, chat with Genie to search 120+ restaurants across 6 cities, and track your orders live.
        </p>

        <hr style="border: none; border-top: 1px solid #241B38; margin: 18px 0;" />

        <p style="margin: 0; font-size: 12px; line-height: 1.5; color: #8D83A8;">
          Didn&apos;t request this code? Someone may have typed your email by mistake — you can safely ignore this message and no changes will be made.
        </p>
      </div>
    </div>
  `;
}

function buildOtpText(to: string, otp: string, expiresMinutes: number): string {
  const requestedAt = new Date().toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  });

  return [
    "Twiggy Genie — Sign-In Verification Code",
    "",
    `We received a request to sign in to Twiggy Genie with ${to}.`,
    "",
    `Your 6-digit OTP: ${otp}`,
    "",
    "Code Details & Security:",
    `- Valid for: ${expiresMinutes} minutes`,
    "- Attempts allowed: Up to 5 verification attempts",
    `- Requested at: ${requestedAt} IST`,
    "- Single use: Invalidated immediately after sign-in",
    "",
    "Security tip: Never share this code with anyone. Twiggy Genie will never ask for your OTP over phone, SMS, or chat.",
    "",
    "If you did not request this code, you can safely ignore this email.",
  ].join("\n");
}

export async function sendOtpEmail({
  to,
  otp,
  expiresMinutes,
}: SendOtpEmailOptions): Promise<{ delivered: boolean; mode: "brevo" | "gmail" | "console" }> {
  const brevoKey = process.env.BREVO_SMTP_KEY?.trim();
  const brevoUser = process.env.BREVO_SMTP_USER?.trim();
  const gmailUser = process.env.GMAIL_USER?.trim();
  const gmailPass = process.env.GMAIL_APP_PASSWORD?.trim();

  const subject = `Your Twiggy Genie sign-in code: ${otp} (valid for ${expiresMinutes} min)`;
  const text = buildOtpText(to, otp, expiresMinutes);
  const html = buildOtpHtml(to, otp, expiresMinutes);

  if (brevoKey && brevoUser) {
    const transporter = nodemailer.createTransport({
      host: "smtp-relay.brevo.com",
      port: 587,
      secure: false,
      auth: {
        user: brevoUser,
        pass: brevoKey,
      },
    });

    await transporter.sendMail({
      from: process.env.EMAIL_FROM || `Twiggy Genie <${brevoUser}>`,
      to,
      subject,
      text,
      html,
    });

    return { delivered: true, mode: "brevo" };
  }

  if (gmailUser && gmailPass) {
    const transporter = nodemailer.createTransport({
      service: "gmail",
      auth: { user: gmailUser, pass: gmailPass },
    });

    await transporter.sendMail({
      from: process.env.EMAIL_FROM || `Twiggy Genie <${gmailUser}>`,
      to,
      subject,
      text,
      html,
    });

    return { delivered: true, mode: "gmail" };
  }

  if (process.env.NODE_ENV !== "test") {
    console.info(
      `[DEV OTP] To: ${to} | Code: ${otp} (expires in ${expiresMinutes} min)`
    );
  }
  return { delivered: true, mode: "console" };
}

export interface SendPriceAlertEmailOptions {
  to: string;
  dishName: string;
  restaurantName: string;
  oldPrice: number;
  newPrice: number;
  targetPrice: number;
}

export async function sendPriceAlertEmail({
  to,
  dishName,
  restaurantName,
  oldPrice,
  newPrice,
  targetPrice,
}: SendPriceAlertEmailOptions): Promise<{ delivered: boolean; mode: "brevo" | "gmail" | "console" }> {
  const brevoKey = process.env.BREVO_SMTP_KEY?.trim();
  const brevoUser = process.env.BREVO_SMTP_USER?.trim();
  const gmailUser = process.env.GMAIL_USER?.trim();
  const gmailPass = process.env.GMAIL_APP_PASSWORD?.trim();
  const appUrl = (process.env.APP_BASE_URL || "http://localhost:3000").replace(/\/$/, "");
  const saved = Math.max(0, oldPrice - newPrice);

  const subject = `Price Drop Alert: ${dishName} is now ₹${newPrice} (Target: ₹${targetPrice})`;
  const text = [
    "Twiggy Genie — Price Drop Alert!",
    "",
    `Good news! Your favorite dish "${dishName}" from ${restaurantName} dropped to ₹${newPrice} (your target was ₹${targetPrice}).`,
    saved > 0 ? `You save ₹${saved} compared to ₹${oldPrice}.` : "",
    "",
    `Order now: ${appUrl}/chat`,
  ]
    .filter(Boolean)
    .join("\n");

  const html = `
    <div style="margin: 0; padding: 24px 12px; background-color: #07040E; font-family: 'Segoe UI', Arial, sans-serif; color: #F7F3FF;">
      <div style="max-width: 520px; margin: 0 auto; padding: 28px; background: #0B0714; border: 1px solid #2A2042; border-radius: 16px;">
        <span style="display: inline-block; padding: 6px 12px; border-radius: 999px; background: linear-gradient(135deg, #FF6B2C, #FF3D81); color: #0B0714; font-weight: 800; font-size: 12px; letter-spacing: 0.4px;">
          TWIGGY GENIE · PRICE ALERT
        </span>
        <h1 style="margin: 16px 0 8px; font-size: 22px; color: #F7F3FF;">
          ${dishName} dropped to ₹${newPrice}!
        </h1>
        <p style="margin: 0 0 18px; font-size: 14px; line-height: 1.6; color: #D4CCE6;">
          Your favorite dish at <strong style="color: #FF6B2C;">${restaurantName}</strong> is now at or below your target price of <strong>₹${targetPrice}</strong>.
        </p>
        <div style="margin: 0 0 20px; padding: 16px; background: #161026; border: 1px solid #382B56; border-radius: 12px; display: flex; justify-content: space-between; align-items: center;">
          <div>
            <div style="font-size: 11px; text-transform: uppercase; color: #A89EC4;">New Price</div>
            <div style="font-size: 30px; font-weight: 800; color: #2EE6A6;">₹${newPrice}</div>
          </div>
          ${
            saved > 0
              ? `<div style="text-align: right;">
                  <div style="font-size: 12px; color: #A89EC4; text-decoration: line-through;">₹${oldPrice}</div>
                  <div style="font-size: 13px; font-weight: 700; color: #FF6B2C;">Save ₹${saved}</div>
                </div>`
              : ""
          }
        </div>
        <a href="${appUrl}/chat" style="display: inline-block; padding: 12px 22px; border-radius: 999px; background: #2EE6A6; color: #0B0714; font-weight: 700; font-size: 14px; text-decoration: none;">
          Order on Twiggy Genie →
        </a>
      </div>
    </div>
  `;

  if (brevoKey && brevoUser) {
    const transporter = nodemailer.createTransport({
      host: "smtp-relay.brevo.com",
      port: 587,
      secure: false,
      auth: { user: brevoUser, pass: brevoKey },
    });
    await transporter.sendMail({
      from: process.env.EMAIL_FROM || `Twiggy Genie <${brevoUser}>`,
      to,
      subject,
      text,
      html,
    });
    return { delivered: true, mode: "brevo" };
  }

  if (gmailUser && gmailPass) {
    const transporter = nodemailer.createTransport({
      service: "gmail",
      auth: { user: gmailUser, pass: gmailPass },
    });
    await transporter.sendMail({
      from: process.env.EMAIL_FROM || `Twiggy Genie <${gmailUser}>`,
      to,
      subject,
      text,
      html,
    });
    return { delivered: true, mode: "gmail" };
  }

  if (process.env.NODE_ENV !== "test") {
    console.info(
      `[DEV PRICE ALERT] To: ${to} | ${dishName} (${restaurantName}) ₹${oldPrice} -> ₹${newPrice} (target ₹${targetPrice})`
    );
  }
  return { delivered: true, mode: "console" };
}
