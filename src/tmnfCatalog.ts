/**
 * Catalogue officiel des 65 pistes Stadium de Trackmania Nations Forever (campagne Nadeo A01 → E05).
 *
 * Source : fichiers `.Challenge.gbx` officiels publiés par « Nadeo » sur TMNF Exchange
 * (https://tmnf.exchange/trackshow/<tmx_id>), lus avec `parseChallengeGbx` ; UID et temps auteur
 * recoupés avec l'API TMX. Les seuils sont les médailles officielles du jeu, en millisecondes.
 */

export type TmnfSeries = 'A' | 'B' | 'C' | 'D' | 'E';
export type TmnfTrackType = 'Acrobatic' | 'Endurance' | 'Obstacle' | 'Race' | 'Speed';

export interface TmnfOfficialTrack {
  code: string;
  series: TmnfSeries;
  type: TmnfTrackType;
  uid: string;
  author_ms: number;
  gold_ms: number;
  silver_ms: number;
  bronze_ms: number;
  tmx_id: number;
}

export const TMNF_SERIES_LABELS: Record<TmnfSeries, string> = {
  A: 'Série A (Blanche)',
  B: 'Série B (Verte)',
  C: 'Série C (Bleue)',
  D: 'Série D (Rouge)',
  E: 'Série E (Noire)',
};

export const TMNF_OFFICIAL_TRACKS: readonly TmnfOfficialTrack[] = [
  { code: 'A01-Race', series: 'A', type: 'Race', uid: 'BeySZdnfuSh4nHY5xztiXLmlrXe', author_ms: 24540, gold_ms: 25870, silver_ms: 29190, bronze_ms: 38030, tmx_id: 2233 },
  { code: 'A02-Race', series: 'A', type: 'Race', uid: 'JwKdDsOUh4L9_eYyRsdiA2o1fW1', author_ms: 16250, gold_ms: 17270, silver_ms: 19470, bronze_ms: 24280, tmx_id: 2236 },
  { code: 'A03-Race', series: 'A', type: 'Race', uid: 'mWxQhvvPOoNfPaq18j3dokLqyO7', author_ms: 18750, gold_ms: 19840, silver_ms: 22290, bronze_ms: 28610, tmx_id: 2239 },
  { code: 'A04-Acrobatic', series: 'A', type: 'Acrobatic', uid: 'SEHmwPJVBl3NpHS56w6Sirac2Ic', author_ms: 5950, gold_ms: 6360, silver_ms: 7150, bronze_ms: 9620, tmx_id: 2242 },
  { code: 'A05-Race', series: 'A', type: 'Race', uid: 'I7rI7jAga6C4tGAe5OTDoyLF2fh', author_ms: 16910, gold_ms: 18050, silver_ms: 20260, bronze_ms: 25430, tmx_id: 2245 },
  { code: 'A06-Obstacle', series: 'A', type: 'Obstacle', uid: 'syko1DvAxleoVlqMsc1sJzqbt66', author_ms: 28580, gold_ms: 30260, silver_ms: 33770, bronze_ms: 41940, tmx_id: 2248 },
  { code: 'A07-Race', series: 'A', type: 'Race', uid: 'KzeBzLOI62lxu3haZCPFn_4BfD6', author_ms: 29140, gold_ms: 30970, silver_ms: 35150, bronze_ms: 43240, tmx_id: 2251 },
  { code: 'A08-Endurance', series: 'A', type: 'Endurance', uid: 'KDBPTuNkrZG6jMxuRqmDBbLjfp6', author_ms: 64480, gold_ms: 68380, silver_ms: 77130, bronze_ms: 95920, tmx_id: 2254 },
  { code: 'A09-Race', series: 'A', type: 'Race', uid: 'TteOqSjrhVsdjZYAaLuGBWX2a4c', author_ms: 25980, gold_ms: 27760, silver_ms: 31160, bronze_ms: 39230, tmx_id: 2257 },
  { code: 'A10-Acrobatic', series: 'A', type: 'Acrobatic', uid: 'jH8X3qPtpn6pj3dLAaq08pyDdp1', author_ms: 9640, gold_ms: 10140, silver_ms: 11420, bronze_ms: 14490, tmx_id: 2260 },
  { code: 'A11-Race', series: 'A', type: 'Race', uid: 'N0CpLabOm8Kk6Lsf0kwelgHiMQm', author_ms: 19320, gold_ms: 20450, silver_ms: 23110, bronze_ms: 28430, tmx_id: 2263 },
  { code: 'A12-Speed', series: 'A', type: 'Speed', uid: 'zwAbNlFSDcXjRBk0YSMyxc5kJJ8', author_ms: 19090, gold_ms: 20070, silver_ms: 22930, bronze_ms: 27890, tmx_id: 2266 },
  { code: 'A13-Race', series: 'A', type: 'Race', uid: 'K27AW3HYV47qqqXentunIoUERu8', author_ms: 31700, gold_ms: 33790, silver_ms: 38210, bronze_ms: 47400, tmx_id: 2269 },
  { code: 'A14-Race', series: 'A', type: 'Race', uid: '6ktPCqLADXXuy5LaOLTzktaGlKf', author_ms: 22170, gold_ms: 23520, silver_ms: 26520, bronze_ms: 33270, tmx_id: 2272 },
  { code: 'A15-Speed', series: 'A', type: 'Speed', uid: 'dJQvN8hB18o3SXNl897MOShzZQ5', author_ms: 25330, gold_ms: 26960, silver_ms: 30490, bronze_ms: 37490, tmx_id: 2275 },
  { code: 'B01-Race', series: 'B', type: 'Race', uid: '8oDWqaNMXpyFg6e_QUb07Wzpkk3', author_ms: 26200, gold_ms: 27800, silver_ms: 31620, bronze_ms: 39680, tmx_id: 2282 },
  { code: 'B02-Race', series: 'B', type: 'Race', uid: 'b4ubJL0Aayrg7aqhe0RwI4jBQR1', author_ms: 27410, gold_ms: 29050, silver_ms: 32980, bronze_ms: 40280, tmx_id: 2285 },
  { code: 'B03-Race', series: 'B', type: 'Race', uid: 'HIH70OwdsvC7ZX_oKOWhwqDITx2', author_ms: 27110, gold_ms: 28790, silver_ms: 32470, bronze_ms: 40170, tmx_id: 2288 },
  { code: 'B04-Acrobatic', series: 'B', type: 'Acrobatic', uid: 'OfPhGxBSu5zHgl3GsndJGGens8k', author_ms: 13020, gold_ms: 13790, silver_ms: 15880, bronze_ms: 19820, tmx_id: 2291 },
  { code: 'B05-Race', series: 'B', type: 'Race', uid: 'R2W9o_MsXRP2PNp46stzmMWkgHb', author_ms: 26280, gold_ms: 27570, silver_ms: 31410, bronze_ms: 38690, tmx_id: 2294 },
  { code: 'B06-Obstacle', series: 'B', type: 'Obstacle', uid: 'SZHG1tFsmJLJInUsruGgREWsFq1', author_ms: 27460, gold_ms: 29430, silver_ms: 33520, bronze_ms: 41160, tmx_id: 2297 },
  { code: 'B07-Race', series: 'B', type: 'Race', uid: 'NdajMtuuXvuxhfGkye4Om8wUXYi', author_ms: 30360, gold_ms: 32190, silver_ms: 36460, bronze_ms: 45690, tmx_id: 2300 },
  { code: 'B08-Endurance', series: 'B', type: 'Endurance', uid: 'u8RcNHvafbeKfHcNvgye0uq_jpb', author_ms: 102500, gold_ms: 107960, silver_ms: 122440, bronze_ms: 153670, tmx_id: 2303 },
  { code: 'B09-Acrobatic', series: 'B', type: 'Acrobatic', uid: 't6kPFNQiJTm3rFqjGRGHBxwZOkd', author_ms: 13990, gold_ms: 14870, silver_ms: 17150, bronze_ms: 19690, tmx_id: 2306 },
  { code: 'B10-Speed', series: 'B', type: 'Speed', uid: 'o7StLUfi3bsutUxdOjQgsOO6p_m', author_ms: 37820, gold_ms: 40260, silver_ms: 46090, bronze_ms: 57260, tmx_id: 2309 },
  { code: 'B11-Race', series: 'B', type: 'Race', uid: 'RVEoquUninLI8FqVo_ZCo4lr5X9', author_ms: 31440, gold_ms: 33700, silver_ms: 38390, bronze_ms: 47480, tmx_id: 2312 },
  { code: 'B12-Race', series: 'B', type: 'Race', uid: 'p4PhXsVTp7NhVmhSLZXeJjrFahe', author_ms: 45500, gold_ms: 47500, silver_ms: 55170, bronze_ms: 67230, tmx_id: 2315 },
  { code: 'B13-Obstacle', series: 'B', type: 'Obstacle', uid: 'NxUOXF2VDOHaOyrYlD9p81Gnfp3', author_ms: 25650, gold_ms: 27170, silver_ms: 31150, bronze_ms: 38550, tmx_id: 2318 },
  { code: 'B14-Speed', series: 'B', type: 'Speed', uid: 'bx9QX_lcEZ0IIGKXeYOw3lWqBXh', author_ms: 32980, gold_ms: 35190, silver_ms: 40290, bronze_ms: 49930, tmx_id: 2321 },
  { code: 'B15-Race', series: 'B', type: 'Race', uid: 'X_uZrnyHg_3HuqP9oWEkg2pNh5c', author_ms: 41190, gold_ms: 43840, silver_ms: 49420, bronze_ms: 62010, tmx_id: 2324 },
  { code: 'C01-Race', series: 'C', type: 'Race', uid: 'eDgWjoKe2dT3GfoTCGCmI_qMvfk', author_ms: 29580, gold_ms: 31200, silver_ms: 35650, bronze_ms: 44410, tmx_id: 2328 },
  { code: 'C02-Race', series: 'C', type: 'Race', uid: 'hlRjJEZGm0yr1sT91CtdIwmqsti', author_ms: 42470, gold_ms: 44880, silver_ms: 51450, bronze_ms: 63690, tmx_id: 2331 },
  { code: 'C03-Acrobatic', series: 'C', type: 'Acrobatic', uid: 'c4oQLgleEPkNtehypwdYXTkmVvi', author_ms: 13900, gold_ms: 14590, silver_ms: 16820, bronze_ms: 20200, tmx_id: 2334 },
  { code: 'C04-Race', series: 'C', type: 'Race', uid: 'yWy7ROt2lgk2zL44HKdBgUjuthi', author_ms: 39800, gold_ms: 41320, silver_ms: 46480, bronze_ms: 58460, tmx_id: 2337 },
  { code: 'C05-Endurance', series: 'C', type: 'Endurance', uid: 'UR7xWwTkMeFB2kqVLVVOGDBCKFb', author_ms: 116390, gold_ms: 124300, silver_ms: 139770, bronze_ms: 175450, tmx_id: 2340 },
  { code: 'C06-Speed', series: 'C', type: 'Speed', uid: 'fwj7Gn1nSQ_8qx6MPUtzAfHngTj', author_ms: 55590, gold_ms: 59030, silver_ms: 66100, bronze_ms: 78440, tmx_id: 2343 },
  { code: 'C07-Race', series: 'C', type: 'Race', uid: 'PLVn84D8NoVGjidP1pLafZP8qA8', author_ms: 40340, gold_ms: 41980, silver_ms: 48720, bronze_ms: 60530, tmx_id: 2346 },
  { code: 'C08-Obstacle', series: 'C', type: 'Obstacle', uid: 'Hb_oIOr6Y4_I3aoMogsTPufz8hl', author_ms: 27720, gold_ms: 29730, silver_ms: 33330, bronze_ms: 41770, tmx_id: 2349 },
  { code: 'C09-Race', series: 'C', type: 'Race', uid: '9MOwoNkpYZhw8e99cxFI3hVZrvi', author_ms: 50120, gold_ms: 53350, silver_ms: 60170, bronze_ms: 75410, tmx_id: 2352 },
  { code: 'C10-Acrobatic', series: 'C', type: 'Acrobatic', uid: 'XYiTfAdultrTWVJpjl_Bdnf7x4l', author_ms: 15030, gold_ms: 15820, silver_ms: 18510, bronze_ms: 22920, tmx_id: 2355 },
  { code: 'C11-Race', series: 'C', type: 'Race', uid: 'npRjhClGPZMs_YK_T5yUrnWY0q9', author_ms: 50040, gold_ms: 52890, silver_ms: 60240, bronze_ms: 74190, tmx_id: 2358 },
  { code: 'C12-Obstacle', series: 'C', type: 'Obstacle', uid: 'znbgMZayw8uBByLWqc6kYsEfG6l', author_ms: 34680, gold_ms: 36530, silver_ms: 41550, bronze_ms: 52520, tmx_id: 2361 },
  { code: 'C13-Race', series: 'C', type: 'Race', uid: 'qxHe8iBNC2soNhkOoOvEKDkxZ58', author_ms: 44870, gold_ms: 47550, silver_ms: 53640, bronze_ms: 64820, tmx_id: 2364 },
  { code: 'C14-Endurance', series: 'C', type: 'Endurance', uid: 'uuGCAivChymPBU6TAHp6qIKSoR4', author_ms: 116910, gold_ms: 121280, silver_ms: 143380, bronze_ms: 172680, tmx_id: 2367 },
  { code: 'C15-Speed', series: 'C', type: 'Speed', uid: 'n4QZfCzSzwMxsY2ILHFUEEipjtg', author_ms: 50340, gold_ms: 53920, silver_ms: 60370, bronze_ms: 74900, tmx_id: 2370 },
  { code: 'D01-Endurance', series: 'D', type: 'Endurance', uid: 'E0ZXX6DbQ1wZXMiLYW77zgjFcB9', author_ms: 153260, gold_ms: 163040, silver_ms: 183880, bronze_ms: 229690, tmx_id: 2375 },
  { code: 'D02-Race', series: 'D', type: 'Race', uid: 'r7OqCgR3yODNwmJcPGyUafJKRAh', author_ms: 52630, gold_ms: 56860, silver_ms: 63550, bronze_ms: 70650, tmx_id: 2378 },
  { code: 'D03-Acrobatic', series: 'D', type: 'Acrobatic', uid: 'KvPlXufFJaLjDGSRP1rcregOaX3', author_ms: 15940, gold_ms: 16690, silver_ms: 19420, bronze_ms: 24640, tmx_id: 2381 },
  { code: 'D04-Race', series: 'D', type: 'Race', uid: 'h1doGRJ46hAGF3AeCJPsPHE_Vb2', author_ms: 52860, gold_ms: 55690, silver_ms: 64280, bronze_ms: 78870, tmx_id: 2423 },
  { code: 'D05-Race', series: 'D', type: 'Race', uid: 'iDnUBYbFhfD0QIPmIyRvy1UIw_0', author_ms: 71430, gold_ms: 75090, silver_ms: 81490, bronze_ms: 110380, tmx_id: 2425 },
  { code: 'D06-Obstacle', series: 'D', type: 'Obstacle', uid: 'Twnk9iISEER4KYGY8bfPffK5BU5', author_ms: 70530, gold_ms: 74280, silver_ms: 84770, bronze_ms: 106810, tmx_id: 2427 },
  { code: 'D07-Race', series: 'D', type: 'Race', uid: 'bRZJ7Wn3QyftteDpbnIYlrcEqp9', author_ms: 60370, gold_ms: 64550, silver_ms: 72150, bronze_ms: 90520, tmx_id: 2429 },
  { code: 'D08-Speed', series: 'D', type: 'Speed', uid: 'RgXELEylfSWdjQG_XiiTFVkYi99', author_ms: 52440, gold_ms: 55970, silver_ms: 63100, bronze_ms: 79100, tmx_id: 2431 },
  { code: 'D09-Obstacle', series: 'D', type: 'Obstacle', uid: 'ka5WLGb0IrqZ1L7fVb6dXHNTWF0', author_ms: 46470, gold_ms: 48670, silver_ms: 55940, bronze_ms: 68480, tmx_id: 2433 },
  { code: 'D10-Race', series: 'D', type: 'Race', uid: 'icDiiqPi3EljXk49VJ6WUl0LQzb', author_ms: 57620, gold_ms: 59610, silver_ms: 71470, bronze_ms: 86630, tmx_id: 2435 },
  { code: 'D11-Acrobatic', series: 'D', type: 'Acrobatic', uid: 'yQULZVxaNxr7tFlNXr9SdOVA6l3', author_ms: 14650, gold_ms: 15630, silver_ms: 18090, bronze_ms: 22310, tmx_id: 2437 },
  { code: 'D12-Speed', series: 'D', type: 'Speed', uid: 'DceckSvMpluYYGHaEeALei6A4tf', author_ms: 42790, gold_ms: 45670, silver_ms: 51610, bronze_ms: 64360, tmx_id: 2439 },
  { code: 'D13-Race', series: 'D', type: 'Race', uid: 'vKf7eiC82A343d7TpKyMS52Ddyc', author_ms: 71210, gold_ms: 74020, silver_ms: 83170, bronze_ms: 102720, tmx_id: 2441 },
  { code: 'D14-Endurance', series: 'D', type: 'Endurance', uid: 'vIIX52BcNOt86BJ1NrZq6_bJir5', author_ms: 177090, gold_ms: 186540, silver_ms: 209960, bronze_ms: 244600, tmx_id: 2443 },
  { code: 'D15-Endurance', series: 'D', type: 'Endurance', uid: 'q9ETZ0R5yClf_9wDxsPI41gO6V6', author_ms: 470660, gold_ms: 498250, silver_ms: 557550, bronze_ms: 650760, tmx_id: 2445 },
  { code: 'E01-Obstacle', series: 'E', type: 'Obstacle', uid: 'tURAqsuKtDsCV7B0bWEszBV78Re', author_ms: 45560, gold_ms: 47070, silver_ms: 48740, bronze_ms: 51180, tmx_id: 2447 },
  { code: 'E02-Endurance', series: 'E', type: 'Endurance', uid: 'FW0uBAWV9d_9K9Dl2ZTYMn6iJHd', author_ms: 277480, gold_ms: 292260, silver_ms: 307990, bronze_ms: 384580, tmx_id: 2449 },
  { code: 'E03-Endurance', series: 'E', type: 'Endurance', uid: 'DTq2M5w_EKfxPgXLRJ29kHndMYj', author_ms: 329780, gold_ms: 348290, silver_ms: 381450, bronze_ms: 437720, tmx_id: 2451 },
  { code: 'E04-Obstacle', series: 'E', type: 'Obstacle', uid: 'xedOkArRfmIHfm9VFnKrLsOQ4hd', author_ms: 121060, gold_ms: 128640, silver_ms: 132530, bronze_ms: 176820, tmx_id: 2454 },
  { code: 'E05-Endurance', series: 'E', type: 'Endurance', uid: 'eMBnCjky7WmlP9G0R9xOrNFQV7c', author_ms: 3605940, gold_ms: 3900000, silver_ms: 4500000, bronze_ms: 6000000, tmx_id: 2455 },
];

export function findOfficialTrackByUid(uid: string): TmnfOfficialTrack | undefined {
  return TMNF_OFFICIAL_TRACKS.find((t) => t.uid === uid);
}

/** Retrouve une piste officielle par son numéro (`A01`, `b08`…), quel que soit le suffixe de type. */
export function findOfficialTrackByNumber(number: string): TmnfOfficialTrack | undefined {
  const n = number.trim().toUpperCase();
  return TMNF_OFFICIAL_TRACKS.find((t) => t.code.startsWith(`${n}-`));
}
