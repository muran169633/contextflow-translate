export const DOCUMENT_LIMITS = Object.freeze({
  bytes: 20 * 1024 * 1024,
  pages: 100,
  characters: 200000,
  blocks: 2000
});

export function splitDocumentText(text) {
  return text.replace(/\r\n?/g, "\n").trim().split(/\n(?:[^\S\n]*\n)+/).filter(Boolean).flatMap(paragraph => {
    const chunks = [];
    let rest = paragraph.trim();
    while (rest.length > 1500) {
      const boundary = rest.slice(0, 1500).search(/\s\S{0,299}$/u);
      let end = boundary >= 1200 ? boundary : 1500;
      if (/[\uD800-\uDBFF]/.test(rest[end - 1])) end--;
      chunks.push(rest.slice(0, end).trimEnd());
      rest = rest.slice(end).trimStart();
    }
    if (rest) chunks.push(rest);
    return chunks;
  });
}

export function pdfPageText(items) {
  const paragraphs = [];
  let paragraph = "";
  let line = "";
  let previousLine;
  let linePosition;
  for (const item of items) {
    if (typeof item.str !== "string") continue;
    if (!linePosition && item.str.trim()) {
      const [x, y] = item.transform.slice(4);
      linePosition = {x, y, height: item.height};
    }
    line += item.str;
    if (item.hasEOL && line.trim()) flushLine();
  }
  if (line.trim()) flushLine();
  if (paragraph) paragraphs.push(paragraph);
  return paragraphs.join("\n\n");

  function flushLine() {
    const changedParagraph = previousLine && (
      Math.abs(linePosition.y - previousLine.y) > Math.max(1, linePosition.height, previousLine.height) * 1.8 ||
      Math.abs(linePosition.x - previousLine.x) > Math.max(1, linePosition.height) * 1.5
    );
    if (paragraph && changedParagraph) {
      paragraphs.push(paragraph);
      paragraph = "";
    }
    paragraph += (paragraph && !/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]$/u.test(paragraph) ? " " : "") + line.trim();
    line = "";
    previousLine = linePosition;
    linePosition = undefined;
  }
}
