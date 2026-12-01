import { createHash } from 'node:crypto';
import { fetchBeacon } from 'drand-client';

export const TWEET_ID = '2127568388637729001';
export const TWEET_URL = `https://x.com/gakguei_/status/${TWEET_ID}`;
export const PROTOCOL = 'x-fair-draw-v1';
export const FIXED_ROUND_PROTOCOL = 'x-fair-draw-fixed-round-v1';
export const SCHEDULED_PROTOCOL = 'x-fair-draw-scheduled-snapshot-v1';
export const CHAIN = Object.freeze({
  public_key: '83cf0f2896adee7eb8b5f01fcad3912212c437e0073e911fb90022d3e760183c8c4b450b6a0a6c3ac6a5776a2d1064510d1fec758c921cc22b0e17e63aaf4bcb5ed66304de9cf809bd274ca73bab4af5a6e9c76a4bc09e76eae8991ef5ece45a',
  period: 3, genesis_time: 1692803367,
  hash: '52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971',
  groupHash: 'f477d5c89f21a17c863a7f937c6a6d15859414d2be09cd448d4279af331c5d3e',
  schemeID: 'bls-unchained-g1-rfc9380',
  metadata: Object.freeze({ beaconID: 'quicknet' }),
});
export function check(condition, message) { if (!condition) throw new Error(message); }
export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
export function canonical(value) {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'number') {
    check(Number.isSafeInteger(value), 'JSON 숫자는 안전한 정수여야 합니다.');
    return String(value);
  }
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  check(typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype, '지원하지 않는 JSON 값입니다.');
  return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}`;
}
export const commitment = manifest => sha256(Buffer.from(canonical(manifest), 'utf8'));
export function exactKeys(obj, keys, label) {
  check(obj && typeof obj === 'object' && !Array.isArray(obj), `${label}: 객체가 필요합니다.`);
  check(Object.keys(obj).sort().join('|') === [...keys].sort().join('|'), `${label}: 필드가 올바르지 않습니다.`);
}
export function utcTime(text) {
  check(typeof text === 'string' && Number.isFinite(Date.parse(text)) && new Date(text).toISOString() === text, '정규 UTC 시각이 필요합니다.');
  return Date.parse(text);
}
export function midnight(date) {
  check(typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date), '날짜는 YYYY-MM-DD 형식이어야 합니다.');
  const ms = Date.parse(`${date}T00:00:00+09:00`);
  check(Number.isFinite(ms) && new Date(ms + 9 * 3600_000).toISOString().slice(0, 10) === date, '존재하지 않는 날짜입니다.');
  return ms;
}
export function roundForTime(ms) {
  check(Number.isSafeInteger(ms) && ms >= CHAIN.genesis_time * 1000, 'drand 시작 이후 시각이 필요합니다.');
  return Math.ceil((ms / 1000 - CHAIN.genesis_time) / CHAIN.period) + 1;
}
export const roundTime = round => (CHAIN.genesis_time + (round - 1) * CHAIN.period) * 1000;
export function normalizeEntrants(rows) {
  check(Array.isArray(rows) && rows.length > 0 && rows.length <= 1_000_000, '참가자는 1~1,000,000개 계정이어야 합니다.');
  const unique = new Map();
  for (const row of rows) {
    check(row && typeof row.id === 'string' && /^[1-9]\d{0,18}$/.test(row.id), '계정 ID는 앞자리 0이 없는 1~19자리 문자열이어야 합니다.');
    check(typeof row.username === 'string' && /^[a-zA-Z0-9_]{1,15}$/.test(row.username), `계정 ${row.id}: username이 올바르지 않습니다.`);
    const normalized = { id: row.id, username: row.username.toLowerCase() };
    check(!unique.has(row.id) || unique.get(row.id).username === normalized.username, `계정 ${row.id}: 수집 중 username이 바뀌었습니다. 다시 수집하세요.`);
    unique.set(row.id, normalized);
  }
  return [...unique.values()].sort((a, b) => BigInt(a.id) < BigInt(b.id) ? -1 : 1);
}
export function makeManifest({ date, entrants, rules, snapshotHash, startedAt, finishedAt, now = Date.now(), fixedRound, scheduledSnapshot = false }) {
  const drawMs = midnight(date);
  if (scheduledSnapshot) {
    check(fixedRound !== undefined && now >= drawMs, '예약 수집은 고정 라운드와 시작 시각 이후의 명단을 요구합니다.');
  } else {
    check(drawMs - now >= 60_000, '추첨 60초 전까지만 새 명단을 확정할 수 있습니다. 공개할 시간도 확보하세요.');
  }
  const manifest = {
    protocol: scheduledSnapshot ? SCHEDULED_PROTOCOL : fixedRound === undefined ? PROTOCOL : FIXED_ROUND_PROTOCOL, tweet_id: TWEET_ID, tweet_url: TWEET_URL,
    draw_at: `${date}T00:00:00+09:00`, frozen_at: new Date(now).toISOString(),
    rules, snapshot_sha256: snapshotHash,
    collection_started_at: startedAt, collection_finished_at: finishedAt,
    chain_hash: CHAIN.hash, round: fixedRound ?? roundForTime(drawMs),
    algorithm: 'sha256-domain-separated-rejection-v1', entrants: normalizeEntrants(entrants),
  };
  validateManifest(manifest);
  return manifest;
}
export function validateManifest(m) {
  exactKeys(m, ['protocol', 'tweet_id', 'tweet_url', 'draw_at', 'frozen_at', 'rules', 'snapshot_sha256', 'collection_started_at', 'collection_finished_at', 'chain_hash', 'round', 'algorithm', 'entrants'], 'manifest');
  check([PROTOCOL, FIXED_ROUND_PROTOCOL, SCHEDULED_PROTOCOL].includes(m.protocol) && m.algorithm === 'sha256-domain-separated-rejection-v1', '지원하지 않는 추첨 규약입니다.');
  check(m.tweet_id === TWEET_ID && m.tweet_url === TWEET_URL, '이 이벤트의 트윗이 아닙니다.');
  check(typeof m.draw_at === 'string' && /^\d{4}-\d{2}-\d{2}T00:00:00\+09:00$/.test(m.draw_at), 'JST 자정만 허용합니다.');
  const drawMs = midnight(m.draw_at.slice(0, 10));
  check(m.chain_hash === CHAIN.hash, '고정된 drand 체인과 다릅니다.');
  if (m.protocol === PROTOCOL) {
    check(m.round === roundForTime(drawMs) && roundTime(m.round) === drawMs, '추첨 시각이 drand 라운드와 일치하지 않습니다.');
  } else {
    check(Number.isSafeInteger(m.round) && m.round >= 1 && Number.isSafeInteger(roundTime(m.round)) && roundTime(m.round) <= drawMs, '고정 라운드는 결과 발표 시각 이전의 유효한 라운드여야 합니다.');
  }
  if (m.protocol === SCHEDULED_PROTOCOL) {
    check(utcTime(m.collection_started_at) >= drawMs, '예약 수집 시작 시각이 너무 이릅니다.');
  } else {
    check(utcTime(m.frozen_at) <= drawMs - 60_000, '명단 확정 시각이 너무 늦습니다.');
  }
  check(utcTime(m.collection_started_at) <= utcTime(m.collection_finished_at) && utcTime(m.collection_finished_at) <= utcTime(m.frozen_at), '명단 수집 시각 순서가 올바르지 않습니다.');
  check(typeof m.rules === 'string' && m.rules.trim().length > 0 && m.rules.length <= 20_000, '참가 규칙이 필요합니다.');
  check(typeof m.snapshot_sha256 === 'string' && /^[0-9a-f]{64}$/.test(m.snapshot_sha256), '수집 자료 해시가 올바르지 않습니다.');
  check(canonical(m.entrants) === canonical(normalizeEntrants(m.entrants)), '참가자 명단의 정렬·중복·필드가 올바르지 않습니다.');
  return m;
}
export function checkCommitment(m, expected) {
  validateManifest(m);
  check(typeof expected === 'string' && /^[0-9a-f]{64}$/.test(expected), '추첨 전에 공개한 SHA-256 해시 64자리가 필요합니다.');
  check(commitment(m) === expected, '공개한 해시와 명단/규칙이 일치하지 않습니다.');
}
export async function verifyBeacon(beacon, expectedRound) {
  exactKeys(beacon, ['round', 'randomness', 'signature'], 'beacon');
  check(Number.isSafeInteger(beacon.round) && beacon.round === expectedRound, '난수 라운드가 다릅니다.');
  check(typeof beacon.randomness === 'string' && /^[0-9a-f]{64}$/.test(beacon.randomness), '난수 형식 오류');
  check(typeof beacon.signature === 'string' && /^[0-9a-f]{96}$/.test(beacon.signature), '서명 형식 오류');
  check(sha256(Buffer.from(beacon.signature, 'hex')) === beacon.randomness, '서명과 난수 해시 불일치');
  await fetchBeacon({
    options: { disableBeaconVerification: false, noCache: true },
    chain: () => ({ baseUrl: 'offline:quicknet', info: async () => CHAIN }),
    get: async () => beacon,
  }, expectedRound);
  return beacon;
}
export function selectWinner(manifestHash, randomness, count, digest = sha256) {
  check(/^[0-9a-f]{64}$/.test(manifestHash) && /^[0-9a-f]{64}$/.test(randomness), '추첨 입력 해시 오류');
  check(Number.isSafeInteger(count) && count > 0, '참가자 수 오류');
  const n = BigInt(count), space = 1n << 256n, limit = space - space % n;
  for (let counter = 0; counter <= 0xffffffff; counter++) {
    const counterBytes = Buffer.alloc(4);
    counterBytes.writeUInt32BE(counter);
    const input = Buffer.concat([Buffer.from('x-fair-draw/v1/winner\0', 'utf8'), Buffer.from(manifestHash, 'hex'), Buffer.from(randomness, 'hex'), counterBytes]);
    const sample = digest(input);
    check(/^[0-9a-f]{64}$/.test(sample), '추첨 해시 형식 오류');
    const x = BigInt(`0x${sample}`);
    if (x < limit) return { counter, sample_sha256: sample, index: Number(x % n) };
  }
  throw new Error('거부 샘플링 한도 초과. 규약을 바꾸지 말고 실패를 공개하세요.');
}
export async function makeResult(manifest, beacon, expectedHash) {
  checkCommitment(manifest, expectedHash);
  await verifyBeacon(beacon, manifest.round);
  const selection = selectWinner(expectedHash, beacon.randomness, manifest.entrants.length);
  return { protocol: manifest.protocol, manifest, commitment: expectedHash, beacon, selection, winner: manifest.entrants[selection.index] };
}
export async function verifyResult(result, expectedHash) {
  exactKeys(result, ['protocol', 'manifest', 'commitment', 'beacon', 'selection', 'winner'], 'result');
  check([PROTOCOL, FIXED_ROUND_PROTOCOL, SCHEDULED_PROTOCOL].includes(result.protocol) && result.protocol === result.manifest?.protocol && result.commitment === expectedHash, '결과의 해시/프로토콜 불일치');
  const rebuilt = await makeResult(result.manifest, result.beacon, expectedHash);
  check(canonical(rebuilt) === canonical(result), '당첨자 또는 계산 과정이 변조되었습니다.');
  return rebuilt;
}
