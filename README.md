# THE PATH

정치 · 국제 · 사회 · 예술 — 생각의 길을 내는 칼럼 매거진.

기존 THE PATH의 화면과 편집 기능을 유지한 GitHub Pages 프로젝트입니다.

- 배포 주소: https://leeandlee0713.github.io/thepath/
- 저장소: https://github.com/leeandlee0713/thepath
- 자동 배포: https://github.com/leeandlee0713/thepath/actions/workflows/deploy.yml

## 기능과 저장 방식

이미지 업로드·크롭·흑백 표시, 문단·소제목·인용·이미지 블록 편집, 자동 임시저장, 미리보기, 발행·수정·삭제, 카테고리·필진·본문 검색 기능을 제공합니다.

글과 이미지는 **각 방문자의 브라우저 localStorage에만 저장**됩니다. 편집기의 ‘발행하기’는 해당 브라우저의 목록에 글을 표시합니다. 다른 방문자나 기기로 글이 자동 전달되지는 않습니다. GitHub 저장소에는 웹사이트 코드만 올라가며, 개인이 작성한 글·이미지·임시저장 데이터는 업로드되지 않습니다. 기존 사이트와 새 주소의 브라우저 저장소도 서로 다릅니다.

현재는 원본과 같은 개인 편집 앱입니다. 모든 방문자에게 같은 칼럼을 보여주는 공동 매거진으로 운영하려면 별도의 콘텐츠 배포 방식이나 데이터베이스·관리자 인증이 필요합니다. 브라우저 데이터를 삭제하면 글도 삭제되므로 중요한 원고는 별도로 보관하세요.

## 코드 수정과 자동 배포

`index.html`에 HTML, CSS, JavaScript가 들어 있습니다. 파일을 수정해 `main`에 push하면 GitHub Actions가 검사·빌드한 뒤 Pages에 배포합니다. Actions의 **Run workflow**로 수동 배포할 수도 있습니다.

처음 설정할 때는 저장소의 **Settings → Pages → Build and deployment → Source**를 **GitHub Actions**로 지정합니다.

Node.js 22 이상에서 실행합니다. 외부 npm 패키지를 설치할 필요가 없습니다.

```sh
npm run check
npm run build
```

빌드 결과는 `dist/`에 생성됩니다. Python 3가 있으면 `npm run dev`로 로컬 서버를 실행할 수 있습니다.

모든 화면은 `#/category/politics`, `#/write` 같은 해시 경로를 사용하므로 GitHub Pages의 `/thepath/` 하위 주소에서 새로고침과 직접 접근이 가능합니다. 글꼴은 Google Fonts에서 불러오고, 연결이 되지 않으면 시스템 글꼴을 사용합니다.

## 이전 기록

- 원본: https://the-path-editorial-magazine.wndguq2934.chatgpt.site
- 원본 소스 커밋: `2d240839d7da6a98386ea3d58be538121569ae44`
- 원본 `dist/index.html`을 변경 없이 저장소 루트의 `index.html`로 가져왔습니다.
- Sites의 배포 식별자와 접근 자격 정보는 포함하지 않습니다.
- 원본 사이트의 데이터와 배포 설정은 변경하지 않습니다.
