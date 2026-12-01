import argparse
import csv
import hashlib
import io
import json
from pathlib import Path


def require(condition, message):
    if not condition:
        raise ValueError(message)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def audit(folder, snapshot=None):
    raw = (folder / 'manifest.json').read_bytes()
    manifest = json.loads(raw)
    encoded = json.dumps(manifest, ensure_ascii=False, sort_keys=True, separators=(',', ':'), allow_nan=False).encode('utf-8')
    require(raw == encoded, '명단 파일의 JSON 저장 형식이 다릅니다.')
    expected = (folder / 'commitment.txt').read_text().strip()
    require(digest(raw) == expected, '명단 파일의 해시가 공개된 값과 다릅니다.')
    result = json.loads((folder / 'result.json').read_bytes())
    require(result['manifest'] == manifest and result['commitment'] == expected, '결과 파일과 명단이 다릅니다.')
    require(result['protocol'] == manifest['protocol'], '추첨 규약이 다릅니다.')
    entrants = manifest['entrants']
    require(len(entrants) > 0, '참가 명단이 비어 있습니다.')
    ids = [int(row['id']) for row in entrants]
    require(ids == sorted(set(ids)), '명단의 정렬 또는 중복 제거가 올바르지 않습니다.')
    rows = list(csv.DictReader(io.StringIO((folder / 'participants.csv').read_text())))
    require(rows == entrants, 'CSV 명단과 추첨에 사용한 명단이 다릅니다.')
    beacon = result['beacon']
    require(beacon['round'] == manifest['round'], '난수 라운드가 다릅니다.')
    randomness = bytes.fromhex(beacon['randomness'])
    require(len(randomness) == 32 and digest(bytes.fromhex(beacon['signature'])) == beacon['randomness'], '서명에서 계산한 난수가 다릅니다.')
    limit = 2**256 - 2**256 % len(entrants)
    for counter in range(2**32):
        data = b'x-fair-draw/v1/winner\0' + bytes.fromhex(expected) + randomness + counter.to_bytes(4, 'big')
        sample = digest(data)
        number = int(sample, 16)
        if number < limit:
            selection = {'counter': counter, 'sample_sha256': sample, 'index': number % len(entrants)}
            break
    else:
        raise ValueError('계산 횟수 제한을 초과했습니다.')
    require(selection == result['selection'], '다시 계산한 추첨 해시 또는 인덱스가 다릅니다.')
    require(entrants[selection['index']] == result['winner'], '다시 계산한 당첨자가 다릅니다.')
    if snapshot is not None:
        require(digest(snapshot.read_bytes()) == manifest['snapshot_sha256'], '원본 API 응답의 해시가 다릅니다.')
    return result['winner']


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description='공개된 명단과 추첨 결과를 별도로 다시 계산합니다.')
    parser.add_argument('folder', type=Path, nargs='?', default=Path('.'))
    parser.add_argument('--snapshot', type=Path)
    args = parser.parse_args()
    try:
        winner = audit(args.folder, args.snapshot)
        print(f"대조 완료: 명단 해시, 난수 해시, 추첨 계산과 당첨자가 모두 일치합니다. @{winner['username']} ({winner['id']})")
        print('BLS 서명의 유효성은 Node.js verify 명령으로 별도 확인하세요.')
    except (ValueError, KeyError, TypeError, OSError) as error:
        parser.exit(1, f'검증 실패: {error}\n')
