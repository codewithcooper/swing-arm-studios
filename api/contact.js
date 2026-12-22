"use strict";

// Vercel Node function. No credentials or user-submitted details are logged.
// Configure Resend and/or a dedicated Swing Arm Supabase project before using.
const TYPES = new Set(["new_app", "existing_app", "website", "care", "other"]);
const STAGES = new Set(["idea", "planning", "building", "stuck", "launched"]);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const { shouldSilentlyDrop, linkCount } = require("../lib/contact-spam");

function respond(res, status, body) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  return res.status(status).json(body);
}
function value(text, limit) {
  return typeof text === "string" ? text.trim().slice(0, limit + 1) : "";
}
async function storeInquiry(inquiry) {
  const url = process.env.CONTACT_SUPABASE_URL;
  const key = process.env.CONTACT_SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return false;
  try {
    const response = await fetch(url.replace(/\/$/, "") + "/rest/v1/studio_inquiries", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "apikey": key,
        "Authorization": "Bearer " + key,
        "Prefer": "return=minimal"
      },
      body: JSON.stringify({
        name: inquiry.name,
        email: inquiry.email,
        phone: inquiry.phone || null,
        project_type: inquiry.projectType,
        project_stage: inquiry.projectStage,
        description: inquiry.description,
        source: "swingarmstudios.com"
      }),
      signal: AbortSignal.timeout(8000)
    });
    if (!response.ok) console.error("Inquiry storage rejected; status:", response.status);
    return response.ok;
  } catch {
    console.error("Inquiry storage unavailable");
    return false;
  }
}
async function emailInquiry(inquiry, manyLinks) {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.CONTACT_FROM_EMAIL;
  if (!key || !from) return false;
  const to = process.env.CONTACT_TO_EMAIL || "brian@swingarmstudios.com";
  const message = [
    "New inquiry from Swing Arm Studios",
    "", "Name: " + inquiry.name, "Email: " + inquiry.email,
    "Phone: " + (inquiry.phone || "Not provided"),
    "Project type: " + inquiry.projectType,
    "Project stage: " + inquiry.projectStage,
    "", inquiry.description
  ].join("\n");
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Authorization": "Bearer " + key,
        "Content-Type": "application/json",
        "User-Agent": "swing-arm-studios-contact/1.0"
      },
      body: JSON.stringify({
        from, to: [to],
        reply_to: inquiry.email,
        subject: (manyLinks ? "[many links] " : "") + "Swing Arm inquiry: " + inquiry.projectType,
        text: message
      }),
      signal: AbortSignal.timeout(8000)
    });
    if (!response.ok) console.error("Inquiry email rejected; status:", response.status);
    return response.ok;
  } catch {
    console.error("Inquiry email unavailable");
    return false;
  }
}

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return respond(res, 405, { ok: false, message: "Use POST to submit an inquiry." });
  }
  const type = (req.headers["content-type"] || "").split(";")[0].trim().toLowerCase();
  if (type !== "application/json") return respond(res, 415, { ok: false, message: "Invalid request format." });
  if (Number(req.headers["content-length"] || 0) > 24000)
    return respond(res, 413, { ok: false, message: "Message is too long." });
  const origin = req.headers.origin;
  if (origin) {
    try {
      if (new URL(origin).host !== req.headers.host)
        return respond(res, 403, { ok: false, message: "Invalid submission origin." });
    } catch {
      return respond(res, 403, { ok: false, message: "Invalid submission origin." });
    }
  }
  let body = req.body;
  try { if (typeof body === "string") body = JSON.parse(body); }
  catch { return respond(res, 400, { ok: false, message: "Invalid message format." }); }
  if (!body || typeof body !== "object" || Array.isArray(body))
    return respond(res, 400, { ok: false, message: "Invalid message format." });
  if (JSON.stringify(body).length > 24000)
    return respond(res, 413, { ok: false, message: "Message is too long." });
  // Suspicious messages must not trigger any delivery or persistence.
  // The response has the same success shape and status as a real submission.
  if (shouldSilentlyDrop(body, req.headers)) {
    const storage = Boolean(process.env.CONTACT_SUPABASE_URL && process.env.CONTACT_SUPABASE_SERVICE_ROLE_KEY);
    const email = Boolean(process.env.RESEND_API_KEY && process.env.CONTACT_FROM_EMAIL);
    return respond(res, 200, { ok: true, mode: storage && email ? "emailed_and_saved" : email ? "emailed" : "saved" });
  }
  const inquiry = {
    name: value(body.name, 120),
    email: value(body.email, 254),
    phone: value(body.phone, 40),
    projectType: value(body.projectType, 40),
    projectStage: value(body.projectStage, 40),
    description: value(body.description, 4000)
  };
  if (inquiry.name.length < 2 || inquiry.name.length > 120 ||
      inquiry.email.length > 254 || !EMAIL.test(inquiry.email) ||
      inquiry.phone.length > 40 || !TYPES.has(inquiry.projectType) ||
      !STAGES.has(inquiry.projectStage) ||
      inquiry.description.length < 20 || inquiry.description.length > 4000)
    return respond(res, 422, { ok: false, message: "Check your name, email, project details, and message." });

  const hasStorage = Boolean(process.env.CONTACT_SUPABASE_URL && process.env.CONTACT_SUPABASE_SERVICE_ROLE_KEY);
  const hasEmail = Boolean(process.env.RESEND_API_KEY && process.env.CONTACT_FROM_EMAIL);
  if (!hasStorage && !hasEmail)
    return respond(res, 503, { ok: false, message: "Online submission is not configured yet." });

  // Save first: if email is not yet available, a durable private row still
  // counts as received. No success is reported if both providers fail.
  const saved = hasStorage ? await storeInquiry(inquiry) : false;
  const emailed = hasEmail ? await emailInquiry(inquiry, linkCount(body) >= 6) : false;
  if (!saved && !emailed)
    return respond(res, 502, { ok: false, message: "Submission could not be saved or emailed. Please try the email draft." });
  return respond(res, 200, {
    ok: true,
    mode: saved && emailed ? "emailed_and_saved" : emailed ? "emailed" : "saved"
  });
};
