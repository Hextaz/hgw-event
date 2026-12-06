import crypto from 'node:crypto';

export interface ParsedGbxReplay {
  valid: boolean;
  error?: string;
  sha256: string;
  gbxVersion?: number;
  headerType?: string;
  mapUid?: string;
  environment?: string;
  bestTimeMs?: number;
  formattedTime?: string;
  respawns?: number;
  stuntScore?: number;
  playerLogin?: string;
  playerNickname?: string;
  xmlRaw?: string;
}

/**
 * Identifiants de classe GBX. TMNF écrit encore les anciens identifiants « legacy »
 * (`0x2407E000` pour un replay, `0x24003000` pour une map), remappés vers les IDs modernes.
 */
const REPLAY_CLASS_IDS = new Set([0x03093000, 0x2407e000]);
const CHALLENGE_CLASS_IDS = new Set([0x03043000, 0x24003000]);
/** Chunk d'en-tête du replay : UID map, chrono, pseudo et login du pilote (binaire). */
const CHUNK_REPLAY_INFO = 0x03093000;
/** Chunk d'en-tête du replay : description XML `<header type="replay">`. */
const CHUNK_REPLAY_XML = 0x03093001;
const MAX_HEADER_CHUNKS = 64;
const MAX_STRING_BYTES = 0x10000;
const MIN_BODY_BYTES = 16;
/** Chrono maximal accepté : 3 h (E05-Endurance, la plus longue piste officielle, dépasse 1 h). */
const MAX_REPLAY_TIME_MS = 3 * 3600_000;

/** Erreur de format attendue (fichier invalide) : son message est destiné au joueur. */
class GbxFormatError extends Error {}

const TRUNCATED_MSG = 'Fichier .gbx tronqué ou corrompu (en-tête binaire incomplet).';

/**
 * Lecteur binaire little-endian borné : toute lecture hors limites lève une `GbxFormatError`
 * (jamais de `RangeError` brute exposée au joueur).
 */
class GbxReader {
  private pos: number;
  private lookbackSeen = false;
  private readonly lookbackStrings: string[] = [];

  constructor(
    private readonly buf: Buffer,
    start = 0,
    private readonly end = buf.length
  ) {
    this.pos = start;
  }

  get offset(): number {
    return this.pos;
  }

  get remaining(): number {
    return this.end - this.pos;
  }

  private take(n: number): number {
    if (!Number.isInteger(n) || n < 0 || this.pos + n > this.end) throw new GbxFormatError(TRUNCATED_MSG);
    const at = this.pos;
    this.pos += n;
    return at;
  }

  u16(): number {
    return this.buf.readUInt16LE(this.take(2));
  }

  u32(): number {
    return this.buf.readUInt32LE(this.take(4));
  }

  bytes(n: number): Buffer {
    const at = this.take(n);
    return this.buf.subarray(at, at + n);
  }

  /** Chaîne GBX : longueur `u32` suivie d'octets UTF-8. */
  string(): string {
    const len = this.u32();
    if (len > MAX_STRING_BYTES) throw new GbxFormatError(TRUNCATED_MSG);
    return this.bytes(len).toString('utf8');
  }

  /**
   * Chaîne « lookback » GBX : à la première lecture, un `u32` de version précède la valeur.
   * Bits 30-31 à 0 → identifiant numérique de collection ; index 0 → nouvelle chaîne ;
   * index > 0 → chaîne déjà lue ; `0xFFFFFFFF` → chaîne vide.
   */
  lookbackString(): string {
    if (!this.lookbackSeen) {
      this.u32();
      this.lookbackSeen = true;
    }
    const value = this.u32();
    if (value === 0xffffffff) return '';
    if ((value & 0xc0000000) === 0) return String(value);
    const index = value & 0x3fffffff;
    if (index === 0) {
      const s = this.string();
      this.lookbackStrings.push(s);
      return s;
    }
    const known = this.lookbackStrings[index - 1];
    if (known === undefined) throw new GbxFormatError(TRUNCATED_MSG);
    return known;
  }
}

interface GbxPrefix {
  version: number;
  classId: number;
  userDataStart: number;
  userDataEnd: number;
}

/** Lit le préfixe fixe d'un GBX v6 binaire : magic, version, format, classe et taille des user data. */
function readGbxPrefix(buffer: Buffer): GbxPrefix {
  const r = new GbxReader(buffer);
  if (r.bytes(3).toString('latin1') !== 'GBX') {
    throw new GbxFormatError('Entête binaire GBX manquant : ce fichier n’est pas un binaire Trackmania (.gbx) authentique.');
  }
  const version = r.u16();
  if (version !== 6) {
    throw new GbxFormatError(`Version binaire GBX non supportée (v${version}). Utilisez un replay Trackmania Nations Forever.`);
  }
  const format = r.bytes(4).toString('latin1');
  if (format[0] !== 'B') {
    throw new GbxFormatError('Format GBX texte non supporté : déposez le fichier binaire enregistré par le jeu.');
  }
  const classId = r.u32();
  const userDataSize = r.u32();
  const userDataStart = r.offset;
  const userDataEnd = userDataStart + userDataSize;
  if (userDataEnd > buffer.length) throw new GbxFormatError(TRUNCATED_MSG);
  return { version, classId, userDataStart, userDataEnd };
}

/** Découpe les user data de l'en-tête en chunks indexés par identifiant (bit 31 = flag « heavy »). */
function readHeaderChunks(buffer: Buffer, prefix: GbxPrefix): Map<number, Buffer> {
  const chunks = new Map<number, Buffer>();
  if (prefix.userDataEnd === prefix.userDataStart) return chunks;
  const r = new GbxReader(buffer, prefix.userDataStart, prefix.userDataEnd);
  const count = r.u32();
  if (count > MAX_HEADER_CHUNKS) throw new GbxFormatError(TRUNCATED_MSG);
  const entries: { id: number; size: number }[] = [];
  for (let i = 0; i < count; i++) {
    const id = r.u32();
    const size = r.u32() & 0x7fffffff;
    entries.push({ id, size });
  }
  for (const { id, size } of entries) chunks.set(id, r.bytes(size));
  if (r.remaining !== 0) throw new GbxFormatError('Table des chunks d’en-tête GBX incohérente (fichier corrompu ou falsifié).');
  return chunks;
}

/**
 * Formate un temps en millisecondes au format Trackmania `M:SS.mmm` (ex: `0:23.780`).
 */
export function formatTmTime(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '—';
  const totalMs = Math.round(ms);
  const minutes = Math.floor(totalMs / 60000);
  const seconds = Math.floor((totalMs % 60000) / 1000);
  const millis = totalMs % 1000;
  return `${minutes}:${String(seconds).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}

/**
 * Parse et vérifie l'intégrité d'un fichier `.Replay.gbx` Trackmania Nations Forever :
 * 1. Lit l'en-tête binaire GBX v6 (magic `GBX`, classe replay, table des chunks d'en-tête).
 * 2. Calcule l'empreinte SHA-256 du binaire complet (anti-partage de replay entre joueurs).
 * 3. Lit le chunk binaire `0x03093000` : UID de la map, chrono, pseudo et login TMNF du pilote.
 * 4. Recoupe avec le chunk XML `0x03093001` (UID, chrono : toute incohérence = falsification),
 *    et en extrait respawns / stunt score.
 * 5. Exige un payload binaire de course après l'en-tête (anti-fichier vide renommé en .gbx).
 */
export function parseReplayGbx(buffer: Buffer): ParsedGbxReplay {
  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');

  if (!buffer || buffer.length < 64) {
    return { valid: false, error: 'Fichier .Replay.gbx invalide ou tronqué (taille < 64 octets).', sha256 };
  }

  try {
    return { ...readReplay(buffer), valid: true, sha256 };
  } catch (err: unknown) {
    if (err instanceof GbxFormatError) return { valid: false, error: err.message, sha256 };
    throw err;
  }
}

function readReplay(buffer: Buffer): Omit<ParsedGbxReplay, 'valid' | 'sha256'> {
  const prefix = readGbxPrefix(buffer);
  if (CHALLENGE_CLASS_IDS.has(prefix.classId)) {
    throw new GbxFormatError('Ce fichier est une map (.Challenge.gbx), pas un replay : déposez un fichier .Replay.gbx.');
  }
  if (!REPLAY_CLASS_IDS.has(prefix.classId)) {
    throw new GbxFormatError('Ce fichier .gbx n’est pas un replay Trackmania : déposez un fichier .Replay.gbx.');
  }

  const chunks = readHeaderChunks(buffer, prefix);
  const info = chunks.get(CHUNK_REPLAY_INFO);
  if (!info) throw new GbxFormatError('Informations du replay (chunk 0x03093000) introuvables dans l’en-tête .gbx.');

  const ir = new GbxReader(info);
  const chunkVersion = ir.u32();
  if (chunkVersion < 2) throw new GbxFormatError('Replay trop ancien : UID de la map absent de l’en-tête.');
  const mapUid = ir.lookbackString().trim();
  const collection = ir.lookbackString().trim();
  ir.lookbackString(); // auteur de la map
  const bestTimeMs = ir.u32();
  const rawNickname = ir.string();
  if (chunkVersion < 6) {
    throw new GbxFormatError('Login joueur introuvable dans l’en-tête du replay (format trop ancien) : réenregistrez-le avec TMNF.');
  }
  const playerLogin = ir.string().trim();

  const xmlChunk = chunks.get(CHUNK_REPLAY_XML);
  const xmlRaw = xmlChunk ? new GbxReader(xmlChunk).string() : '';

  // Payload de course : nombre de nœuds + références externes, puis corps (compressé ou non)
  const body = new GbxReader(buffer, prefix.userDataEnd);
  body.u32();
  body.u32();
  if (body.remaining < MIN_BODY_BYTES) {
    throw new GbxFormatError('Payload binaire de course manquant après l’en-tête (fichier .gbx corrompu ou falsifié).');
  }

  if (!mapUid) throw new GbxFormatError('UID de la map introuvable dans le replay.');
  if (!playerLogin) throw new GbxFormatError('Login joueur introuvable dans l’en-tête du replay .Replay.gbx.');
  if (bestTimeMs <= 1000 || bestTimeMs > MAX_REPLAY_TIME_MS) {
    throw new GbxFormatError(`Chrono invalide ou hors limites (${bestTimeMs} ms).`);
  }

  const headerType = xmlRaw.match(/<header[^>]*\btype="([^"]+)"/i)?.[1]?.toLowerCase() ?? 'replay';
  if (headerType !== 'replay') {
    throw new GbxFormatError(`Type de fichier GBX invalide ("${headerType}") : déposez un fichier .Replay.gbx.`);
  }
  const xmlUid = xmlRaw.match(/<(?:challenge|map)[^>]*\buid="([^"]+)"/i)?.[1]?.trim();
  const xmlBest = xmlRaw.match(/<times[^>]*\bbest="(\d+)"/i)?.[1];
  if ((xmlUid !== undefined && xmlUid !== mapUid) || (xmlBest !== undefined && Number(xmlBest) !== bestTimeMs)) {
    throw new GbxFormatError('En-tête du replay incohérent (UID ou chrono modifié) : fichier .gbx falsifié.');
  }
  const xmlInt = (attr: string): number => {
    const m = xmlRaw.match(new RegExp(`<times[^>]*\\b${attr}="(-?\\d+)"`, 'i'));
    return m ? Math.max(0, Number.parseInt(m[1], 10)) : 0;
  };
  const xmlEnvir = xmlRaw.match(/<desc[^>]*\benvir="([^"]+)"/i)?.[1]?.trim();
  const environment = xmlEnvir || (collection && !/^\d+$/.test(collection) ? collection : 'Stadium');

  return {
    gbxVersion: prefix.version,
    headerType,
    mapUid,
    environment,
    bestTimeMs,
    formattedTime: formatTmTime(bestTimeMs),
    respawns: xmlInt('respawns'),
    stuntScore: xmlInt('stuntscore'),
    playerLogin,
    playerNickname: stripTmFormatting(rawNickname) || playerLogin,
    xmlRaw,
  };
}

function gbxU32(n: number): Buffer {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(n >>> 0, 0);
  return b;
}

function gbxString(s: string): Buffer {
  const data = Buffer.from(s, 'utf8');
  return Buffer.concat([gbxU32(data.length), data]);
}

/**
 * Génère un buffer binaire `.Replay.gbx` à la structure réelle TMNF (tests automatisés et démo) :
 * en-tête GBX v6, chunk binaire `0x03093000` (UID, chrono, pseudo, login), chunk XML `0x03093001`
 * puis un corps pseudo-aléatoire. `chunkVersion` < 6 simule un ancien format sans login.
 */
export function buildSampleReplayGbx(opts: {
  mapUid: string;
  bestTimeMs: number;
  playerLogin: string;
  playerNickname?: string;
  respawns?: number;
  nonce?: string;
  chunkVersion?: number;
}): Buffer {
  const chunkVersion = opts.chunkVersion ?? 7;
  const info = Buffer.concat([
    gbxU32(chunkVersion),
    gbxU32(3), // version lookback
    gbxU32(0x40000000),
    gbxString(opts.mapUid),
    gbxU32(0x40000000),
    gbxString('Stadium'),
    gbxU32(0x40000000),
    gbxString('Nadeo'),
    gbxU32(opts.bestTimeMs),
    gbxString(opts.playerNickname ?? opts.playerLogin),
    ...(chunkVersion >= 6 ? [gbxString(opts.playerLogin)] : []),
  ]);
  const xml = `<header type="replay" version="TMr.7" exever="2.11.26"><challenge uid="${opts.mapUid}"/><times best="${opts.bestTimeMs}" respawns="${opts.respawns ?? 0}" stuntscore="0" validable="1"/></header>`;
  const xmlChunk = gbxString(xml);

  const userData = Buffer.concat([
    gbxU32(2),
    gbxU32(CHUNK_REPLAY_INFO),
    gbxU32(info.length),
    gbxU32(CHUNK_REPLAY_XML),
    gbxU32((xmlChunk.length | 0x80000000) >>> 0),
    info,
    xmlChunk,
  ]);

  const bodySeed = `${opts.mapUid}:${opts.bestTimeMs}:${opts.playerLogin}:${opts.nonce ?? 'hgw'}`;
  const ghostPayload = crypto.createHash('sha512').update(bodySeed).digest();

  return Buffer.concat([
    Buffer.from('GBX', 'latin1'),
    Buffer.from([6, 0]),
    Buffer.from('BUCR', 'latin1'),
    gbxU32(0x03093000), // CGameCtnReplayRecord
    gbxU32(userData.length),
    userData,
    gbxU32(2), // nombre de nœuds
    gbxU32(0), // références externes
    ghostPayload,
  ]);
}

export interface ParsedGbxChallenge {
  valid: boolean;
  error?: string;
  headerType?: string;
  mapUid?: string;
  name?: string;
  author?: string;
  environment?: string;
  authorMs?: number;
  goldMs?: number;
  silverMs?: number;
  bronzeMs?: number;
}

/**
 * Nettoie les codes couleur Trackmania ($fff, $o, $s, $w, $i, $t, $n, $g, $z, $l[...], $$).
 */
export function stripTmFormatting(raw: string): string {
  return String(raw || '')
    .replace(/\$\$/g, '\u0000')
    .replace(/\$[lh]\[[^\]]*\]/gi, '')
    .replace(/\$[0-9a-f]{3}/gi, '')
    .replace(/\$[a-z]/gi, '')
    .replace(/\u0000/g, '$')
    .trim();
}

/**
 * Parse un fichier `.Challenge.gbx` / `.Map.gbx` (ou un `.Replay.gbx`) pour pré-remplir
 * automatiquement une piste dans le dashboard admin (UID, nom, environnement, temps médailles).
 */
export function parseChallengeGbx(buffer: Buffer): ParsedGbxChallenge {
  if (!buffer || buffer.length < 64) {
    return { valid: false, error: 'Fichier GBX invalide ou tronqué.' };
  }
  if (buffer.subarray(0, 3).toString('ascii') !== 'GBX') {
    return { valid: false, error: 'Entête binaire GBX manquant : ce fichier n’est pas un fichier Trackmania (.gbx).' };
  }

  const contentLatin1 = buffer.toString('latin1');
  const startIdx = contentLatin1.indexOf('<header');
  const endTag = '</header>';
  const endIdx = contentLatin1.indexOf(endTag);
  if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) {
    return { valid: false, error: 'Bloc XML <header> introuvable dans ce fichier .gbx.' };
  }

  const xmlRaw = buffer.subarray(startIdx, endIdx + endTag.length).toString('utf8');
  const headerTypeMatch = xmlRaw.match(/<header[^>]*\btype="([^"]+)"/i);
  const headerType = (headerTypeMatch?.[1] || '').toLowerCase();

  const identUid = xmlRaw.match(/<ident[^>]*\buid="([^"]+)"/i)?.[1]?.trim();
  const identName = xmlRaw.match(/<ident[^>]*\bname="([^"]*)"/i)?.[1] || '';
  const identAuthor = xmlRaw.match(/<ident[^>]*\bauthor="([^"]*)"/i)?.[1] || '';
  const challengeUid = xmlRaw.match(/<challenge[^>]*\buid="([^"]+)"/i)?.[1]?.trim();
  const envir = xmlRaw.match(/<desc[^>]*\benvir="([^"]+)"/i)?.[1]?.trim() || 'Stadium';

  const mapUid = headerType === 'replay' ? challengeUid || identUid : identUid || challengeUid;
  if (!mapUid) {
    return { valid: false, error: 'UID de la piste introuvable dans le header XML.' };
  }

  const numAttr = (attr: string): number | undefined => {
    const m = xmlRaw.match(new RegExp(`<times[^>]*\\b${attr}="(\\d+)"`, 'i'));
    if (!m) return undefined;
    const n = Number.parseInt(m[1], 10);
    return Number.isFinite(n) && n > 0 ? n : undefined;
  };

  const authorMs = numAttr('authortime') ?? numAttr('best');
  const goldMs = numAttr('gold');
  const silverMs = numAttr('silver');
  const bronzeMs = numAttr('bronze');

  return {
    valid: true,
    headerType: headerType || 'challenge',
    mapUid,
    name: stripTmFormatting(identName) || mapUid,
    author: stripTmFormatting(identAuthor) || undefined,
    environment: envir,
    authorMs,
    goldMs,
    silverMs,
    bronzeMs,
  };
}

/**
 * Génère un buffer binaire `.Challenge.gbx` valide (pour les tests automatisés).
 */
export function buildSampleChallengeGbx(opts: {
  mapUid: string;
  name: string;
  author?: string;
  environment?: string;
  authorMs: number;
  goldMs: number;
  silverMs: number;
  bronzeMs: number;
}): Buffer {
  const xml = `<header type="challenge" version="2" exever="2.11.26"><ident uid="${opts.mapUid}" name="${opts.name}" author="${opts.author || 'Nadeo'}"/><desc envir="${opts.environment || 'Stadium'}" mood="Day" type="Race"/><times bronze="${opts.bronzeMs}" silver="${opts.silverMs}" gold="${opts.goldMs}" authortime="${opts.authorMs}"/></header>`;
  const prefix = Buffer.alloc(17);
  prefix.write('GBX', 0, 'ascii');
  prefix.writeUInt16LE(6, 3);
  prefix.write('BUCR', 5, 'ascii');
  prefix.writeUInt32LE(0x03043000, 9);
  prefix.writeUInt32LE(Buffer.byteLength(xml, 'utf8'), 13);
  const xmlBuf = Buffer.from(xml, 'utf8');
  const body = crypto.createHash('sha256').update(opts.mapUid).digest();
  return Buffer.concat([prefix, xmlBuf, body]);
}

