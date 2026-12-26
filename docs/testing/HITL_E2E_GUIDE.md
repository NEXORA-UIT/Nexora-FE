# Hướng dẫn chạy kiểm thử nghiệm thu HITL toàn luồng (`FE#17`)

Bộ kiểm thử Playwright tại `tests/e2e/hitl/` kiểm chứng vòng đời Human-in-the-Loop (HITL) **trên dịch vụ thật** (không giả PASS bằng mock):

- `TC-HITL-01`: Approve `CREATE_CARD` (UI + REST + DB + `ActivityLog` `AI_PROPOSAL_APPROVED`)
- `TC-HITL-02`: Reject `CREATE_CARD` (UI + không đổi số card + `ActivityLog` `AI_PROPOSAL_REJECTED`)
- `TC-HITL-03`: Idempotency replay (`idempotentReplay: true`, chỉ 1 card & 1 `ActivityLog`)
- `TC-HITL-04`: `409 OCC_CONFLICT` (khóa `Approve`, hiện `Refresh Proposals`, DB giữ `PENDING`)
- `TC-HITL-05`: `410 PROPOSAL_EXPIRED` (TTL 24h, chuyển DB sang `EXPIRED`)
- `TC-HITL-06`: `503 AI_SERVICE_DISABLED` (Global AI Kill-Switch — **chỉ chạy khi bật cờ**, luôn khôi phục trong `finally`)
- `TC-HITL-RBAC`: Quyền âm tính (`MEMBER` read-only + `403`, `OUTSIDER` `403`/`404`)
- `TC-HITL-DEPS-409`: `409 DEPENDENCIES_UNSATISFIED` khi chuyển card phụ thuộc sang `DONE`
- `TC-HITL-SRS-PLAYBOOK`: `BoardPlaybookModal` sinh proposal SRS (`messageId`, TTL 24h) → `useAiCopilotStore` → PM duyệt
- `LIVE-LLM-01` (opt-in): Smoke test qua `/ai/chat` thật với AI service

---

## 1. Biến môi trường

| Biến | Mặc định | Ý nghĩa |
| --- | --- | --- |
| `HITL_E2E_FRONTEND_URL` | `http://localhost:5173` | URL Frontend đang chạy |
| `HITL_E2E_BACKEND_URL` | `http://localhost:3000` | URL Backend đang chạy |
| `HITL_E2E_BACKEND_DIR` | `../Backend/be` | Đường dẫn repo BE để `db-bridge.mjs` dùng lại `@prisma/client` & `bcrypt` |
| `HITL_E2E_DATABASE_URL` | *(trống)* | **Bắt buộc** — PostgreSQL **test cô lập** đã chạy `prisma migrate deploy` |
| `HITL_E2E_ALLOW_GLOBAL_KILL_SWITCH` | `0` | Đặt `1` để chạy `TC-HITL-06` (tự khôi phục trạng thái cũ trong `finally`) |
| `HITL_E2E_RUN_LIVE_LLM` | `0` | Đặt `1` để chạy `hitl-live-llm.spec.ts` với LLM thật |
| `HITL_E2E_STRICT` | `0` | Đặt `1` để FAIL ngay (thay vì SKIP) khi thiếu dịch vụ/env |
| `HITL_E2E_OUTPUT_DIR` | `test-results/hitl-e2e` | Thư mục xuất `scorecard.json`, `scorecard.md`, screenshot & trace |

> Không commit file `.env` chứa credential thật. Bộ test tự gắn prefix `hitl-<runId>` và cleanup toàn bộ dữ liệu trong `afterAll`.

---

## 2. Lệnh chạy

### Cài trình duyệt Chromium lần đầu (nếu máy chưa có)
```sh
npx playwright install chromium
```

### Kiểm tra nhanh khi chưa bật DB (chỉ xuất scorecard trung thực `SKIP`)
```sh
npm run test:e2e:hitl
```

### Chạy nghiệm thu đầy đủ (`SEEDED` + Kill-Switch trên DB test cô lập)
```sh
# PowerShell
$env:HITL_E2E_DATABASE_URL="postgresql://nexora:nexora@localhost:5432/nexora_test?schema=public"
$env:HITL_E2E_BACKEND_DIR="../Backend/be"
$env:HITL_E2E_ALLOW_GLOBAL_KILL_SWITCH="1"
$env:HITL_E2E_STRICT="1"
npm run test:e2e:hitl
```

### Chạy thêm smoke LLM thật
```sh
$env:HITL_E2E_RUN_LIVE_LLM="1"
npm run test:e2e:hitl -- tests/e2e/hitl/hitl-live-llm.spec.ts
```

### Unit tests cho helpers (`env.ts`, `scorecard.ts`)
```sh
npm test -- --run --pool=forks src/test/hitl-e2e-helpers.test.ts
```

---

## 3. Đọc bằng chứng & bàn giao bug
- **Scorecard Markdown:** `test-results/hitl-e2e/scorecard.md`
- **Scorecard JSON:** `test-results/hitl-e2e/scorecard.json`
- **HTML Report:** `playwright-report/hitl-e2e/index.html`
- **Playwright Trace / Screenshot:** `test-results/hitl-e2e/artifacts/` (mở bằng `npx playwright show-trace <path-to-trace.zip>`)
- Khi phát hiện bug ở service nào, mở issue/PR đúng repo sở hữu (`Nexora-FE`, `be`, hoặc `ai`) kèm mã `TC-HITL-*`, HTTP status/code, trace và SHA của cả 3 repo.
