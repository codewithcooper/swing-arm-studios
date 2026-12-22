"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const handler = require("../api/contact");

const root = path.join(__dirname, "..");
const standard = {
  name: "Taylor Person", email: "taylor@example.invalid", phone: "",
  projectType: "website", projectStage: "planning",
  description: "Please help us build a welcoming website for our local church."
};
const originalFetch = global.fetch;
const originalEnv = {};
for (const name of [
  "RESEND_API_KEY", "CONTACT_FROM_EMAIL", "CONTACT_TO_EMAIL",
  "CONTACT_SUPABASE_URL", "CONTACT_SUPABASE_SERVICE_ROLE_KEY"
]) originalEnv[name] = process.env[name];
process.env.RESEND_API_KEY = "synthetic-test-only";
process.env.CONTACT_FROM_EMAIL = "sender@example.invalid";
process.env.CONTACT_TO_EMAIL = "recipient@example.invalid";
delete process.env.CONTACT_SUPABASE_URL;
delete process.env.CONTACT_SUPABASE_SERVICE_ROLE_KEY;
let sent = 0, id = 0, lastSentBody = null;
global.fetch = async (url, options) => {
  assert.equal(url, "https://api.resend.com/emails");
  assert.equal(options.method, "POST");
  sent += 1;
  try { lastSentBody = JSON.parse(options.body); } catch { lastSentBody = null; }
  return { ok: true, status: 200 };
};
test.after(() => {
  global.fetch = originalFetch;
  for (const [key, value] of Object.entries(originalEnv)) {
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
});
async function post(extra = {}, ip = "198.51.100." + (++id)) {
  const req = {
    method: "POST",
    headers: { "content-type": "application/json", "host": "www.swingarmstudios.com",
      origin: "https://www.swingarmstudios.com", "x-forwarded-for": ip },
    body: { ...standard, startedAt: Date.now() - 5000, ...extra }
  };
  const res = {
    setHeader() { return this; }, status(code) { this.code = code; return this; },
    json(body) { this.body = body; return this; }
  };
  await handler(req, res);
  return res;
}
const successful = res => {
  assert.equal(res.code, 200);
  assert.deepEqual(res.body, { ok: true, mode: "emailed" });
};

test("legitimate inquiry and legitimate one-link SEO request reach intercepted delivery", async () => {
  sent = 0;
  successful(await post());
  successful(await post({ description:
    "Could you help our church with SEO and marketing? Our website is https://ourchurch.org and needs attention." }));
  assert.equal(sent, 2);
});

test("honeypots silently drop without delivery", async () => {
  sent = 0;
  successful(await post({ officeExtensionNote: "bot input" }));
  successful(await post({ website: "legacy trap" }));
  assert.equal(sent, 0);
});

test("sub-three-second response is dropped without delivery", async () => {
  sent = 0;
  successful(await post({ startedAt: Date.now() - 200 }));
  assert.equal(sent, 0);
});

test("missing, invalid, and future timestamps remain accessible", async () => {
  sent = 0;
  for (const startedAt of [undefined, "invalid", Date.now() + 60000])
    successful(await post({ startedAt }));
  assert.equal(sent, 3);
});

test("three links across fields still deliver", async () => {
  sent = 0;
  successful(await post({ name: "Look at https://one.com",
    phone: "www.two.com", description: "Read the site third.io for information." }));
  assert.equal(sent, 1);
});

test("an intake full of links and email addresses delivers", async () => {
  sent = 0;
  successful(await post({ description:
    "Church email: office@samplechurch.org\nContact email: pastor@samplechurch.org\n" +
    "Logo folder: https://example.com/logo-folder\nPhotos folder: https://example.com/photos\n" +
    "Giving link: https://example.com/give\nFacebook: facebook.com/samplechurch" }));
  assert.equal(sent, 1);
});

test("six or more links deliver with a many-links subject flag", async () => {
  sent = 0;
  successful(await post({ description:
    "See https://one.com and https://two.com and https://three.com and " +
    "https://four.com and https://five.com and https://six.com for our work." }));
  assert.equal(sent, 1);
  assert.match(lastSentBody.subject, /^\[many links\] /);
});

test("linked SEO or marketing sales offers silently drop, but requesting SEO help does not", async () => {
  sent = 0;
  successful(await post({ description: "We offer SEO and backlink services. See https://agency.com" }));
  successful(await post({ description: "Our premium digital marketing packages are at www.agency.com" }));
  assert.equal(sent, 0);
});

test("nine attempts from one IP silently rate-limit the ninth", async () => {
  sent = 0;
  for (let index = 0; index < 9; index++) successful(await post({}, "203.0.113.42"));
  assert.equal(sent, 8);
});

test("existing invalid-input validation errors remain visible", async () => {
  sent = 0;
  const res = await post({ name: "X", email: "wrong", description: "short" });
  assert.equal(res.code, 422);
  assert.deepEqual(res.body, { ok: false, message: "Check your name, email, project details, and message." });
  assert.equal(sent, 0);
});

test("bad origins remain rejected", async () => {
  const req = { method: "POST",
    headers: { "content-type": "application/json", host: "www.swingarmstudios.com", origin: "https://attacker.example" },
    body: standard };
  const res = { setHeader() { return this; }, status(code) { this.code = code; return this; },
    json(body) { this.body = body; return this; } };
  await handler(req, res);
  assert.equal(res.code, 403);
});

test("both forms preserve modal and submit UX, translations, district summary and unlisted policy", () => {
  const home = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const script = fs.readFileSync(path.join(root, "main.js"), "utf8");
  const district = fs.readFileSync(path.join(root, "floridadistrict/index.html"), "utf8");
  const sitemap = fs.readFileSync(path.join(root, "sitemap.xml"), "utf8");
  assert.match(home, /<form id="contactForm"[^>]*action="\/api\/contact"/);
  assert.match(home, /<div class="contact-honeypot" hidden aria-hidden="true">[\s\S]*?name="officeExtensionNote" autocomplete="off" tabindex="-1"/);
  assert.match(script, /started\.value = String\(Date\.now\(\)\)/);
  assert.match(script, /submit\.disabled = true/);
  assert.match(script, /submit\.disabled = false/);
  assert.match(district, /<form id="districtContactForm" novalidate>/);
  assert.match(district, /<div hidden aria-hidden="true">[\s\S]*?name="officeExtensionNote" autocomplete="off" tabindex="-1"/);
  assert.match(district, /officeExtensionNote:f\.officeExtensionNote\.value,startedAt:contactStarted/);
  assert.match(district, /contactSnapshot=districtOrderSummary\(\)/);
  assert.match(district, /contactStarted=Date\.now\(\)/);
  assert.match(district, /contactSending=true;districtContactSend\.disabled=true/);
  assert.match(district, /districtContactSend\.hidden=true/);
  for (const lang of ["en", "es", "ht"]) assert.match(district, new RegExp("\\b" + lang + ":\\{title:"));
  assert.match(district, /name="robots" content="noindex,nofollow"/i);
  assert.doesNotMatch(sitemap, /floridadistrict/i);
});
