---
source_file: "plan.md"
type: "status"
community: "Lab and Learn"
tags:
  - graphify/status
  - slice-4b
  - community/Lab_and_Learn
---

# Slice 4B: Procedural Quiz

Status: frontend done and gated. `tests/test_quiz_gate.py` passes 59 of 59 assertions (exit 0): Node unit checks plus Playwright checks on `questions.html`. All authored Slice 4B files stay under 300 lines.

## Exports
- `static/js/quiz-parser.js`: `parseStudentAnswer(raw, expectedUnit)` returns `{ ok, value, siValue, unit, errorCode }`; helpers `quiz-parser-units.js` (`parseUnitExpression`, `normalizeUnitText`, `dimEquals`) and `quiz-parser-eval.js` (`normalizeAnswer`, `evaluateMath`). Error codes: `syntax`, `unknown-unit`, `unit-mismatch`, `range`.
- `static/js/quiz-engine.js`: `createQuizEngine(seed)` returns `{ nextQuestion(filters), gradeAnswer(question, rawInput), getStats(), resetSession() }`; helpers `quiz-engine-session.js` (SplitMix64, FNV-1a, session schema) and `quiz-engine-grade.js` (tolerance and concept grading).
- `static/js/quiz-templates.js` + `quiz-templates-{util,ks3,gcse,alevel,university,concepts}.js`: 32 numeric templates and 8 concept items tagged across `ks3`, `gcse-foundation`, `gcse-higher`, `a-level`, `university`.
- `static/js/locales/en-quiz.js`: `enQuiz` (254 keys), merged in `static/js/i18n.js`; `quizSession` added to `JSON_KEYS` in `static/js/storage-keys.js`.
- `static/js/quiz-ui.js`, `static/js/quiz-ui-view.js`, `static/css/quiz.css`, `questions.html`.

## DOM and test hooks
- Frozen IDs: `#quizLevelFilter`, `#quizTopicFilter`, `#quizPrompt`, `#quizSymbolPalette`, `#quizAnswerInput`, `#quizSubmitBtn`, `#quizHintBtn`, `#quizNextBtn`, `#quizFeedback`, `#quizDerivation`, `#quizScore`, `#quizStreak`, `#equationsBtn`, `#equationsDrawer`, `#liveRegion`.
- Root hooks: `dataset.rsQuizKind`, `rsQuizTemplate`, `rsQuizLevel`, `rsQuizUnit`, `rsQuizState` (`new|invalid|wrong|correct`). URL preselect: `?level=` with `all` fallback.
- Symbol palette: `Δ`, `Isp`, `μ`, `π`, `√`, `×10^`, `°` inserted at the input cursor. Derivation panel uses `--font-math` and `.dys-table`.

## Open items
- Completed in [[Slice 4C Shell Locales and Offline v1.0.0]]: non-English locale tables, download, privacy, terms, 404 pages and the offline ZIP are shipped and gated.

#graphify/status #slice-4b
