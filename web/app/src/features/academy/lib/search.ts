/** Tiny full-text search over lessons and glossary terms (no dependencies). */

export interface SearchDoc {
  kind: 'lesson' | 'term' | 'tool';
  id: string;
  title: string;
  /** Where it lives, e.g. "Part 3 · Call strategies". */
  where: string;
  text: string;
}

export interface SearchHit extends SearchDoc {
  score: number;
}

export const normalise = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9%]+/g, ' ').trim();

/**
 * Every query word must appear (prefix match) in the title or text. Title matches and exact-phrase
 * matches score higher; lessons rank above terms when tied.
 */
export function search(docs: SearchDoc[], query: string, limit = 20): SearchHit[] {
  const q = normalise(query);
  if (q.length < 2) return [];
  const words = q.split(' ');
  const hits: SearchHit[] = [];
  for (const d of docs) {
    const title = normalise(d.title);
    const text = normalise(d.text);
    const tWords = title.split(' ');
    const xWords = text.split(' ');
    let score = 0;
    let ok = true;
    for (const w of words) {
      const inTitle = tWords.some((x) => x.startsWith(w));
      const inText = inTitle || xWords.some((x) => x.startsWith(w));
      if (!inText) {
        ok = false;
        break;
      }
      score += inTitle ? 5 : 1;
    }
    if (!ok) continue;
    if (title === q) score += 20;
    else if (title.includes(q)) score += 8;
    else if (text.includes(q)) score += 3;
    score += d.kind === 'lesson' ? 0.5 : d.kind === 'tool' ? 0.4 : 0;
    hits.push({ ...d, score });
  }
  return hits.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title)).slice(0, limit);
}
