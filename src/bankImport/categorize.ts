/**
 * Step 6 of the BT reader: choose one category per transaction.
 * Remembered user choices win, then the holder/family checks, then the built-in
 * rule lists in order (first match wins). Anything else is "other".
 */
import type { Direction, Tx } from './parse';
import { btPlain } from './text';

export const SKIP = '__skip';

export interface BankCategory {
  id: string;
  dir: Direction;
  label: string;
  icon: string;
  /** The app category the imported record is saved under. */
  app: string;
}

/** The doc's categories, and the app category each one is saved as. */
export const BANK_CATEGORIES: readonly BankCategory[] = [
  { id: 'groceries', dir: 'out', label: 'Groceries', icon: '🛒', app: 'Food' },
  { id: 'eating', dir: 'out', label: 'Eating out', icon: '🍽️', app: 'Food' },
  { id: 'home', dir: 'out', label: 'Rent & home', icon: '🏠', app: 'Rent' },
  { id: 'bills', dir: 'out', label: 'Bills & utilities', icon: '💡', app: 'Utilities' },
  { id: 'transport', dir: 'out', label: 'Transport & car', icon: '🚗', app: 'Transport' },
  { id: 'health', dir: 'out', label: 'Health', icon: '💊', app: 'Health' },
  { id: 'shopping', dir: 'out', label: 'Shopping', icon: '🛍️', app: 'Other' },
  { id: 'subs', dir: 'out', label: 'Subscriptions', icon: '🔁', app: 'Other' },
  { id: 'fun', dir: 'out', label: 'Fun & going out', icon: '🎉', app: 'Other' },
  { id: 'education', dir: 'out', label: 'Education', icon: '📚', app: 'Other' },
  { id: 'gifts', dir: 'out', label: 'Gifts', icon: '🎁', app: 'Other' },
  { id: 'travel', dir: 'out', label: 'Travel', icon: '✈️', app: 'Transport' },
  { id: 'fuel', dir: 'out', label: 'Car fuel', icon: '⛽', app: 'Transport' },
  { id: 'cash', dir: 'out', label: 'Cash withdrawals', icon: '🏧', app: 'Other' },
  { id: 'fees', dir: 'out', label: 'Bank fees', icon: '🏦', app: 'Other' },
  { id: 'work', dir: 'out', label: 'Work expenses', icon: '🧾', app: 'Other' },
  { id: 'other', dir: 'out', label: 'Other', icon: '•', app: 'Other' },
  { id: 'salary', dir: 'in', label: 'Salary', icon: '💼', app: 'Salary' },
  { id: 'freelance', dir: 'in', label: 'Freelance', icon: '🧑‍💻', app: 'Freelance' },
  { id: 'lesson', dir: 'in', label: 'Side & family money', icon: '🤝', app: 'Other' },
  { id: 'gift', dir: 'in', label: 'Gifts received', icon: '🎁', app: 'Other' },
  { id: 'refund', dir: 'in', label: 'Refunds', icon: '↩️', app: 'Other' },
  { id: 'invest', dir: 'in', label: 'Investments', icon: '📈', app: 'Investments' },
  { id: 'other', dir: 'in', label: 'Other', icon: '•', app: 'Other' },
];

export function categoriesFor(dir: Direction): BankCategory[] {
  return BANK_CATEGORIES.filter((c) => c.dir === dir);
}

export function findCategory(dir: Direction, id: string): BankCategory | undefined {
  return BANK_CATEGORIES.find((c) => c.dir === dir && c.id === id);
}

type Rule = [string, RegExp];

/** Built-in rules for money out. Order matters: first match wins. */
export const BT_RULES_OUT: readonly Rule[] = [
  [SKIP, /TRANSFER (INTRE CONTURI|INTERN|CONT PROPRIU)|CONTURI PROPRII|SCHIMB VALUTAR|CONSTITUIRE DEPOZIT|ALIMENTARE (CONT )?(ECONOMII|DEPOZIT)|PUSCULITA|ECONOMII/],
  ['fees', /^PACHET|^COMISION|TAXA (SERVICIU )?(ADMINISTRARE|SMS|CARD)|TAXA SERVICIU|SERVICIU SMS|DOBANDA DEBITOARE|ABONAMENT BT|COST CARD/],
  ['cash', /RETRAGERE (DE )?NUMERAR|^ATM\b|\bATM\b/],
  ['fuel', /\bOMV\b|PETROM|\bMOL\b|ROMPETROL|LUKOIL|SOCAR|GAZPROM|\bPECO\b|BENZIN|CARBURANT|\bFUEL\b|TOTALENERGIES|\bSHELL\b|\bAVIA\b/],
  ['work', /SHOPIFY|HOSTINGER|GODADDY|NAMECHEAP|ROTLD|ROMARG|CLOUDFLARE|DIGITALOCEAN|HETZNER|VERCEL|NETLIFY|\bAWS\b|AMAZON WEB SERVICES|GOOGLE WORKSPACE|GSUITE|\bZOHO\b|\bOVH\b|WEBHOSTING|HOSTING|DOMAIN|SMARTBILL|FGO\.RO|OBLIO/],
  ['subs', /ELEVEN ?LABS|NETFLIX|SPOTIFY|APPLE\.COM|ITUNES|GOOGLE \*|GOOGLE PLAY|YOUTUBE|DISNEY|\bHBO|MAX\.COM|VOYO|PRIME VIDEO|AMAZON PRIME|OPENAI|CHATGPT|ANTHROPIC|CLAUDE\.AI|MICROSOFT|ADOBE|ICLOUD|DROPBOX|NOTION|GITHUB|CANVA|PATREON|DUOLINGO|AUDIBLE|SKYSHOWTIME/],
  ['fun', /HOLIDAY|MERON|CINEPLEXX|BETANO|\bLKD\b/],
  ['shopping', /GENCO|NEW ?YORKER|SINSAY|\bC ?& ?A\b/],
  ['eating', /CARTOFISSERIE|POPEYES|EL ?GRECO|SASE ?KAI|QUICK ?BITES|\bMCD\b|GLOVO|\bTAZZ|\bWOLT\b|BOLT ?FOOD|UBER ?EATS|FOODPANDA|MCDONALD|\bKFC\b|BURGER|STARBUCKS|5 TO GO|TUCANO|SALAD BOX|SUBWAY|PIZZ|RESTAURANT|BISTRO|\bCAFE|COFFEE|CAFENEA|PATISERIE|COFETARIE|SHAORMA|DONER|TRATTORIA|\bPUB\b|GRILL|SUSHI|BRASERIE|CANTINA|\bPAUL\b|LA PLACINTE|SPARTAN|PIZZA HUT|DODO|FOOD/],
  ['groceries', /\bTIM(?!IS|ISOARA)|\bPALAS\b|INMEDIO|KAUFLAND|\bLIDL|\bPROFI\b|MEGA ?IMAGE|CARREFOUR|AUCHAN|\bPENNY|SELGROS|\bMETRO\b|ANNABELLA|LA (2|DOI) PASI|FRESHFUL|BRINGO|\bCORA\b|\bSPAR\b|MINIMARKET|ALIMENTAR|\bMARKET\b(?! ?(STREET|STR\b|ST\b))|MACELARIE|BRUTARIE|PIATA/],
  ['transport', /\bUBER\b|\bBOLT\b|\bSTB\b|\bCTP\b|METROREX|PARKING|PARCARE|\bTAXI|\bCFR\b|ROVINIET|ROVIGNET|\bITP\b|SERVICE AUTO|VULCANIZ|SPALATORIE|\bRCA\b|AUTOSTRAD|PEAJ|TPARK|24PAY|AMPARK|TRANSPORT|ABONAMENT (TRANSPORT|CALATORIE)/],
  ['bills', /\bDIGI\b|RCS|\bRDS\b|\bORANGE\b|VODAFONE|TELEKOM|\bENEL\b|E\.ON|\bEON\b|ENGIE|ELECTRICA|HIDROELECTRICA|\bPPC\b|\bAPA\b|APAVITAL|COMPANIA DE APA|DISTRIGAZ|ASOCIATIA (DE )?PROPRIETARI|INTRETINERE|GHISEUL|IMPOZIT|\bANAF\b|SALUBR|POLARIS|NOVA POWER|CEZ\b|PREMIER ENERGY/],
  ['home', /CHIRIE|\bRENT\b|DEDEMAN|LEROY|HORNBACH|BRICO|\bJYSK|\bIKEA|MOBEXPERT|\bKIKA|ALTEX HOME|HOME/],
  ['health', /CATENA|DR\.? ?MAX|HELP ?NET|SENSIBLU|FARMACI|PHARMA|REGINA MARIA|MEDLIFE|SANADOR|MEDICOVER|CLINIC|STOMATOLOG|\bDENT|OPTIC|LABORATOR|SYNEVO|BIOCLINICA|WORLD CLASS|STAY FIT|18GYM|\bGYM\b|FITNESS|SPITAL|MEDICAL/],
  ['travel', /BOOKING|AIRBNB|\bWIZZ|RYANAIR|TAROM|LUFTHANSA|HOTEL|PENSIUNE|TRIVAGO|EXPEDIA|\bESKY|FLIXBUS|AEROPORT|AIRPORT|VACANTA|TRAVEL/],
  ['fun', /EVENTS?\b|CINEMA|IABILET|ENTERTIX|BILETE|EVENTIM|STEAM|PLAYSTATION|\bXBOX|NINTENDO|BOWLING|ESCAPE|\bCLUB\b|\bBAR\b|MUZEU|TEATRU|CONCERT|FESTIVAL|BILIARD|KARTING|PAINTBALL/],
  ['education', /UDEMY|COURSERA|\bEDX\b|SCOAL|UNIVERSIT|\bCURS|MANUAL|LIBRARI|CARTURESTI|ELEFANT\.RO|SKILLSHARE|MASTERCLASS/],
  ['gifts', /FLORARI|\bFLORI\b|CADOU|\bGIFT/],
  ['shopping', /RELAY|\bIULIUS\b|PROMENADA|\bEMAG|ALTEX|FLANCO|MEDIA ?GALAXY|\bH&M|\bH ?M\b|\bZARA\b|PULL ?& ?BEAR|BERSHKA|RESERVED|DECATHLON|SPORTISIMO|\bNIKE|ADIDAS|PEPCO|\bKIK\b|\bDM\b|DROGERIE|NOTINO|DOUGLAS|SEPHORA|AMAZON|\bTEMU|SHEIN|ALIEXPRESS|ANSWEAR|FASHION ?DAYS|\bOLX\b|DIVERTA|NORIEL|SMYK|\bACTION\b|\bTEDI\b|\bMALL\b|SHOP|STORE|MAGAZIN|PAYPAL/],
];

/** Built-in rules for money in. Order matters: first match wins. */
export const BT_RULES_IN: readonly Rule[] = [
  [SKIP, /TRANSFER (INTRE CONTURI|INTERN|CONT PROPRIU)|CONTURI PROPRII|SCHIMB VALUTAR|PUSCULITA|ECONOMII/],
  ['lesson', /\bATM\b|DEPUNERE|NUMERAR|MEDITAT|LECTI[EI]|ORA (DE |PARTICULAR)|CURS PARTICULAR|TUTOR|PREGATIRE/],
  ['salary', /BORDEROU|SALARI|\bSALAR\b|WAGES|PAYROLL|INDEMNIZATIE|DREPTURI SALARIALE|AVANS CHENZINA|LICHIDARE (LUNA|SALAR)/],
  ['refund', /RETUR|REFUND|RAMBURS|ANULARE|RESTITUIRE|STORNO|REVERSARE|CASHBACK/],
  ['invest', /DOBANDA|DIVIDEND|\bXTB\b|TRADING|FOND(URI)? DE INVESTITII|BVB|TEZAUR|FIDELIS/],
  ['freelance', /FACTURA|INVOICE|STRIPE|UPWORK|FIVERR|PAYPAL|HONORAR|PFA|CONTRACT/],
  ['gift', /CADOU|LA MULTI ANI|ZI(UA)? DE NASTERE|CRACIUN/],
];

/** Exact remembered-choice key: direction + "=" + plain-text name. */
export function exKey(dir: Direction, who: string): string {
  return dir + '=' + btPlain(who).replace(/\s+/g, ' ').trim();
}

const STOP_WORDS = /^(SRL|SA|SC|RO|THE|AND|DE|SI|LA|CU|INC|LTD|COM|WWW)$/;

/** Older, looser key: direction + ":" + the first two meaningful words. */
export function btKey(t: Pick<Tx, 'dir' | 'type'>, who: string): string {
  const w = btPlain(who)
    .replace(/[^A-Z ]/g, ' ')
    .split(/\s+/)
    .filter((x) => x.length > 1 && !STOP_WORDS.test(x));
  return (t.dir + ':' + (w.slice(0, 2).join(' ') || btPlain(t.type).slice(0, 30))).trim();
}

export type GuessHow = 'learned' | 'own' | 'family' | 'rule' | 'none';

export interface Guess {
  cat: string;
  how: GuessHow;
}

/**
 * holder: account holder read from the statement header.
 * learned: the user's saved choices { key: category id }.
 */
export function btGuess(
  t: Pick<Tx, 'dir' | 'type'>,
  who: string,
  note: string,
  key: string,
  holder: string | null,
  learned: Record<string, string> = {},
): Guess {
  const hit = learned[exKey(t.dir, who)] || learned[key];
  if (hit) return { cat: hit, how: 'learned' };
  // Fees, cash and own transfers are decided by the operation name and the name
  // only: every card line mentions "comision tranzactie 0.00".
  const op = btPlain(t.type);
  const hay = btPlain([t.type, who, note].join(' '));
  const H = btPlain(holder || '').replace(/[^A-Z ]/g, ' ').trim();
  const W = btPlain(who).replace(/[^A-Z ]/g, ' ').trim();
  if (t.dir === 'in' && H && W && !BT_RULES_IN[0][1].test(op)) {
    const hs = H.split(/\s+/);
    const ws = W.split(/\s+/);
    if (hs.length > 1 && hs.every((x) => ws.includes(x)) && ws.length === hs.length) return { cat: SKIP, how: 'own' };
    if (hs[0].length > 2 && ws.includes(hs[0])) return { cat: 'lesson', how: 'family' };
  }
  for (const [cat, re] of t.dir === 'in' ? BT_RULES_IN : BT_RULES_OUT) {
    const hitRule = [SKIP, 'fees', 'cash'].includes(cat) ? re.test(op) || re.test(btPlain(who)) : re.test(hay);
    if (hitRule) return { cat, how: 'rule' };
  }
  return { cat: 'other', how: 'none' };
}
