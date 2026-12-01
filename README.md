# RT 추첨

[이 트윗](https://x.com/gakguei_/status/2127568388637729001)을 리포스트한 계정 중 한 계정을 선택합니다.

2026년 12월 2일 00:00:00 JST에 X API 수집을 시작합니다. 수집이 끝나면 추첨하고 이 저장소에 명단과 결과를 올립니다. 계정 ID 기준으로 중복을 제거합니다.

난수는 drand quicknet 라운드 20261201입니다. 이미 공개된 과거 난수이므로 결과를 재현할 수는 있지만, 명단 확정 전 결과 선택을 막지는 못합니다. API에서 확인할 수 없는 계정은 빠질 수 있습니다.

## 결과 확인

`participants.csv`는 참가 명단, `result.txt`는 당첨 결과입니다. 검증에 필요한 값은 `manifest.json`과 `result.json`에 있습니다.

Node.js 20 이상에서 실행합니다. 아래 해시는 `commitment.txt`의 값으로 바꿉니다.

```bash
npm ci
node src/cli.mjs verify --result result.json --commitment 공개된64자리해시
```

파일 해시는 `sha256sum manifest.json`으로 확인할 수 있습니다. 명단 해시는 자정 이후 수집이 끝나면 정해집니다.
