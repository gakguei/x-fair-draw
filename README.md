# RT 추첨

[이 트윗](https://x.com/gakguei_/status/2127568388637729001)의 리포스트 이벤트 추첨 결과입니다.

당첨자는 [@exaendless](https://x.com/i/user/327813874)입니다.

2026년 12월 2일 00:00:00.160 JST부터 X API로 명단을 수집해, 중복을 제거한 277개 계정을 대상으로 추첨했습니다. X에 표시된 리포스트 수는 283개로, 수집된 계정 수와 6개 차이가 납니다.

drand quicknet의 20261201번 라운드를 사용합니다. 이미 공개된 난수라 결과를 재현할 수는 있지만, 주최자가 명단 확정 전에 결과를 골랐는지까지 증명하지는 못합니다. API에서 확인되지 않는 계정은 명단에서 빠질 수 있습니다.

## 결과 확인

`participants.csv`는 참가 명단, `result.txt`는 당첨 결과입니다. 검증에 필요한 값은 `manifest.json`과 `result.json`에 있습니다.

Node.js 20 이상에서 실행합니다. `공개된64자리해시`는 `commitment.txt`에 적힌 값으로 바꿉니다.

```bash
npm ci
node src/cli.mjs verify --result result.json --commitment 공개된64자리해시
python3 src/audit.py .
```

첫 번째 검증은 서명과 당첨자를 확인합니다. Python 3 검증은 명단 파일과 CSV를 대조하고, 추첨 계산을 별도로 반복해 같은 당첨자가 나오는지 확인합니다.

명단 해시는 `sha256sum manifest.json`으로 확인할 수 있습니다. 이 값은 자정 이후 수집이 끝난 뒤 확정됐습니다.
