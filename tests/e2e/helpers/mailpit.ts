const MAILPIT_API = process.env.MAILPIT_API_URL ?? 'http://127.0.0.1:18025';

type MailpitAddress = {
  Name?: string;
  Address: string;
};

type MailpitMessageSummary = {
  ID: string;
  Created: string;
  Subject: string;
  To: MailpitAddress[];
};

type MailpitMessagesResponse = {
  messages: MailpitMessageSummary[];
};

type MailpitMessageDetail = {
  ID: string;
  Subject: string;
  Text: string;
  HTML: string;
};

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) {
    throw new Error(`Mailpit request failed (${response.status}) for ${url}`);
  }
  return (await response.json()) as T;
}

export async function listMailpitMessageIdsFor(email: string): Promise<Set<string>> {
  const target = email.trim().toLowerCase();
  const data = await fetchJson<MailpitMessagesResponse>(`${MAILPIT_API}/api/v1/messages?limit=100`);
  const ids = new Set<string>();
  for (const msg of data.messages ?? []) {
    const matched = (msg.To ?? []).some((addr) => addr.Address.trim().toLowerCase() === target);
    if (matched) ids.add(msg.ID);
  }
  return ids;
}

export async function waitForOtpCode(
  email: string,
  options: { excludeIds?: Set<string>; timeoutMs?: number; pollMs?: number } = {},
): Promise<{ code: string; messageId: string }> {
  const target = email.trim().toLowerCase();
  const excludeIds = options.excludeIds ?? new Set<string>();
  const timeoutMs = options.timeoutMs ?? 15_000;
  const pollMs = options.pollMs ?? 250;
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const list = await fetchJson<MailpitMessagesResponse>(
      `${MAILPIT_API}/api/v1/messages?limit=100`,
    );
    const match = (list.messages ?? []).find(
      (msg) =>
        !excludeIds.has(msg.ID) &&
        (msg.To ?? []).some((addr) => addr.Address.trim().toLowerCase() === target),
    );
    if (match) {
      const detail = await fetchJson<MailpitMessageDetail>(
        `${MAILPIT_API}/api/v1/message/${encodeURIComponent(match.ID)}`,
      );
      const body = detail.Text || detail.HTML || '';
      const codeMatch = body.match(/\b(\d{6})\b/);
      if (!codeMatch) {
        throw new Error(`No 6-digit OTP found in Mailpit message ${match.ID}`);
      }
      return { code: codeMatch[1], messageId: match.ID };
    }
    await new Promise((resolve) => setTimeout(resolve, pollMs));
  }

  throw new Error(`Timed out waiting for OTP email to ${target} in Mailpit`);
}
