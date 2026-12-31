# AWS 자격증 퀴즈

AWS Certified Developer – Associate(**DVA-C03**)와 AWS Certified Solutions Architect – Associate(**SAA-C03**)를 하루 10문제로 준비하는 학습 사이트입니다.

**바로 쓰기: <https://iforcu.github.io/aws-cert-quiz/>**

설치와 로그인이 없고, 학습 기록은 쓰는 브라우저에만 저장됩니다.

> Amazon Web Services와 관계없는 비공식 사이트입니다. 실제 시험 문제나 덤프를 싣지 않습니다.

## 무엇을 할 수 있나요

| | DVA-C03 | SAA-C03 |
| :--- | ---: | ---: |
| 시험형 문제 | 470개 | 459개 |
| 개념 | 141개 | 159개 |
| 모의고사 | 65문제, 130분 | 65문제, 130분 |

- **오늘의 10문제**: 시험형 문제와 개념 문제를 섞어 냅니다. 틀린 개념은 그 자리에서 다른 문제로 다시 묻고, 1·3·7·14·30일 간격으로 복습합니다.
- **진단 평가**: 과제마다 두 문제씩 풀어, 이미 아는 개념은 건너뜁니다.
- **모의고사**: 공식 영역 비중대로 65문제를 냅니다. 매일 푸는 문제와 겹치지 않게 시험마다 130문제를 따로 떼어 두었습니다. AWS가 환산식을 공개하지 않으므로 점수 대신 정답률을 보여 줍니다.
- **한국어와 영어**: 문제마다 단추 하나로 바꿔 봅니다.
- **보기별 해설**: 정답인 이유와 오답인 이유를 보기마다 설명합니다.
- **기록**: 약한 개념, 자주 헷갈리는 짝, 확신도별 정답률을 보여 줍니다. 파일로 내보내 다른 기기로 옮길 수 있습니다.

## 정답을 얼마나 믿을 수 있나요

문제 원본과 번역, 정답 검토에 모두 AI를 썼고, 사람이 전체를 확인하지는 않았습니다. 확인한 범위는 다음과 같습니다(2026년 12월 31일 기준).

- 번역하면서 문제를 다시 풀어 원본 정답과 비교했습니다.
- 해설에 나오는 수치와 지원 여부를 AWS 공식 문서와 대조했습니다. 달라진 내용은 고치고, 문제 화면에 이유와 근거 문서를 표시했습니다.
- AWS가 신규 제공을 중단한 서비스가 정답인 문제는 내지 않습니다.

이상한 문제는 해설 아래의 **오류 신고**로 알려 주세요. 최종 기준은 언제나 [AWS 공식 문서](https://docs.aws.amazon.com/)입니다.

## 문제 출처와 라이선스

| 출처 | 시험 | 문제 | 라이선스 |
| :--- | :--- | ---: | :--- |
| [zghanw/aws-developer-associate](https://github.com/zghanw/aws-developer-associate) | DVA-C03 | 200 | MIT |
| [Leonardo062908/simulado_aws_developer](https://github.com/Leonardo062908/simulado_aws_developer) | DVA-C03 | 240 | MIT |
| [quizmill/packs-aws](https://github.com/quizmill/packs-aws) `aws-dva` | DVA-C03 | 30 | MIT |
| [zghanw/aws-solutions-architect-associate](https://github.com/zghanw/aws-solutions-architect-associate) | SAA-C03 | 200 | MIT |
| [quizmill/packs-aws](https://github.com/quizmill/packs-aws) `aws-saa` | SAA-C03 | 260 | MIT |

- 이 저장소의 [MIT 라이선스](LICENSE)는 **직접 만든 부분**(프로그램, 개념 글, 비교표)에만 적용됩니다.
- 문제와 그 번역은 원본의 MIT 라이선스를 따릅니다. 다시 쓸 때는 원저자의 저작권 표시와 라이선스를 함께 남겨 주세요.
- Leonardo062908의 문제는 원문이 포르투갈어입니다. 영어와 한국어 모두 이 저장소에서 번역했습니다. 나머지 문제의 영어는 원문입니다.
- 글꼴은 [Pretendard](https://github.com/orioncactus/pretendard)(SIL OFL 1.1)를 줄여 이름을 바꾼 것입니다.
- 폴더별 적용 범위와 바꾼 점은 [THIRD_PARTY.md](THIRD_PARTY.md)에 있습니다.

## 직접 고치기

Node.js 22 이상만 있으면 됩니다. 설치할 패키지는 없습니다.

```bash
node tools/build.mjs              # 검사하고 docs/data를 만듭니다. 문제가 하나라도 있으면 멈춥니다
node tools/serve.mjs              # http://127.0.0.1:8080/aws-cert-quiz/ 에서 확인합니다
node --test tests/*.test.mjs      # 채점, 출제, 저장을 검사하고 120일 학습을 모의 실행합니다
node tests/browser.mjs            # 설치된 Chrome으로 화면 흐름을 검사합니다
```

| 폴더 | 내용 |
| :--- | :--- |
| `content/sources/` | 가져온 문제 원본과 라이선스, 고정한 커밋 번호 |
| `content/dva/`, `content/saa/` | 출처별 번역과 해설 |
| `content/concepts/` | 개념 글, 비교표, 연결 문제. 목록은 `outline.tsv` |
| `tools/` | 원본 가져오기, 검사, 빌드, 로컬 서버 |
| `docs/` | 배포되는 사이트. `docs/data/`는 빌드 결과이므로 직접 고치지 않습니다 |

**번역이나 해설을 고칠 때**는 `content/<시험>/<출처>/`의 JSON을 고치고 빌드합니다. `o`(보기), `why`(해설), `oc`(보기와 이어지는 개념)는 원본의 보기 순서를 따릅니다. 원문이 영어가 아닌 출처는 `en`에 영어 번역이 있고, 빌드는 한국어를 이 영어와 대조합니다.

**정답이나 사실이 원본과 달라질 때**는 같은 폴더의 `overrides.json`에 적습니다. 이유와 근거 문서가 없으면 빌드가 멈춥니다.

```json
{
  "qs-easy-d3-19": {
    "reason": "무엇이 왜 달라졌는지",
    "url": "https://docs.aws.amazon.com/...",
    "why": { "2": "고친 해설" }
  }
}
```

정답을 바꾸려면 `"a": [번호]`를, 출제하지 않으려면 `"off": 1`을 씁니다. 번호는 0부터 셉니다.

**글꼴을 바꿀 때**만 Python 도구가 필요합니다. 방법은 `tools/font.py` 첫머리에 있습니다. 새로 쓴 글자가 글꼴에 없으면 기기의 한글 글꼴로 보입니다.

**원본을 새로 가져올 때**는 `content/sources/sources.json`의 커밋을 바꾸고 `node tools/fetch.mjs --force`를 실행합니다. 원문이 바뀐 문제는 빌드가 알려 줍니다.
