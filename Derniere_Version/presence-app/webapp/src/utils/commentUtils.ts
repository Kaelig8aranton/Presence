export interface ParsedComment {
  text: string;
  images: string[];
}

export const parseComment = (raw: string | undefined): ParsedComment => {
  if (!raw) return { text: '', images: [] };
  try {
    const trimmed = raw.trim();
    if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === 'object') {
        return {
          text: typeof parsed.text === 'string' ? parsed.text : '',
          images: Array.isArray(parsed.images) ? parsed.images : []
        };
      }
    }
  } catch (e) {
    // Fallback if not valid JSON
  }
  return { text: raw, images: [] };
};

export const serializeComment = (text: string, images: string[]): string => {
  if (!images || images.length === 0) {
    return text; // Preserve plain text format
  }
  return JSON.stringify({ text, images });
};
