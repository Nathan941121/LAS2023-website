# LAS2023 Official Website

정적 HTML/CSS/JavaScript 기반의 LAS2023 공식 홈페이지 초안입니다.

## 실행 방법
1. VS Code에서 이 폴더를 엽니다.
2. `index.html`을 우클릭합니다.
3. `Open with Live Server`를 실행합니다.

## 이미지 교체 안내

아래 경로는 저장소 루트 기준입니다. `pages/` 안의 HTML에서는 `../images/`로 시작합니다. 표시용 파일의 이름과 확장자가 같으면 기존 경로를 그대로 사용합니다. 이름을 바꿀 때는 대소문자까지 맞춰 해당 페이지의 `src`와 확대용 `href`를 확인하세요.

### Cinema 월별 상영 포스터

`pages/cinema.html`은 한국 시간 기준으로 이번 달과 다음 달에 해당하는 포스터만 표시합니다. **`this-month.jpg`만 교체하면 2027년 1월 확대 이미지에만 반영됩니다.** 표시용 WebP와 확대용 원본은 별도 파일입니다.

| `data-cinema-month` | 화면 표시 (`img src`) | 확대 보기 (`a href`) |
| --- | --- | --- |
| `2026-12` | `images/cinema/2026-12.webp` | `images/cinema/2026-12.png` |
| `2027-01` | `images/cinema/2027-01.webp` | `images/cinema/this-month.jpg` |

1. 새 달의 원본과 WebP를 `images/cinema/`에 저장합니다. 예를 들어 2027년 2월에는 `2027-02.png`와 `2027-02.webp`를 사용합니다.
2. `pages/cinema.html`에서 지난달의 `article.cinema-main-poster`를 새 달에 맞게 갱신하거나 기존 항목을 복사합니다. 이번 달 항목을 먼저 두고 `data-cinema-slide`를 0부터 순서대로 지정합니다.
3. 해당 항목의 `data-cinema-month`를 `YYYY-MM` 형식으로 지정하고 `img src`, `alt`, `a href`를 같은 달에 맞춥니다. 기존 클래스와 버튼을 유지하면 스크립트가 월별 라벨과 버튼 표시를 조정합니다.
4. 슬라이더에서 각 포스터를 클릭해 화면과 확대 원본의 상영 일정이 일치하는지 확인합니다. 해당 월의 항목이 하나도 없으면 준비 중 안내가 표시됩니다.

### 페이지별 이미지 경로

| 위치 | 화면에 표시되는 파일 | 교체 시 참고 |
| --- | --- | --- |
| 홈 대표 사진 | `images/home/hero.jpg` | `index.html` 상단 |
| 홈 공간 소개 | `images/about/about-main.jpg` | `index.html`의 About 영역 |
| 홈 Cinema 소개 | `images/cinema/cinema-room.jpg` | 월별 포스터와 별개 |
| About 갤러리 | `images/about/gallery-01.jpg` ~ `images/about/gallery-05.jpg` | `pages/about.html`에 등록된 5장만 표시 |
| Event | `images/event/`의 `event-01.jpg`, `event-02.jpg`, `event-03.png`, `event-04.png`, `event-05.webp`, `event-06.webp` | `pages/event.html`에 최신 행사부터 배치 |
| Menu 및 확대 보기 | `images/menu/menu-board.webp` | `pages/menu.html`과 `pages/menu-view.html`이 같은 파일 사용 |
| System | `images/system/collection.webp` | `pages/system.html`의 오디오 시스템 사진 |

새 행사는 `pages/event.html`의 `.event-slider-window` 맨 앞에 `article.event-card`를 추가합니다. 제목, 행사 정보, 이미지 경로와 대체 텍스트를 갱신하고 첫 카드에만 `is-active`를 둡니다.

### WebP 생성과 검수

원본 PNG·JPG는 보관하고, 원본을 변경하면 해당 WebP도 다시 생성합니다. 아래는 저장소 루트에서 `cwebp`로 변환하는 예시입니다. 실행하면 지정한 WebP를 덮어씁니다.

```sh
# 메뉴판은 작은 글씨를 보존하기 위해 무손실로 변환
cwebp -lossless -m 6 images/menu/menu-board.png -o images/menu/menu-board.webp

# 행사 포스터와 시스템 사진은 원본 해상도를 유지
cwebp -q 93 -sharp_yuv images/event/event-06.png -o images/event/event-06.webp
cwebp -q 93 -sharp_yuv images/system/collection.png -o images/system/collection.webp
```

영화 포스터도 원본 해상도로 변환하고 작은 글씨를 원본과 비교하세요. 배포 전에는 PC와 모바일에서 이미지, 슬라이더, 확대 링크를 확인하고 `git status`로 새 원본과 WebP가 모두 포함되는지 확인하세요.

## 컬렉션 데이터 수정
`data/collection.json` 파일에 항목을 추가하면 Collection 페이지 검색 결과에 반영됩니다.

## 주요 파일
- `index.html` : 메인 페이지
- `css/style.css` : 전체 디자인
- `js/script.js` : 컬렉션 검색 기능
- `pages/` : 하위 페이지
- `images/` : 홈페이지 이미지
- `data/collection.json` : 컬렉션 샘플 데이터
