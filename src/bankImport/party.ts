/**
 * Step 5 of the BT reader: who was paid (or who paid) and the payment note,
 * read from the joined detail text. The name must come out the same every time,
 * because categories and remembered choices are matched on it.
 */
import type { Tx } from './parse';
import { btPlain } from './text';

export interface Party {
  /** Shop, company or person, in title case, at most 80 characters. */
  who: string;
  /** Payment message (/ROC/...), at most 80 characters. */
  note: string;
}

/** Title case: first letter of each word upper (also after . * / -). */
export function titleCase(s: string): string {
  return s.toLowerCase().replace(/(^|[\s.*/-])([a-zăâîșț])/g, (_a, b: string, c: string) => b + c.toUpperCase());
}

/** Cleaning rules, applied in this order. */
export function cleanName(who: string): string {
  return who
    .replace(/^TID:?\s*/i, '')
    .replace(/\s+RRN\b.*$/i, '')
    .replace(/\s+[A-Z]{2,3}\s+\d{5,}.*$/i, '')
    .replace(/\bS\s?R\s?L\b|\bS\.R\.L\.?/gi, '')
    .replace(/C\.I\.F\.?:?\s*\d+/i, '')
    .replace(/\s+\d{6,}\s*$/, '')
    .replace(/\s+[A-Z]{2}\s*$/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/** Text after /ROC/ up to the next `;`, without /RFB/... parts. */
export function extractNote(detail: string): string {
  return ((detail.match(/\/ROC\/([^;]*)/) || [])[1] || '').replace(/\/\/?RFB\/\S*/g, '').trim();
}

export function btParty(t: Pick<Tx, 'detail' | 'type' | 'dir'>): Party {
  const d = t.detail;
  const note = extractNote(d);
  let who: string | null = null;
  let m: RegExpMatchArray | null | undefined;

  if ((m = d.match(/TID:\s*(?:[A-Z0-9]*\d[A-Z0-9]*\s+)?(.+?)(?=\s+valoare tranzactie|\s+RRN|;|$)/i))) {
    // 1. Card payment with terminal id.
    who = m[1];
  } else if ((m = d.match(/;([^;]{2,}?);\s*[A-Z]{2}\d{2}[A-Z0-9]{8,}/))) {
    // 2. Transfer with IBAN: the ;NAME; segment right before it.
    who = m[1];
  } else if (
    (m = [...d.matchAll(/;\s*([A-Za-zĂÂÎȘȚăâîșț][A-Za-zĂÂÎȘȚăâîșț .'-]{2,60}?)\s*(?=;)/g)]
      .filter((x) => !/comision|tranzactie|RON\b|EUR\b/i.test(x[1]))
      .pop()) &&
    !/^E?POS\b/i.test(d)
  ) {
    // 3. Transfer without IBAN (BT Pay P2P, internal): the last ;NAME; segment.
    who = m[1];
  } else if (
    (m = d.match(/^(?:E?POS|ATM)\s+\d{2}\/\d{2}\/\d{4}\s+\S+\s+(.+?)(?=\s+valoare|\s+RRN|\s+comision|;|$)/i))
  ) {
    // 4. Card payment without TID, minus a leading code that contains a digit.
    who = m[1].replace(/^[A-Z]*\d[A-Z0-9]*\s+/i, '');
  }

  // Cash ignores the table above.
  if (/RETRAGERE|DEPUNERE|^ATM/i.test(btPlain(t.type))) {
    const loc = (d.match(/ATM\s+\d{2}\/\d{2}\/\d{4}\s+\S+\s+(.+?)(?=\s+valoare|$)/i) || [])[1];
    const label = /DEPUNERE/.test(btPlain(t.type)) ? 'Cash deposit' : 'Cash withdrawal';
    return {
      who: label + (loc ? ' · ' + loc.toLowerCase().replace(/(^|\s)\S/g, (a) => a.toUpperCase()) : ''),
      note: '',
    };
  }

  if (who) who = cleanName(who);
  if (!who && !t.type) who = t.dir === 'in' ? 'Money in' : 'Money out';
  return {
    who: who ? titleCase(who).slice(0, 80) : t.type || (t.dir === 'in' ? 'Money in' : 'Money out'),
    note: note.slice(0, 80),
  };
}
