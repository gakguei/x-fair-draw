import { parseArgs } from 'node:util';
import { readFile, mkdir, access } from 'node:fs/promises';
import { resolve, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { TWEET_ID, FIXED_ROUND_PROTOCOL, SCHEDULED_PROTOCOL, check, canonical, commitment, sha256, normalizeEntrants, makeManifest, checkCommitment, makeResult, verifyResult } from './core.mjs';
import { collectReposts, fetchVerifiedBeacon } from './network.mjs';
import { readJson, writeNew, hiddenInput } from './io.mjs';
import { announcement } from './notice.mjs';

const project = fileURLToPath(new URL('../', import.meta.url));
const defaultToken = join(project, 'private/x-bearer-token');
const help = `X RT 검증 가능 추첨 — 대상 ${TWEET_ID}

node src/cli.mjs auth
  X API Bearer token을 숨김 입력하고 private/x-bearer-token에 권한 0600으로 저장
node src/cli.mjs collect --out snapshot.json [--token-file 경로]
  모든 페이지 수집. 환경변수 X_BEARER_TOKEN 또는 저장된 토큰 사용
node src/cli.mjs prepare --date YYYY-MM-DD --snapshot snapshot.json --rules rules.txt --out draws/event [--round 번호]
  지정 날짜 JST 00:00:00 추첨을 위한 명단·규칙·해시·공지 생성
  --round는 라운드를 직접 고정합니다. 과거 라운드는 결과의 사전 예측·선택 방지를 보장하지 않습니다.
node src/cli.mjs run --manifest draws/event/manifest.json --commitment 사전공개해시 --out draws/event/result.json [--wait]
  지정 라운드만 사용. --wait는 자정까지 대기하고 이후 1시간까지 재시도
node src/cli.mjs verify --result draws/event/result.json --commitment 사전공개해시 [--snapshot snapshot.json]
  인터넷 없이 서명·명단·결과 재검증. 사전 공개 시각 및 명단 완전성은 별도 확인

토큰을 채팅이나 명령줄 인수에 붙여넣지 마세요. auth의 숨김 입력을 쓰세요.
prepare의 --allow-count-mismatch는 표시 수와 수집 수 차이를 조사·공개한 경우에만 사용하세요.
이 프로그램은 X 게시글 또는 DM을 작성·전송하지 않습니다.`;

async function getToken(path) {
  if (process.env.X_BEARER_TOKEN) return process.env.X_BEARER_TOKEN;
  if (process.env.TWITTER_BEARER_TOKEN) return process.env.TWITTER_BEARER_TOKEN;
  try { return (await readFile(path ?? defaultToken, 'utf8')).trim(); }
  catch (e) { if (e.code !== 'ENOENT') throw e; }
  return hiddenInput('X API Bearer token (화면에 표시되지 않음): ');
}

export function validateSnapshot(snapshot) {
  check(snapshot.schema === 'x-repost-snapshot-v1' && snapshot.tweet_id === TWEET_ID && snapshot.pagination_exhausted === true, '이 이벤트의 완성된 API 수집 자료가 아닙니다.');
  check(Array.isArray(snapshot.evidence?.pages) && snapshot.evidence.pages.length > 0, 'API 페이지 증거가 없습니다.');
  const pages = snapshot.evidence.pages;
  const tokens = new Set();
  for (let i = 0; i < pages.length; i++) {
    const p = pages[i];
    check(Array.isArray(p.data) || (p.data === undefined && p.meta?.result_count === 0), '페이지 데이터 형식 오류');
    check(!p.errors?.length && Number.isSafeInteger(p.meta?.result_count) && p.meta.result_count === (p.data ?? []).length, '부분 오류가 있는 수집 자료입니다.');
    if (i < pages.length - 1) {
      check(typeof p.meta.next_token === 'string' && p.meta.next_token.length > 0 && !tokens.has(p.meta.next_token), '페이지 연결이 올바르지 않습니다.');
      tokens.add(p.meta.next_token);
    }
    else check(p.meta.next_token === undefined, '마지막 페이지까지 수집하지 않았습니다.');
  }
  const entrants = normalizeEntrants(pages.flatMap(p => p.data ?? []));
  check(canonical(entrants) === canonical(snapshot.entrants), 'API 수집 자료와 참가자 명단이 다릅니다.');
  check(snapshot.counts?.collected === entrants.length, '수집 계정 수가 다릅니다.');
  for (const when of ['before', 'after']) {
    const evidence = snapshot.evidence[when];
    check(evidence?.data?.id === TWEET_ID && !evidence.errors?.length, '수집 전후 트윗 증거 오류');
    const count = evidence.data.public_metrics?.retweet_count ?? evidence.data.public_metrics?.repost_count ?? null;
    check(count === snapshot.counts[when], '원본 응답과 리포스트 표시 수가 다릅니다.');
  }
  return entrants;
}

async function main() {
  const { values: v, positionals } = parseArgs({ allowPositionals: true, strict: true, options: {
    date: { type: 'string' }, round: { type: 'string' }, out: { type: 'string' }, snapshot: { type: 'string' },
    rules: { type: 'string' }, manifest: { type: 'string' }, commitment: { type: 'string' },
    result: { type: 'string' }, 'token-file': { type: 'string' }, wait: { type: 'boolean' },
    'allow-count-mismatch': { type: 'boolean' }, help: { type: 'boolean' },
  }});
  const command = positionals[0];
  if (!command || command === 'help' || v.help) { console.log(help); return; }
  check(positionals.length === 1, '예상하지 못한 인수입니다. help를 확인하세요.');
  const required = (...keys) => keys.forEach(k => check(v[k], `--${k} 인수가 필요합니다.`));
  if (command === 'auth') {
    await mkdir(join(project, 'private'), { recursive: true, mode: 0o700 });
    const token = await hiddenInput('X API Bearer token (저장됨, 화면에 표시되지 않음): ');
    check(token && !/\s/.test(token), '토큰 형식이 올바르지 않습니다.');
    await writeNew(defaultToken, token, 0o600);
    console.log('로컬 토큰을 저장했습니다. 이제 collect를 실행할 수 있습니다.');
  } else if (command === 'collect') {
    required('out');
    try { await access(v.out); throw new Error('출력 파일이 이미 있습니다. 새 경로를 사용하세요.'); }
    catch (e) { if (e.code !== 'ENOENT') throw e; }
    const snapshot = await collectReposts({ token: await getToken(v['token-file']), onProgress: msg => console.error(msg) });
    await writeNew(v.out, JSON.stringify(snapshot, null, 2) + '\n');
    console.log(`수집 완료: ${snapshot.entrants.length}개 계정 / ${resolve(v.out)}`);
    snapshot.warnings.forEach(w => console.error(w));
  } else if (command === 'prepare') {
    required('date', 'snapshot', 'rules', 'out');
    const bytes = await readFile(v.snapshot);
    const snapshot = JSON.parse(bytes.toString('utf8'));
    const entrants = validateSnapshot(snapshot);
    const mismatch = snapshot.counts.before !== snapshot.counts.after || snapshot.counts.after !== entrants.length;
    check(!mismatch || v['allow-count-mismatch'], '리포스트 표시 수와 수집 수가 다릅니다. 누락·수집 중 변경을 조사한 뒤 다시 수집하세요. 공개한 참가 범위를 확인한 경우에만 --allow-count-mismatch로 진행할 수 있습니다.');
    const rules = (await readFile(v.rules, 'utf8')).trim();
    if (v.round !== undefined) check(/^[1-9]\d*$/.test(v.round) && Number.isSafeInteger(Number(v.round)), '--round는 양의 안전한 정수여야 합니다.');
    const manifest = makeManifest({ date: v.date, entrants, rules, snapshotHash: sha256(bytes), startedAt: snapshot.started_at, finishedAt: snapshot.finished_at, fixedRound: v.round === undefined ? undefined : Number(v.round) });
    if (manifest.protocol === FIXED_ROUND_PROTOCOL) console.error('라운드 직접 지정 모드: 이미 공개된 난수를 쓰면 명단·메타데이터 확정 전 결과를 선택할 수 있습니다. 재현성과 사후 변경 탐지는 가능하지만 사전 예측·선택 방지는 보장하지 않습니다.');
    await mkdir(dirname(resolve(v.out)), { recursive: true });
    await mkdir(v.out, { recursive: false });
    await writeNew(join(v.out, 'snapshot.json'), bytes);
    await writeNew(join(v.out, 'manifest.json'), canonical(manifest));
    await writeNew(join(v.out, 'commitment.txt'), commitment(manifest) + '\n');
    await writeNew(join(v.out, 'participants.csv'), 'id,username\n' + entrants.map(p => `${p.id},${p.username}`).join('\n') + '\n');
    await writeNew(join(v.out, 'announcement.txt'), announcement(manifest));
    console.log(`명단 확정: ${entrants.length}개 계정\n추첨 시각: ${manifest.draw_at}\ndrand 라운드: ${manifest.round}\nSHA-256: ${commitment(manifest)}\n공개 자료: ${resolve(v.out)}\n추첨 전에 명단·규칙·해시를 공개하고 그 게시 시각을 보존하세요. 로컬 frozen_at 값은 사전 공개의 증거가 아닙니다.`);
  } else if (command === 'run') {
    required('manifest', 'commitment', 'out');
    const manifest = await readJson(v.manifest);
    checkCommitment(manifest, v.commitment);
    try {
      const prior = await readJson(v.out);
      await verifyResult(prior, v.commitment);
      console.log(`기존 결과 재검증 완료: @${prior.winner.username} (${prior.winner.id})`);
      return;
    } catch (e) { if (e.code !== 'ENOENT') throw e; }
    const target = Date.parse(manifest.draw_at);
    if (!v.wait) check(Date.now() >= target, '추첨 시각 전입니다. --wait로 기다리세요.');
    console.log(`고정 라운드 ${manifest.round} / ${manifest.draw_at}`);
    while (Date.now() < target) await sleep(Math.min(target - Date.now(), 30_000));
    const deadline = Date.now() + 3600_000;
    let beacon;
    while (!beacon) {
      try { beacon = await fetchVerifiedBeacon(manifest.round); }
      catch (error) {
        if (!v.wait || Date.now() >= deadline) throw error;
        console.error(`지정 라운드 대기 중. 라운드는 바뀌지 않습니다. ${error.message}`);
        await sleep(3000);
      }
    }
    const result = await makeResult(manifest, beacon, v.commitment);
    await writeNew(v.out, JSON.stringify(result, null, 2) + '\n');
    console.log(`당첨: @${result.winner.username} / 계정 ID ${result.winner.id}\nhttps://x.com/i/user/${result.winner.id}\n검증 자료: ${resolve(v.out)}\n재실행해도 같은 결과입니다.`);
  } else if (command === 'verify') {
    required('result', 'commitment');
    const result = await verifyResult(await readJson(v.result), v.commitment);
    if (v.snapshot) {
      const bytes = await readFile(v.snapshot);
      check(sha256(bytes) === result.manifest.snapshot_sha256, '원본 수집 자료 해시가 다릅니다.');
      const snapshot = JSON.parse(bytes.toString('utf8'));
      const entrants = validateSnapshot(snapshot);
      check(canonical(entrants) === canonical(result.manifest.entrants), '수집 자료와 확정 명단 불일치');
      check(snapshot.started_at === result.manifest.collection_started_at && snapshot.finished_at === result.manifest.collection_finished_at, '수집 시각 불일치');
    }
    console.log(`검증 완료: 서명과 명단을 확인했으며, 다시 계산한 당첨자가 일치합니다. @${result.winner.username} (${result.winner.id})\n이 검증으로 API 명단의 누락 여부나 참가 자격, 자료를 처음 공개한 시각까지 확인할 수는 없습니다.`);
    if (result.protocol === FIXED_ROUND_PROTOCOL) console.log('직접 지정한 라운드를 사용했습니다. 이미 공개된 난수라면 주최자가 명단 확정 전에 결과를 골랐는지까지 증명하지는 못합니다.');
    if (result.protocol === SCHEDULED_PROTOCOL) console.log('자정 이후에 수집한 명단입니다. 명단 해시도 수집이 끝난 뒤 정해졌으므로, 사전에 명단을 고정했다는 증거는 아닙니다.');
    if (result.protocol !== SCHEDULED_PROTOCOL) console.log('추첨 전에 공개된 해시와도 비교해 주세요.');
  } else throw new Error(`알 수 없는 명령: ${command}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => { console.error(`오류: ${error.message}`); process.exitCode = 1; });
}
