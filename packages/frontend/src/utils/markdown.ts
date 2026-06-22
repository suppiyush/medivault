/**
 * Convert a safe subset of Markdown to HTML for chat rendering.
 *
 * Security model: the raw text is HTML-ESCAPED FIRST, so any tags or scripts the
 * model emits (e.g. <script>, onerror=, javascript:) become inert text. Only our
 * own whitelisted tags (<strong>, <em>, <code>, <ul>/<ol>/<li>, <p>, <a>) are
 * then introduced. This means the output is safe to pass to dangerouslySetInnerHTML
 * without a separate sanitizer — nothing the model produces can execute.
 */
function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function inline(text: string): string {
  return text
    // bold **text**
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    // italic *text* or _text_ (avoid touching ** which is already consumed)
    .replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>")
    .replace(/(^|[^_])_([^_\n]+)_/g, "$1<em>$2</em>")
    // inline code `code`
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    // links [text](https://…) — only http/https allowed (already escaped)
    .replace(
      /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
      '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>',
    );
}

export function mdToSafeHtml(src: string): string {
  const lines = escapeHtml(src ?? "").split(/\r?\n/);
  const out: string[] = [];
  let list: "ul" | "ol" | null = null;
  const closeList = () => { if (list) { out.push(`</${list}>`); list = null; } };

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) { closeList(); continue; }

    const heading = /^#{1,6}\s+(.*)$/.exec(line);
    if (heading) { closeList(); out.push(`<div class="md-h">${inline(heading[1])}</div>`); continue; }

    const ulItem = /^[-*]\s+(.*)$/.exec(line);
    if (ulItem) {
      if (list !== "ul") { closeList(); out.push("<ul>"); list = "ul"; }
      out.push(`<li>${inline(ulItem[1])}</li>`);
      continue;
    }

    const olItem = /^\d+\.\s+(.*)$/.exec(line);
    if (olItem) {
      if (list !== "ol") { closeList(); out.push("<ol>"); list = "ol"; }
      out.push(`<li>${inline(olItem[1])}</li>`);
      continue;
    }

    closeList();
    out.push(`<p>${inline(line)}</p>`);
  }
  closeList();
  return out.join("");
}
