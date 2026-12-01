import { commitment, TWEET_URL, CHAIN, FIXED_ROUND_PROTOCOL, roundTime } from './core.mjs';

export function premiumAnnouncement({ date = '2026-12-02', round = 20261201, manifestHash, participantCount } = {}) {
  const beaconJst = new Date(roundTime(round) + 9 * 3600_000).toISOString().slice(0, 19).replace('T', ' ');
  const knownRandomness = round === 20261201 ? '\n이번 라운드의 R (hex):\nb2db2d0be39b49f2d583f45d4b3d12815e97a0dcb61daec2eb31d1d106543369\n' : '';
  return `😸🧡 RT 이벤트 추첨·검증 방식 안내

${date} 00:00:00 JST(한국시간 동일)를 기준으로 RT 참가 명단에서 1개 계정을 선택하고, 검증 후 아이스홍시 선물코드 당첨자를 안내합니다.

난수원은 drand quicknet의 라운드 ${round}로 고정합니다. 이 숫자는 날짜나 개인 시드가 아니라 drand의 라운드 번호입니다.

이 라운드의 기준 시각은 ${beaconJst} JST입니다. 이미 공개된 과거 난수를 사용하므로 명단·규칙이 확정되면 누구나 자정 전에도 당첨자를 계산할 수 있습니다. 재현성과 사후 변경 탐지는 가능하지만, 주최자가 명단·메타데이터를 바꿔 원하는 결과를 미리 찾는 행위까지 암호학적으로 막지는 못합니다.

drand는 여러 운영자의 노드가 비밀키 조각을 나눠 가지고, 임계 개수 이상의 조각으로 BLS12-381 서명을 생성하는 분산 공개 난수 비콘입니다. quicknet은 3초마다 라운드를 진행합니다. 고정된 공개키와 라운드에 대해 유효한 서명은 유일하며, 누구나 공개키로 진위를 검증할 수 있습니다. 따라서 같은 라운드의 값을 다시 받아도 결과가 달라지지 않습니다.

미래 라운드의 예측 불가능성은 임계 수 이상의 키 조각이 유출·담합하지 않는다는 가정에 의존합니다. 이번에는 이미 공개된 라운드를 사용하므로 이 예측 불가능성을 주장하지 않습니다.

참가 명단은 X API가 반환한 리포스트 계정을 숫자 계정 ID로 중복 제거하고, ID의 숫자 오름차순으로 정렬합니다. 정렬한 배열을 A, 계정 수를 N이라 합니다. 계정 ID는 정밀도 손실을 막기 위해 문자열로 저장하며, username은 ASCII 소문자로 정규화합니다. 계정당 한 번 참여하고 팔로우 조건은 없습니다.

manifest.json에는 전체 명단, 대상 트윗, 참가 규칙, 결과 계산 기준 시각, 수집·명단 확정 시각, drand 체인 해시·라운드, 알고리즘 버전, 원본 수집 자료의 SHA-256을 기록합니다.

S = SHA256(snapshot.json의 원본 바이트)
C = SHA256(UTF8(CanonicalJSON(manifest)))

CanonicalJSON은 객체 키를 재귀적으로 정렬하고 배열 순서를 유지하는 규약입니다. 문자열은 JavaScript JSON.stringify 규칙으로 직렬화하고 숫자는 안전한 정수만 허용합니다. 불필요한 공백, BOM, 마지막 줄바꿈 없이 UTF-8로 저장합니다. 이렇게 공개한 manifest.json의 파일 해시가 C입니다.

검증자는 원본 파일을 내려받아 아래 명령을 실행하고, 출력된 64자리 16진수 값을 추첨 전에 공지한 C와 비교하면 됩니다.

Linux: sha256sum manifest.json
macOS: shasum -a 256 manifest.json

snapshot.json도 같은 방법으로 해시를 구해 manifest의 snapshot_sha256과 비교합니다. 결과 파일 안의 해시끼리 비교하는 것으로는 부족합니다. 기준은 반드시 사전 공지의 C입니다. 해시는 사전 공지 이후의 변경을 탐지하지만, 그 이전에 유리한 명단을 선택하지 않았다는 사실까지 증명하지는 않습니다.

사용할 네트워크의 체인 해시:
${CHAIN.hash}

지정 라운드 조회 주소:
https://api.drand.sh/${CHAIN.hash}/public/${round}

공개키 Q는 quicknet의 공개키로 검증 코드에 고정합니다. 응답의 round가 ${round}인지 확인한 다음 아래 BLS 서명식을 검증합니다.

m = SHA256(uint64_be(r))
H = HashToG1(m, DST)
e(sigma, G2) = e(H, Q)

r은 ${round}, uint64_be는 8바이트 unsigned big-endian 정수 인코딩입니다. sigma는 해당 라운드의 서명 점, G2는 BLS12-381의 G2 생성자, e는 페어링입니다. HashToG1은 RFC 9380의 해당 hash-to-curve 규약이며 다음 도메인을 사용합니다.

DST = BLS_SIG_BLS12381G1_XMD:SHA-256_SSWU_RO_NUL_

적절한 점 디코딩·유효성 검사와 BLS 검증을 통과한 서명으로만 난수를 계산합니다.

R = SHA256(hex_decode(signature))

signature는 96자리 16진수 문자열이며, 디코딩하면 48바이트입니다. 문자열 자체를 해시하지 않습니다. 계산한 R은 32바이트이고, hex(R)이 API의 randomness와 일치해야 합니다. 실제 구현은 공개키를 고정한 drand-client 1.4.2로 서명을 검증합니다.
${knownRandomness}
당첨자는 아래 수식으로 결정합니다. ||는 바이트 연결이고, C와 R은 각각 16진수 표시를 디코딩한 32바이트입니다.

D = UTF8("x-fair-draw/v1/winner") || 0x00
h_i = SHA256(D || C || R || uint32_be(i))
x_i = int_big_endian(h_i)
L = 2^256 - (2^256 mod N)

i = 0부터 순서대로 계산합니다. x_i < L인 최초의 i를 채택하고 다음을 계산합니다.

j = x_i mod N
당첨 계정 = A[j]

인덱스는 0부터 시작합니다. uint32_be(i)는 4바이트 unsigned big-endian 정수입니다. D 끝의 0x00은 실제 null 바이트 한 개입니다. 카운터는 0부터 2^32-1까지이며 모두 거부되면 실패를 공개합니다.

이 방식은 나머지 연산의 편향을 피하는 거부 샘플링입니다. 채택 구간의 크기 L은 N의 배수이므로 각 나머지에 해당하는 정수는 L/N개입니다. 후보 해시를 균등·독립으로 보는 이상적 모델에서는 다음과 같습니다.

P(j = k | 후보 채택) = (L/N) / L = 1/N

이 수식이 이번 과거 라운드 선택 방식의 사전 조작 방지까지 보장하는 것은 아닙니다. 이미 정해진 C와 R에 대한 실제 결과는 결정적이며, 명단·메타데이터를 바꿔 C를 다시 선택하면 결과도 달라질 수 있습니다. 최종 확정 뒤에는 명단·규칙·라운드를 바꾸거나 재추첨하지 않겠습니다.

결과 파일 result.json에는 manifest, C, 라운드, 서명, R, 채택한 카운터, 후보 해시, 당첨 인덱스와 계정 ID를 함께 공개합니다. 규약 이름은 x-fair-draw-fixed-round-v1이며, SHA-256 계산에 사용하는 D는 위에 명시한 바이트 그대로입니다.

공개 코드를 내려받은 뒤 다음 명령으로 검증할 수 있습니다. 아래 C 자리에 사전 공지의 64자리 해시를 입력합니다.

npm ci
node src/cli.mjs verify --result result.json --commitment C --snapshot snapshot.json

의존성 설치 후의 검증은 인터넷 없이 가능합니다. 서명·명단·계산 과정·당첨 계정을 다시 확인합니다.

X API 명단은 비공개·삭제·취소된 리포스트 및 API 접근 범위·수집 중 변경으로 누락될 수 있습니다. API 응답만으로 특정 초의 전체 참여자나 자료의 진위를 암호학적으로 증명할 수는 없습니다. 명단 누락 확인은 최종 확정 전에 마칩니다.

명단·규칙·코드의 공개 주소와 최종 명단 해시는 자정 전에 이 글의 답글로 공지하겠습니다. 명단 수집 시각도 별도로 안내하겠습니다. 기준 공지 하나를 지정하고 그 이후에는 해시를 교체하지 않겠습니다. 컴퓨터·네트워크 지연으로 발표가 늦어져도 같은 라운드를 사용합니다.
${manifestHash ? `\n확정 참가 계정 수: ${participantCount}\n사전 공지 해시 C:\n${manifestHash}\n` : ''}
원본 이벤트:
${TWEET_URL}

drand 설명과 공식 검증 코드:
https://docs.drand.love/blog/2023/10/16/quicknet-is-live/
https://github.com/drand/drand-client/blob/master/lib/beacon-verification.ts
`;
}

export function announcement(manifest) {
  if (manifest.protocol === FIXED_ROUND_PROTOCOL) return premiumAnnouncement({ date: manifest.draw_at.slice(0, 10), round: manifest.round, manifestHash: commitment(manifest), participantCount: manifest.entrants.length });
  const date = manifest.draw_at.slice(0, 10);
  return `게시글 1 — 명단 확정 후, 추첨 전에 게시\n\n😸🧡 RT 이벤트 추첨 안내\n${date} 00:00:00(JST·한국시간 동일) 기준 공개 난수로 1명을 추첨합니다.\n참가 명단과 추첨 규칙을 먼저 공개·확정하고, 누구나 같은 당첨자를 재현할 수 있게 검증 자료도 공개하겠습니다.\n아이스홍시와 함께 만나요! 🧡\n\n게시글 2 — 첫 글에 이어서 게시\n\n확정 명단: ${manifest.entrants.length}개 계정\ndrand quicknet 라운드: ${manifest.round}\n명단·규칙 SHA-256:\n${commitment(manifest)}\n\n게시글 3 — 링크를 실제 공개 주소로 바꾼 뒤 게시\n\n명단·규칙·검증 코드: [공개 링크 입력]\n이 해시는 반드시 추첨 전에 공개합니다. 누락 여부는 공개 명단에서 확인해 주세요. 확정 후 명단을 바꾸거나 재추첨하지 않습니다. 결과는 난수 수신·검증 후 안내합니다.\n\n게시글 4 — 참가 범위 안내\n\nX API로 수집한 리포스트 계정 중 공개된 확정 명단이 추첨 대상입니다. 계정당 1회 참여하며 확정 명단의 각 계정은 같은 확률입니다. 비공개 계정 등 API에서 확인할 수 없는 참여는 명단에서 빠질 수 있습니다.\n\n운영자 확인용 — 아래 내용도 공개 자료에 포함\n원문: ${TWEET_URL}\n수집 시작(UTC): ${manifest.collection_started_at}\n수집 종료(UTC): ${manifest.collection_finished_at}\n명단 확정(UTC): ${manifest.frozen_at}\n참가 규칙: ${manifest.rules}\n※ 참가 마감·명단 누락 확인 기간은 추첨 전에 별도 안내하세요. API는 특정 초의 전체 리포스트 상태를 증명하지 않습니다.\n※ 이 파일은 공지 초안입니다. 실제 게시·사전 공개 시각은 이 프로그램이 확인하지 않습니다.\n`;
}
