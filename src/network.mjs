import { setTimeout as sleep } from 'node:timers/promises';
import { CHAIN, TWEET_ID, check, normalizeEntrants, sha256, verifyBeacon } from './core.mjs';

export const VISIBILITY_NOTICE = 'X API가 이번 수집에서 반환한 계정을 대상으로 합니다. 비공개·차단·삭제·취소된 리포스트 등의 누락 가능성과 수집 중 변경을 포함하여, 전체 참여자나 특정 초의 상태를 API 응답만으로 증명할 수 없습니다.';

export async function collectReposts({ token, fetchImpl = fetch, now = () => new Date().toISOString(), onProgress = () => {} }) {
  check(typeof token === 'string' && token.trim(), 'X API 토큰이 없습니다. 터미널에서 collect를 실행하면 숨김 입력할 수 있습니다.');
  const headers = { Authorization: `Bearer ${token.trim()}`, Accept: 'application/json' };
  async function request(url) {
    for (let attempt = 0; attempt < 5; attempt++) {
      let response;
      try { response = await fetchImpl(url, { headers, redirect: 'error', signal: AbortSignal.timeout(15_000) }); }
      catch { throw new Error('X API 연결 실패. 완성된 명단은 저장하지 않았습니다.'); }
      if (response.status === 402) {
        let problem;
        try { problem = await response.json(); } catch { problem = {}; }
        const depleted = problem.type === 'https://api.x.com/2/problems/credits-depleted';
        throw new Error(depleted
          ? 'X API HTTP 402: credits depleted. X 개발자 콘솔(console.x.com)의 API 크레딧 잔액을 충전한 뒤 다시 실행하세요. 참가자 명단은 저장하지 않았습니다.'
          : 'X API HTTP 402: API 결제·크레딧 설정을 개발자 콘솔(console.x.com)에서 확인하세요. 참가자 명단은 저장하지 않았습니다.');
      }
      if ((response.status === 429 || response.status >= 500) && attempt < 4) {
        const retry = Number(response.headers.get('retry-after'));
        const delay = Math.max(1, Math.min(Number.isFinite(retry) && retry > 0 ? retry : 2 ** attempt, 60));
        onProgress(`X API HTTP ${response.status}: ${delay}초 뒤 같은 페이지 재시도`);
        await sleep(delay * 1000);
        continue;
      }
      check(response.ok, `X API HTTP ${response.status}. 토큰 권한·API 이용 가능 여부를 확인하세요. 불완전한 명단은 저장하지 않았습니다.`);
      const body = await response.json();
      check(!body.errors?.length, 'X API가 일부 데이터 오류를 반환했습니다. 불완전한 명단은 저장하지 않았습니다.');
      return body;
    }
  }
  const startedAt = now();
  const tweetUrl = `https://api.x.com/2/tweets/${TWEET_ID}?tweet.fields=public_metrics,author_id,created_at`;
  const before = await request(tweetUrl);
  check(before.data?.id === TWEET_ID, '대상 트윗 조회 실패');
  const pages = [], rows = [], seen = new Set();
  let next;
  do {
    const url = new URL(`https://api.x.com/2/tweets/${TWEET_ID}/retweeted_by`);
    url.searchParams.set('max_results', '100');
    url.searchParams.set('user.fields', 'id,username');
    if (next) url.searchParams.set('pagination_token', next);
    const page = await request(url);
    check(Array.isArray(page.data) || (page.data === undefined && page.meta?.result_count === 0), '참가자 응답 형식 오류');
    check(Number.isSafeInteger(page.meta?.result_count) && page.meta.result_count === (page.data ?? []).length, '페이지 인원 수와 데이터가 다릅니다.');
    pages.push(page);
    rows.push(...(page.data ?? []));
    onProgress(`${pages.length}페이지 수집 / 중복 제거 전 ${rows.length}개 계정`);
    next = page.meta?.next_token;
    if (next !== undefined) {
      check(typeof next === 'string' && next.length > 0 && !seen.has(next), '페이지 토큰 반복/오류: 수집을 중단합니다.');
      seen.add(next);
    }
    check(pages.length < 10_000, '수집 페이지 한도 초과');
  } while (next);
  const after = await request(tweetUrl);
  check(after.data?.id === TWEET_ID, '수집 후 대상 트윗 조회 실패');
  const entrants = normalizeEntrants(rows);
  const metric = obj => obj.data.public_metrics?.retweet_count ?? obj.data.public_metrics?.repost_count ?? null;
  const counts = { before: metric(before), after: metric(after), collected: entrants.length };
  const warnings = [VISIBILITY_NOTICE];
  if (counts.before !== counts.after || (counts.after !== null && counts.after !== entrants.length)) {
    warnings.push(`리포스트 표시 수와 수집 수를 확인하세요: 시작 ${counts.before}, 종료 ${counts.after}, 수집 ${entrants.length}.`);
  }
  return {
    schema: 'x-repost-snapshot-v1', tweet_id: TWEET_ID,
    started_at: startedAt, finished_at: now(), pagination_exhausted: true,
    counts, warnings, entrants, evidence: { before, pages, after },
  };
}

const RELAYS = ['https://api.drand.sh', 'https://api2.drand.sh', 'https://api3.drand.sh', 'https://drand.cloudflare.com'];
export async function fetchVerifiedBeacon(round, fetchImpl = fetch) {
  const errors = [];
  for (const relay of RELAYS) {
    try {
      const response = await fetchImpl(`${relay}/${CHAIN.hash}/public/${round}`, { signal: AbortSignal.timeout(8000), redirect: 'error' });
      check(response.ok, `HTTP ${response.status}`);
      const raw = await response.json();
      const beacon = { round: raw.round, signature: raw.signature, randomness: raw.randomness ?? sha256(Buffer.from(raw.signature, 'hex')) };
      await verifyBeacon(beacon, round);
      return beacon;
    } catch (error) { errors.push(`${relay}: ${error.message}`); }
  }
  throw new Error(`지정 라운드를 아직 검증할 수 없습니다. ${errors.join('; ')}`);
}
