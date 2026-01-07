# P2P Lending UI

Giao diện điều phối ví và khoản vay ngang hàng (P2P) phục vụ đội ngũ vận hành. Ứng dụng tập trung vào việc tương tác thông qua smart contract để cho vay đảm bảo an toàn khi vay P2P và giúp rút ngắn thời gian thao tác thủ công. Các API ví nội bộ thông qua một bảng điều khiển duy nhất.

## Tổng quan kiến trúc

- **Frontend tĩnh**: Ứng dụng chạy trên bất kỳ máy chủ web tĩnh nào (hoặc mở trực tiếp bằng trình duyệt).
- **API trung gian**: Cung cấp các endpoint sử dụng công nghệ Blockchain có chức năng tạo ví, nhập ví và chuyển tiếp lệnh thực thi contract, minh bạch vay mượn.
- **Smart contract cho vay**: địa chỉ mặc định `0xc8ee1742a2f7b99556e779b5e3ad634b95f74e2b`; mọi giao dịch (create/fund/repay/get) được encode calldata thủ công.

```
Frontend (HTML/CSS/JS)
   │
   ├─ REST API nội bộ (wallet + execute contract)
   │      └─ Kết nối tới smart contract Ethereum (Loan Contract)
   └─ Người vận hành thực hiện thao tác qua UI
```

## Chức năng chính

- **Quản lý ví**
  - Tạo ví mới với nhãn nội bộ.
  - Nhập ví bằng private key.
  - Hiển thị danh sách ví đã thêm và đồng bộ với mọi dropdown lựa chọn ví.
- **Tạo yêu cầu vay**: chọn ví gửi yêu cầu, nhập số tiền (wei), lãi suất và thời hạn (tháng) được chuyển đổi sang giây.
- **Cho vay (fund)**: chọn ví cho vay, nhập ID khoản vay và giá trị tài trợ (wei).
- **Hoàn trả khoản vay**: chọn ví người vay, nhập ID và tổng tiền (gốc + lãi) theo wei.
- **Tra cứu khoản vay cụ thể**: gọi hàm `getLoanDetails` để xem chi tiết (borrower, lender, amount, interest, dueDate, duration, state).
- **Bảng thông tin khoản vay**: tải toàn bộ danh sách khoản vay (qua `getAllLoans`), hỗ trợ lọc theo trạng thái (Khởi tạo/Đã tài trợ/Hoàn tất/Quá hạn) và hiển thị dạng bảng.
- **Kiểm tra sức khoẻ node**: nút "Ping API" thử gọi `/wallets` để xác nhận backend hoạt động.

## Luồng thao tác đề xuất

1. **Khởi động**: Bấm _Ping API_ đảm bảo backend đang chạy → trạng thái chuyển sang "Hoạt động".
2. **Thiết lập ví**: Tạo hoặc nhập ví và kiểm chứng trong panel "Danh sách ví".
3. **Tạo yêu cầu vay**: Điền form "Tạo yêu cầu vay", hệ thống encode calldata và gửi tới endpoint execute.
4. **Cho vay**: Ở panel "Cho vay", chọn ví lender, nhập `loan_id` và giá trị → nhận phản hồi "Thành công !!" khi hoàn tất.
5. **Hoàn trả**: Panel "Hoàn trả" cho phép borrower thanh toán.
6. **Theo dõi**: Panel "Thông tin khoản vay" tải dữ liệu, cho phép lọc nhanh và xem rút gọn địa chỉ ví.

## Thiết lập & chạy

1. **Chuẩn bị backend**: đảm bảo API server (Flask/FastAPI/Node...) tại `http://127.0.0.1:5000/api` cung cấp các endpoint trong bảng dưới.
2. **Khởi chạy giao diện**:
   - Lựa chọn 1: Mở `index.html` trực tiếp bằng trình duyệt hỗ trợ module script.
   - Lựa chọn 2: Chạy máy chủ tĩnh, ví dụ `npx serve .` hoặc `python -m http.server` rồi truy cập `http://localhost:8000`.
3. **Cấu hình tuỳ chọn**:
   - Nếu API chạy ở host khác, sửa hằng `API_BASE` trong `scripts/app.js`.
   - Nếu contract thay đổi, cập nhật `LOAN_CONTRACT_ADDRESS` và ABI tương ứng.

## Cấu trúc thư mục

```
P2PLending/
├─ index.html          # Layout ứng dụng + các panel chức năng
├─ styles/
│   └─ main.css        # Thiết kế tối, typography Space Grotesk
└─ scripts/
    └─ app.js          # Logic giao diện, gọi API, encode calldata
```

## REST API & giao tiếp contract

| Nhóm     | HTTP | Endpoint                       | Payload chính                  | Mô tả                                               |
| -------- | ---- | ------------------------------ | ------------------------------ | --------------------------------------------------- |
| Ví       | POST | `/generate-wallet`             | `{ "name" }`                   | Tạo ví mới, trả về địa chỉ + số dư.                 |
| Ví       | GET  | `/wallets`                     | –                              | Ping sức khoẻ + lấy danh sách ví phía server.       |
| Ví       | POST | `/import-wallet`               | `{ "private_key" }`            | Nhập ví hiện có.                                    |
| Contract | POST | `/contracts/{address}/execute` | `{ caller, inputData, value }` | Forward bất kỳ calldata tới smart contract cho vay. |

`app.js` tự encode calldata cho các hàm:

- `createLoanRequest(uint256 amount, uint256 interestRate, uint256 termMonths)`
- `fundLoan(uint256 loanId)` _(payable)_
- `repayLoan(uint256 loanId)` _(payable)_
- `getLoanDetails(uint256 loanId)` _(view)_
- `getAllLoans()` _(view)_, decode kết quả bằng `ethers.utils.AbiCoder` với chữ ký tuple `LoanStructTupleSignature`.

## Trải nghiệm người dùng & UI

- Sidebar cố định với thương hiệu, menu panel và thẻ trạng thái node.
- Workspace dạng panel độc lập; mỗi panel chứa form + `pre.response` để in JSON/text.
- Bảng khoản vay hỗ trợ trạng thái rút gọn địa chỉ (`0x1234...abcd`) và empty state mô tả.
- Motion: phần tử spark/pulse và dot blink tạo cảm giác realtime.

## Lộ trình mở rộng gợi ý

1. **Ủy quyền quyền truy cập**: thêm xác thực JWT/API key trước khi gọi backend.
2. **Chuẩn hoá thông báo lỗi**: hiển thị toast thay vì `pre` khi lỗi 4xx/5xx.
3. **Tự động đồng bộ ví**: định kỳ gọi `/wallets` để cập nhật trackedWallets.
4. **Biểu đồ & số liệu**: tổng quan dư nợ, lãi suất trung bình, trạng thái khoản vay.
5. **I18n**: tách text tĩnh khỏi DOM để hỗ trợ đa ngôn ngữ.

---

Liên hệ đội phát triển nếu cần thêm tài liệu về smart contract hoặc backend API nội bộ.
