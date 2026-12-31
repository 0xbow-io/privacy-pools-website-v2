/** Stands in for an HTML body. A server behind this app answers in JSON, so HTML comes from a gateway in front of it. */
const ERROR_PAGE = 'an error page came back in place of an answer';

/**
 * The error for a response that isn't ok: its status, then the body, which
 * carries the server's reason. On HTTP/2 `statusText` is empty, so the body is
 * often the only reason there is. An HTML body becomes ERROR_PAGE, so markup
 * never reaches the screen.
 */
export async function httpAnswerError(response: Response): Promise<Error> {
  const body = await response.text().catch(() => '');
  const html = /text\/html/i.test(response.headers.get('content-type') ?? '') || /^\s*<(?:!doctype|html)\b/i.test(body);
  const detail = [response.statusText, html ? ERROR_PAGE : body.slice(0, 500)].filter(Boolean).join(': ');
  return new Error(`HTTP ${response.status}${detail ? `: ${detail}` : ''}`);
}

/** Whether `message` reports a gateway's error page, which says nothing about what the server behind it did. */
export function isErrorPageAnswer(message: string): boolean {
  return message.includes(ERROR_PAGE);
}
