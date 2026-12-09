# Chirami (チラ見)

ဂျပန်စာပေါ် mouse တင်ရုံနဲ့ အဓိပ္ပာယ်ပြပေးတဲ့ tool — browser ထဲမှာရော Windows app တွေထဲမှာပါ။

## Project ဖွဲ့စည်းပုံ

```
chirami/
├── packages/
│   └── core/            ← အဓိပ္ပာယ်ရှာတဲ့ အပိုင်း (extension နဲ့ desktop မျှသုံး)
│       ├── src/
│       │   ├── types.ts       Entry, DictionaryStore, LookupResult
│       │   ├── normalize.ts   半角→全角, カタカナ→ひらがな
│       │   ├── deinflect.ts   食べてた → 食べる (rule table)
│       │   ├── dictionary.ts  MemoryDictionary (in-memory index)
│       │   └── lookup.ts      longest match + deinflect + POS စစ်ခြင်း
│       └── test/              Vitest tests (47 ခု)
├── apps/
│   ├── extension/       ← Chrome/Edge extension
│   └── desktop/         ← Windows app (Tauri)
├── scripts/
│   ├── download-jmdict.ts   JMdict_e.gz ကို EDRDG ကနေ download
│   ├── build-jmdict.ts      XML → data/jmdict-en.json
│   └── try.ts               command line ကနေ စမ်းရှာခြင်း
└── data/                ← download/ပြောင်းထားတဲ့ အဘိဓာန် (git ထဲ မထည့်)
```

## စတင်အသုံးပြုနည်း (Windows)

Node.js 20 နဲ့ အထက် လိုပါတယ်။

```bash
npm install            # package တွေ ထည့်
npm test               # test တွေ run (47 ခု pass ဖြစ်ရမယ်)

npm run data:download  # JMdict_e.gz (~10MB) ကို data/raw/ ထဲ download
npm run data:build     # data/jmdict-en.json အဖြစ် ပြောင်း

npm run try -- 食べてた
npm run try -- "日本語を勉強しています"
```

`npm run try` ရဲ့ ရလဒ်ပုံစံ —

```
▸ 食べてた  →  食べる、喰べる 【たべる】
  (te-form < te-iru (colloquial) < past)
  1. [v1, vt] to eat
```

## Browser extension (Chrome / Edge)

```bash
npm run ext:build      # apps/extension/dist/ ထဲမှာ build လုပ်
npm run ext:watch      # ပြင်တိုင်း အလိုအလျောက် build
```

**Chrome ထဲ ထည့်နည်း**
1. `chrome://extensions` (Edge ဆိုရင် `edge://extensions`) ကိုဖွင့်ပါ
2. ညာဘက်အပေါ်က **Developer mode** ကို ဖွင့်ပါ
3. **Load unpacked** ကိုနှိပ်ပြီး `apps\extension\dist` folder ကို ရွေးပါ
4. ပထမဆုံးအကြိမ်မှာ icon ပေါ်က badge (0% → 100%) ပြီးတဲ့အထိ (စက္ကန့် ၃၀ လောက်) စောင့်ပါ။ အဘိဓာန်ကို IndexedDB ထဲ ထည့်နေတာပါ
5. ဂျပန်စာပေါ် mouse တင်ကြည့်ပါ

**သုံးပုံ**
- ဂျပန်စာပေါ် mouse တင်ရုံနဲ့ popup ပေါ်ပြီး ရှာတွေ့တဲ့ စကားလုံးကို အဝါရောင်နဲ့ highlight လုပ်ပေးပါတယ်
- **Alt + C** (ဒါမှမဟုတ် toolbar icon ကိုနှိပ်) — ဖွင့်/ပိတ်။ ပိတ်ထားရင် icon ပေါ်မှာ `OFF` ပြပါတယ်
- **Esc** — popup ပိတ်
- 10ten က Alt+R ကို သုံးလို့ Chirami က Alt+C ကို သုံးထားပါတယ်။ Key ပြောင်းချင်ရင် `chrome://extensions/shortcuts` မှာ ပြောင်းပါ

**Code ပြင်ပြီးရင်** — `npm run ext:build` ပြီးနောက် `chrome://extensions` မှာ Chirami ရဲ့ ↻ (reload) ကိုနှိပ်ပြီး tab ကို refresh လုပ်ပါ

| ဖိုင် | တာဝန် |
|---|---|
| `src/content.ts` | Mouse အောက်က စာကိုရှာ၊ highlight လုပ်၊ popup ပြ |
| `src/popup.ts` | Popup UI (Shadow DOM) |
| `src/background.ts` | IndexedDB အဘိဓာန် + lookup + on/off |
| `build.mjs` | esbuild နဲ့ `dist/` ထုတ် |

## Windows desktop app

Browser မဟုတ်တဲ့ app (Word, Notepad, Outlook, PDF reader…) တွေထဲက ဂျပန်စာပေါ် mouse ကို ခဏ (0.25 စက္ကန့်) ငြိမ်ထားရင် popup ပေါ်လာပါတယ်။ Browser တွေကို extension က တာဝန်ယူလို့ desktop app က ကျော်သွားပါတယ်။

**Build လုပ်နည်း — GitHub Actions** (စက်ပေါ်မှာ Rust မလို)
1. GitHub ကို push လုပ်ရင် `.github/workflows/desktop.yml` က Windows server ပေါ်မှာ build လုပ်ပါတယ်
2. GitHub repo → **Actions** → နောက်ဆုံး run → **Artifacts** → `chirami-windows` ကို download လုပ်ပါ
3. ထဲက `Chirami_x.x.x_x64-setup.exe` ကို run ပြီး install လုပ်ပါ

**စက်ပေါ်မှာ build လုပ်ချင်ရင်** — Rust နဲ့ Visual Studio C++ Build Tools ထည့်ပြီး `npm run desktop:build`

**သုံးပုံ** — Task bar ညာဘက်အောက်က Chirami icon ကို နှိပ်ရင် **ON/OFF** နဲ့ **Quit** ပါပါတယ်

| ဖိုင် | တာဝန် |
|---|---|
| `src-tauri/src/hover.rs` | Mouse စောင့်ကြည့်ခြင်း၊ UI Automation နဲ့ စာဖတ်ခြင်း၊ popup နေရာချခြင်း |
| `src-tauri/src/main.rs` | Tray icon၊ command များ |
| `src/main.ts` | IndexedDB အဘိဓာန် + lookup + popup UI |

## အလုပ်လုပ်ပုံ

1. **leadingJapanese** — cursor နောက်က ဂျပန်စာလုံး အများဆုံး ၁၆ လုံးကို ယူ (半角 ကို 全角 ပြောင်း)
2. **lookup** — အရှည်ဆုံး substring ကနေ စပြီး တစ်လုံးချင်း တိုသွားအောင် စမ်းရှာ
3. **deinflect** — substring တစ်ခုချင်းကို ဖြစ်နိုင်တဲ့ dictionary form တွေအဖြစ် ပြောင်း
4. **entryMatchesType** — JMdict ရဲ့ part-of-speech (v1, v5k, adj-i…) နဲ့ မကိုက်တဲ့ candidate (ဥပမာ 書か+ない → 書かる) ကို ပယ်

## Deinflect rule အသစ်ထည့်နည်း

`packages/core/src/deinflect.ts` ထဲမှာ —

```ts
rule('ちゃった', 'て', TaForm, TeForm, 'te-shimau past');
//     ↑ ပြောင်းထားတဲ့ပုံ  ↑ မူရင်း  ↑ လက်ရှိ type  ↑ ပြောင်းပြီး type
```

ပြီးရင် `test/lookup.test.ts` ထဲ test case ထည့်ပြီး `npm test` နဲ့ စစ်ပါ။

## နောက်အဆင့်များ

- [x] `apps/extension` — Chrome/Edge extension (MV3) + IndexedDB store
- [x] `apps/desktop` — Tauri tray app + Windows UI Automation hover (v0.1)
- [ ] Popup မှာ မြန်မာဘာသာ အဓိပ္ပာယ်
- [ ] OCR fallback (Windows.Media.Ocr)
- [ ] App အလိုက် ပိတ်တဲ့ setting

## License / Credit

- Code: MIT
- အဘိဓာန် data: [JMdict](https://www.edrdg.org/jmdict/j_jmdict.html) —
  © Electronic Dictionary Research and Development Group,
  [CC BY-SA 4.0](https://www.edrdg.org/edrdg/licence.html) အရ သုံးထားပါတယ်။
  App ထုတ်ဝေရင် ဒီ credit ကို app ထဲမှာ ပြရပါမယ်။
