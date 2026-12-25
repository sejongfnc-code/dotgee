/* 앱 목록 - 새 앱은 여기에 한 줄만 추가하면 인트로 바둑판에 자동으로 들어갑니다.
   id = img/<id>.webp 파일 이름, show:false 로 두면 목록에만 있고 바둑판에는 안 나옵니다.
   바둑판은 처음 20개(show 인 것)만 사용합니다(휴대폰 4칸 x 5줄). */
window.DOTGEE_APPS = [
  { id: "familysos",      name: "가족SOS",                 store: "live",  label: "가족SOS" },
  { id: "matgo",          name: "영선맞고 Young Sun Matgo",           store: "live",  label: "영선맞고" },
  { id: "matpoker",       name: "1대1친구와 포커 굴욕주기",         store: "ready", label: "1대1친구와\n포커 굴욕주기" },
  { id: "madenglish",     name: "섹시한 막말영어쌤",       store: "ready", label: "섹시한\n막말영어쌤" },
  { id: "camhole",        name: "카메라홀터치캡쳐",        store: "live",  label: "카메라홀\n터치캡쳐" },
  { id: "gajjacall",      name: "가짜전화",                store: "live",  label: "가짜전화" },
  { id: "todaymenu",      name: "오늘 뭐먹지",             store: "live",  label: "오늘 뭐먹지" },
  { id: "a4frame",        name: "액자 사진 만들기",       store: "live",  label: "액자 사진\n만들기" },
  { id: "photodiary",     name: "사진 한 장 일기",         store: "ready", label: "사진 한 장\n일기" },
  { id: "plantwater",     name: "물주기 알리미",           store: "ready", label: "물주기\n알리미" },
  { id: "translator",     name: "AI 공폰 통역기",          store: "live",  label: "오프라인번역기" },
  { id: "gongphonetalk",  name: "공폰톡",                  store: "live",  label: "공폰톡" },
  { id: "idphoto",        name: "증명사진 1분 완성",       store: "live",  label: "증명사진\n1분 완성" },
  { id: "alwaysmemory",   name: "24올메모리",              store: "live",  label: "24올메모리" },
  { id: "videolandscape", name: "내가 정한 앱만 가로로보기", store: "live",  label: "가로보기" },
  { id: "kolivecam",      name: "세계 지역 실시간캠",      store: "live",  label: "세계 지역\n실시간캠" },
  { id: "cctv",           name: "공폰CCTV",                store: "review", label: "공폰CCTV" },
  { id: "bikedualcam",    name: "바이크 듀얼캠",           store: "review", label: "바이크\n블랙박스" },
  { id: "easycapture",    name: "좌측캡쳐",                store: "live",  label: "좌측캡쳐" },
  { id: "timershot",      name: "타이머 스크린샷",         store: "live",  label: "스크린샷\n타이머" },
  /* 아래는 실제 앱이지만 바둑판 20칸 밖 (필요하면 show 를 지우고 위로 옮기세요) */
  { id: "phonetempbar",   name: "인터넷 속도 미터",        show: false },
  { id: "silverhome",     name: "실버폰메인화면",          show: false },
  { id: "newstyle",       name: "newstyle 키보드",         show: false },
  { id: "screenvideo",    name: "Screen Video Saver",      show: false },
  { id: "clapfind",       name: "박수 폰찾기",             store: "ready", show: false },
  { id: "snaptrim",       name: "SnapTrim",                show: false },
  { id: "quickcopy",      name: "계좌 1초 복사",           store: "ready", show: false }
];
/* 인트로에서 마지막으로 줌인할 앱 id */
window.DOTGEE_INTRO_TARGET = "camhole";
