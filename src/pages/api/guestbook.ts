import type { APIRoute } from "astro";

import { errorResponse, jsonResponse } from "../../lib/api-response";
import {
  DailyLimiter,
  MAX_BODY_BYTES,
  MAX_USER_AGENT,
  PER_IP_DAILY_LIMIT,
  UNTRUSTED_NOTICE,
  clampHeader,
  countryCode,
  validateEntry
} from "../../lib/guestbook";
import { createPendingEntry, hasCapacity, listApprovedEntries } from "../../lib/guestbook-store";

export const prerender = false;

const limiter = new DailyLimiter(PER_IP_DAILY_LIMIT);

const NO_STORE = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };

function withHeaders(response: Response, headers: Record<string, string>): Response {
  for (const [key, value] of Object.entries(headers)) response.headers.set(key, value);
  return response;
}

/** Approved entries, newest first. */
export const GET: APIRoute = async () => {
  const entries = await listApprovedEntries();
  return withHeaders(
    jsonResponse({ notice: UNTRUSTED_NOTICE, howToSign: "https://byah.org/llms.txt", entries }),
    { ...NO_STORE, "Access-Control-Allow-Origin": "*" }
  );
};

/** Sign the guestbook. The entry is held for review before it appears. */
export const POST: APIRoute = async ({ request, clientAddress }) => {
  const reply = (response: Response) => withHeaders(response, NO_STORE);

  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) {
    return reply(errorResponse("Send Content-Type: application/json.", 415));
  }
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > MAX_BODY_BYTES) return reply(errorResponse(`Body must be ${MAX_BODY_BYTES} bytes or fewer.`, 413));
  const raw = await request.text();
  if (new TextEncoder().encode(raw).length > MAX_BODY_BYTES) {
    return reply(errorResponse(`Body must be ${MAX_BODY_BYTES} bytes or fewer.`, 413));
  }

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return reply(errorResponse("Body isn't valid JSON.", 400));
  }
  const result = validateEntry(body);
  if (!result.ok) return reply(errorResponse(result.error, 400));

  // All public traffic arrives through the Cloudflare tunnel, which sets this.
  const ip = request.headers.get("cf-connecting-ip") ?? clientAddress;
  if (!limiter.allow(ip)) {
    return reply(errorResponse(`That's ${PER_IP_DAILY_LIMIT} signatures today. Come back tomorrow.`, 429));
  }
  if (!(await hasCapacity())) {
    return reply(errorResponse("The guestbook is full for now. Try again later.", 503));
  }

  await createPendingEntry({
    ...result.value,
    userAgent: clampHeader(request.headers.get("user-agent"), MAX_USER_AGENT),
    country: countryCode(request.headers.get("cf-ipcountry"))
  });
  return reply(
    jsonResponse(
      { status: "pending", message: "Thanks for signing! Entries appear at https://byah.org/guestbook after a human reviews them." },
      202
    )
  );
};
