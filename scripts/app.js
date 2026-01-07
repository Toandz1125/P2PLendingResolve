const API_BASE = "http://127.0.0.1:5000/api";
const LOAN_CONTRACT_ADDRESS = "0xc8ee1742a2f7b99556e779b5e3ad634b95f74e2b";

const endpoints = {
  generateWallet: `${API_BASE}/generate-wallet`,
  listWallets: `${API_BASE}/wallets`,
  importWallet: `${API_BASE}/import-wallet`,
  executeLoanContract: `${API_BASE}/contracts/${LOAN_CONTRACT_ADDRESS}/execute`,
};

const LoanContractABI = [
  {
    type: "function",
    name: "createLoanRequest",
    stateMutability: "nonpayable",
    inputs: [
      { name: "amount", type: "uint256" },
      { name: "interestRate", type: "uint256" },
      { name: "termMonths", type: "uint256" },
    ],
  },
  {
    type: "function",
    name: "fundLoan",
    stateMutability: "payable",
    inputs: [{ name: "loanId", type: "uint256" }],
  },
  {
    type: "function",
    name: "repayLoan",
    stateMutability: "payable",
    inputs: [{ name: "loanId", type: "uint256" }],
  },
  {
    type: "function",
    name: "getLoanDetails",
    stateMutability: "view",
    inputs: [{ name: "loanId", type: "uint256" }],
    outputs: [
      {
        name: "loan",
        type: "tuple",
        components: [
          { name: "loanId", type: "uint256" },
          { name: "borrower", type: "address" },
          { name: "lender", type: "address" },
          { name: "amount", type: "uint256" },
          { name: "interest", type: "uint256" },
          { name: "dueDate", type: "uint256" },
          { name: "duration", type: "uint256" },
          { name: "state", type: "uint256" },
        ],
      },
    ],
  },
  {
    type: "function",
    name: "getAllLoans",
    stateMutability: "view",
    inputs: [],
  },
];

const LoanStructTupleSignature =
  "tuple(uint256 loanId,address borrower,address lender,uint256 amount,uint256 interest,uint256 dueDate,uint256 duration,uint256 state)[]";

class ABIEncoder {
  static getFunctionSelector(functionSignature) {
    if (typeof window === "undefined" || typeof window.ethers === "undefined" || !window.ethers.utils) {
      throw new Error("ethers.js chưa được khởi tạo. Vui lòng tải lại trang.");
    }

    const hash = window.ethers.utils.keccak256(window.ethers.utils.toUtf8Bytes(functionSignature));
    return hash.slice(0, 10);
  }

  static encodeFunctionCall(abi, functionName, params) {
    const func = abi.find((item) => item.type === "function" && item.name === functionName);
    if (!func) {
      throw new Error(`Function ${functionName} không tồn tại trong ABI.`);
    }

    const paramTypes = func.inputs.map((input) => input.type).join(",");
    const signature = `${functionName}(${paramTypes})`;
    const selector = this.getFunctionSelector(signature);
    const encodedParams = this.encodeParameters(func.inputs, params);
    return selector + encodedParams;
  }

  static encodeParameters(inputs, params) {
    if (inputs.length !== params.length) {
      throw new Error(`Sai số lượng tham số. Cần ${inputs.length} nhưng nhận ${params.length}.`);
    }

    return inputs
      .map((input, index) => this.encodeParameter(input.type, params[index]))
      .join("");
  }

  static encodeParameter(type, value) {
    if (type.startsWith("uint") || type.startsWith("int")) {
      return BigInt(value).toString(16).padStart(64, "0");
    }

    if (type === "address") {
      const normalized = value.toString().toLowerCase();
      const stripped = normalized.startsWith("0x") ? normalized.slice(2) : normalized;
      return stripped.padStart(64, "0");
    }

    if (type === "bool") {
      return (value ? 1 : 0).toString(16).padStart(64, "0");
    }

    if (type === "string" || type === "bytes") {
      const hex = Array.from(value)
        .map((char) => char.charCodeAt(0).toString(16).padStart(2, "0"))
        .join("");
      const length = value.length.toString(16).padStart(64, "0");
      return length + hex.padEnd(64, "0");
    }

    const fallback = value.toString(16);
    return fallback.padStart(64, "0");
  }

  static decodeReturnData(outputs, data) {
    if (!data || data === "0x" || !outputs || outputs.length === 0) {
      return null;
    }

    const hex = data.startsWith("0x") ? data.substring(2) : data;
    const results = [];
    let offset = 0;

    for (const output of outputs) {
      const chunkLength = this.getTypeHexLength(output);
      const chunk = hex.substring(offset, offset + chunkLength);
      const decoded = this.decodeParameter(output, chunk);
      results.push(decoded);
      offset += chunkLength;
    }

    return results.length === 1 ? results[0] : results;
  }

  static decodeParameter(param, hex) {
    const type = typeof param === "string" ? param : param.type;
    const components = typeof param === "string" ? null : param.components;

    if (type === "tuple" && Array.isArray(components)) {
      let cursor = 0;
      const tupleResult = {};
      components.forEach((component, index) => {
        const componentLength = this.getTypeHexLength(component);
        const componentHex = hex.substring(cursor, cursor + componentLength);
        const key = component.name && component.name.length > 0 ? component.name : `field_${index}`;
        tupleResult[key] = this.decodeParameter(component, componentHex);
        cursor += componentLength;
      });
      return tupleResult;
    }

    const chunk = hex.substring(0, 64);
    if (type.startsWith("uint") || type.startsWith("int")) {
      return BigInt(`0x${chunk}`).toString();
    }
    if (type === "address") {
      return `0x${chunk.substring(24)}`;
    }
    if (type === "bool") {
      return BigInt(`0x${chunk}`) !== 0n;
    }

    return chunk;
  }

  static getTypeHexLength(param) {
    const type = typeof param === "string" ? param : param.type;
    const components = typeof param === "string" ? null : param.components;

    if (type === "tuple" && Array.isArray(components)) {
      return components.reduce((sum, component) => sum + this.getTypeHexLength(component), 0);
    }

    return 64;
  }
}

function buildLoanCalldata(functionName, args = []) {
  const encoded = ABIEncoder.encodeFunctionCall(LoanContractABI, functionName, args);
  return encoded.startsWith("0x") ? encoded : `0x${encoded}`;
}

const navButtons = document.querySelectorAll(".nav-btn");
const panels = document.querySelectorAll(".panel");
const nodeStatus = document.getElementById("nodeStatus");
const pingNodeBtn = document.getElementById("pingNode");

const walletForm = document.getElementById("walletForm");
const walletResult = document.getElementById("walletResult");
const walletList = document.getElementById("walletList");
const importWalletForm = document.getElementById("importWalletForm");
const importWalletResult = document.getElementById("importWalletResult");
const walletSelects = document.querySelectorAll("[data-wallet-select]");
const trackedWallets = [];

renderWallets(trackedWallets);
refreshWalletSelects();

const loanRequestForm = document.getElementById("loanRequestForm");
const loanRequestResult = document.getElementById("loanRequestResult");

const fundLoanForm = document.getElementById("fundLoanForm");
const fundResult = document.getElementById("fundResult");

const repayLoanForm = document.getElementById("repayLoanForm");
const repayResult = document.getElementById("repayResult");

const loanDetailForm = document.getElementById("loanDetailForm");
const loanDetailResult = document.getElementById("loanDetailResult");
const loanInfoTableBody = document.getElementById("loanInfoTableBody");
const loanInfoEmptyState = document.getElementById("loanInfoEmpty");
const loanInfoError = document.getElementById("loanInfoError");
const refreshLoanInfoBtn = document.getElementById("refreshLoanInfo");
const loanStatusFilter = document.getElementById("loanStatusFilter");
const defaultLoanInfoEmptyCopy = loanInfoEmptyState?.textContent || "Chưa có dữ liệu khoản vay.";
let loanInfoHasLoaded = false;
let cachedLoanInfo = [];

function setActivePanel(targetId) {
  panels.forEach((panel) => panel.classList.toggle("active", panel.id === targetId));
  navButtons.forEach((btn) => btn.classList.toggle("active", btn.dataset.target === targetId));

  if (targetId === "loan-info") {
    void loadLoanInfo();
  }
}

navButtons.forEach((btn) => {
  btn.addEventListener("click", () => setActivePanel(btn.dataset.target));
});

async function fetchJSON(url, options = {}) {
  const resp = await fetch(url, {
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options,
  });

  const text = await resp.text();
  const payload = text ? JSON.parse(text) : {};

  if (!resp.ok) {
    const error = payload?.message || resp.statusText;
    throw new Error(error || "Request failed");
  }

  return payload;
}

function presentResult(element, data) {
    if (data == true || data == "Thành công !!") {
        element.textContent = "Thành công !!" ;
    }
    else {
        const content = typeof data === "string" ? data : JSON.stringify(data, null, 2);
        element.textContent = content;
    }
}

function formatPlainKeyValues(payload) {
  if (payload === null || payload === undefined) {
    return "Không có dữ liệu";
  }

  if (typeof payload !== "object") {
    return payload.toString();
  }

  const entries = Object.entries(payload);
  if (!entries.length) {
    return "Không có dữ liệu";
  }

  return entries
    .map(([key, value]) => {
      const printable =
        value === null || value === undefined
          ? "--"
          : typeof value === "object"
          ? JSON.stringify(value)
          : value;
      return `${key}: ${printable}`;
    })
    .join("\n");
}

function normalizeValue(value, fallback = "0") {
  if (value === undefined || value === null) {
    return fallback;
  }
  if (typeof value === "number" && !Number.isNaN(value)) {
    return value.toString();
  }
  const trimmed = value.toString().trim();
  return trimmed || fallback;
}

async function executeLoanFunction({ caller = "", value = "0", fn, args = [], rawInputData }) {

  let payload = "";

  if (rawInputData !== undefined) {
    payload = typeof rawInputData === "string" ? rawInputData : JSON.stringify(rawInputData);
  } else if (fn) {
    payload = buildLoanCalldata(fn, args);
  } else {
    throw new Error("Cần truyền fn hoặc rawInputData để thực thi contract.");
  }
  try {
    return await fetchJSON(endpoints.executeLoanContract, {
      method: "POST",
      body: JSON.stringify({
        caller,
        inputData: payload,
        value: normalizeValue(value, "0"),
      }),
    });
  } catch (error) {
    console.error("Lỗi khi thực thi hàm hợp đồng cho vay:", error);
    throw error;
  }
}

async function fetchAllLoans() {
  return executeLoanFunction({
    caller: "0xe0bf345a90fd6bca5fb5f1d1dd89ab9f6d17b95c",
    value: "0",
    fn: "getAllLoans",
    args: [],
  });
}

function decodeLoanArrayReturnData(returnData) {
  if (!returnData || returnData === "0x") {
    return null;
  }

  if (typeof window === "undefined" || !window.ethers?.utils?.AbiCoder) {
    return null;
  }

  try {
    const abiCoder = new window.ethers.utils.AbiCoder();
    const [loans] = abiCoder.decode([LoanStructTupleSignature], returnData);

    if (!Array.isArray(loans)) {
      return [];
    }

    return loans.map((loan) => ({
      loanId: loan.loanId?.toString?.() ?? loan.loanId ?? "--",
      borrower: loan.borrower ?? "--",
      lender: loan.lender ?? "--",
      amount: loan.amount?.toString?.() ?? loan.amount ?? "--",
      interest: loan.interest?.toString?.() ?? loan.interest ?? "--",
      dueDate: loan.dueDate?.toString?.() ?? loan.dueDate ?? "--",
      duration: loan.duration?.toString?.() ?? loan.duration ?? "--",
      state: loan.state?.toString?.() ?? loan.state ?? "--",
    }));
  } catch (error) {
    console.warn("Không thể giải mã dữ liệu khoản vay:", error);
    return null;
  }
}

function normalizeLoanList(response) {
  if (!response) {
    return [];
  }

  if (Array.isArray(response)) {
    return response;
  }

  if (Array.isArray(response.loans)) {
    return response.loans;
  }

  if (Array.isArray(response.data?.loans)) {
    return response.data.loans;
  }

  if (Array.isArray(response.data?.result)) {
    return response.data.result;
  }

  if (Array.isArray(response.data)) {
    return response.data;
  }

  if (Array.isArray(response.items)) {
    return response.items;
  }

  return [];
}

function formatAddressDisplay(address) {
  if (!address) {
    return "--";
  }

  const text = address.toString();
  return text.length > 12 ? `${text.slice(0, 6)}...${text.slice(-4)}` : text;
}

function mapLoanState(stateValue) {
  if (stateValue === undefined || stateValue === null) {
    return "--";
  }

  const mapping = {
    "0": "Khởi tạo",
    "1": "Đã tài trợ",
    "2": "Hoàn tất",
    "3": "Quá hạn",
  };

  const key = typeof stateValue === "number" ? stateValue.toString() : stateValue.toString();
  return mapping[key] || stateValue.toString();
}

function normalizeLoanRecord(loan) {
  if (!loan || typeof loan !== "object") {
    return {
      loanId: "--",
      borrower: "--",
      lender: "--",
      amount: "--",
      interest: "--",
      duration: "--",
      state: "--",
    };
  }

  return {
    loanId: loan.loanId ?? loan.id ?? loan.loan_id ?? "--",
    borrower: loan.borrower ?? loan.borrowerAddress ?? loan.borrower_address ?? "--",
    lender: loan.lender ?? loan.lenderAddress ?? loan.lender_address ?? "--",
    amount: loan.amount ?? loan.value ?? "--",
    interest: loan.interest ?? loan.interestRate ?? loan.interest_rate ?? "--",
    duration: loan.duration ?? loan.term ?? loan.termSeconds ?? loan.term_seconds ?? "--",
    state: loan.state ?? loan.status ?? "--",
  };
}

function formatLoanDetailDisplay(loan) {
  if (!loan || typeof loan !== "object") {
    if (loan === undefined || loan === null) {
      return "Không có dữ liệu";
    }
    return typeof loan === "string" ? loan : JSON.stringify(loan, null, 2);
  }

  const fields = [
    { label: "LoanId", value: loan.loanId ?? loan.id ?? "--" },
    { label: "Borrower", value: loan.borrower ?? "--" },
    { label: "Lender", value: loan.lender ?? "--" },
    { label: "Amount", value: loan.amount ?? "--" },
    { label: "Interest", value: loan.interest ?? "--" },
    { label: "DueDate", value: loan.dueDate ?? loan.due_date ?? "--" },
    { label: "Duration", value: loan.duration ?? loan.term ?? "--" },
    { label: "State", value: loan.state ?? loan.status ?? "--" },
  ];

  return fields.map((field) => `${field.label}: ${field.value}`).join("\n");
}

function renderLoanInfoTable(loans, emptyMessage = defaultLoanInfoEmptyCopy) {
  if (!loanInfoTableBody || !loanInfoEmptyState) {
    return;
  }

  if (!Array.isArray(loans) || loans.length === 0) {
    loanInfoTableBody.innerHTML = "";
    loanInfoEmptyState.hidden = false;
    loanInfoEmptyState.textContent = emptyMessage;
    return;
  }

  const rows = loans
    .map((item) => {
      const normalized = normalizeLoanRecord(item);
      return `
        <tr>
          <td>${normalized.loanId}</td>
          <td title="${normalized.borrower}">${formatAddressDisplay(normalized.borrower)}</td>
          <td title="${normalized.lender}">${formatAddressDisplay(normalized.lender)}</td>
          <td>${normalized.amount}</td>
          <td>${normalized.interest}</td>
          <td>${normalized.duration}</td>
          <td>${mapLoanState(normalized.state)}</td>
        </tr>
      `;
    })
    .join("");

  loanInfoTableBody.innerHTML = rows;
  loanInfoEmptyState.hidden = true;
}

function applyLoanInfoFilters() {
  if (!loanInfoTableBody || !loanInfoEmptyState) {
    return;
  }

  const selectedState = loanStatusFilter?.value ?? "";
  const dataset = selectedState
    ? cachedLoanInfo.filter((loan) => {
        const normalized = normalizeLoanRecord(loan);
        const currentState = normalized.state?.toString?.() ?? normalized.state ?? "";
        return currentState.toString() === selectedState;
      })
    : cachedLoanInfo;

  const emptyMessage = selectedState ? "Không có khoản vay phù hợp." : defaultLoanInfoEmptyCopy;
  renderLoanInfoTable(dataset, emptyMessage);
}

async function loadLoanInfo(force = false) {
  if (!loanInfoTableBody || !loanInfoEmptyState) {
    return;
  }

  if (loanInfoHasLoaded && !force) {
    return;
  }

  loanInfoEmptyState.hidden = false;
  loanInfoEmptyState.textContent = "Đang tải dữ liệu...";

  if (loanInfoError) {
    loanInfoError.hidden = true;
    loanInfoError.textContent = "";
  }

  try {
    const data = await fetchAllLoans();
    const rawReturnData = data?.data?.returnData;
    const decodedLoans = decodeLoanArrayReturnData(rawReturnData);
    const loans = Array.isArray(decodedLoans) ? decodedLoans : normalizeLoanList(data?.data ?? data);
    cachedLoanInfo = loans;
    applyLoanInfoFilters();
    loanInfoHasLoaded = true;
  } catch (error) {
    loanInfoEmptyState.hidden = true;
    if (loanInfoError) {
      loanInfoError.hidden = false;
      loanInfoError.textContent = `Lỗi: ${error.message}`;
    }
  }
}

walletForm?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const formData = new FormData(event.currentTarget);
  const payload = { name: formData.get("label")?.trim() || "" };

  try {
    const data = await fetchJSON(endpoints.generateWallet, {
      method: "POST",
      body: JSON.stringify(payload),
    });
    const walletData = data?.wallet || data;
    presentResult(walletResult, formatPlainKeyValues(walletData));
    trackWallet(walletData);
  } catch (error) {
    presentResult(walletResult, `Lỗi: ${error.message}`);
  }
});

importWalletForm?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const formData = new FormData(event.currentTarget);
  const form = event.currentTarget;
  const privateKey = formData.get("private_key")?.toString().trim();

  if (!privateKey) {
    presentResult(importWalletResult, "Vui lòng nhập private key hợp lệ.");
    return;
  }

  try {
    const data = await fetchJSON(endpoints.importWallet, {
      method: "POST",
      body: JSON.stringify({ private_key: privateKey }),
    });
    const walletData = data?.wallet || data;
    presentResult(importWalletResult, formatPlainKeyValues(walletData));
    trackWallet(walletData);
    form?.reset();
  } catch (error) {
    presentResult(importWalletResult, `Lỗi: ${error.message}`);
  }
});

function trackWallet(wallet) {
  if (!wallet) {
    return;
  }

  const normalizedAddress = wallet.address?.toString().toLowerCase();
  const duplicateIndex = normalizedAddress
    ? trackedWallets.findIndex((item) => item.address?.toString().toLowerCase() === normalizedAddress)
    : -1;

  if (duplicateIndex !== -1) {
    trackedWallets.splice(duplicateIndex, 1);
  }

  trackedWallets.unshift(wallet);
  renderWallets(trackedWallets);
  refreshWalletSelects();
}

function renderWallets(wallets) {
  if (!walletList) {
    return;
  }

  if (!wallets.length) {
    walletList.innerHTML = '<p class="empty-copy">Chưa có ví nào.</p>';
    return;
  }

  walletList.innerHTML = wallets
    .map(
      (wallet) => `
        <article class="wallet-card">
          <p class="wallet-alias">${wallet.name || "Ví không tên"}</p>
          <p class="wallet-address">${wallet.address || "N/A"}</p>
          <dl>
            <div>
              <dt>Số dư</dt>
              <dd>${wallet.balance ?? "--"}</dd>
            </div>
            <div>
              <dt>Ngày tạo</dt>
              <dd>${wallet.created_at || "--"}</dd>
            </div>
          </dl>
        </article>
      `
    )
    .join("");
}

function refreshWalletSelects() {
  if (!walletSelects.length) {
    return;
  }

  walletSelects.forEach((select) => {
    const allowEmpty = select.dataset.allowEmpty === "true";
    const placeholder = select.dataset.placeholder || "Chọn ví";
    const previousValue = select.value;

    select.innerHTML = "";
    const placeholderOption = document.createElement("option");
    placeholderOption.value = "";
    placeholderOption.textContent = placeholder;
    select.appendChild(placeholderOption);

    trackedWallets.forEach((wallet) => {
      if (!wallet.address) {
        return;
      }
      const option = document.createElement("option");
      option.value = wallet.address;
      option.textContent = wallet.label ? `${wallet.label} — ${wallet.address}` : wallet.address;
      select.appendChild(option);
    });

    const hasPrevious = Array.from(select.options).some((option) => option.value === previousValue);
    if (previousValue && hasPrevious) {
      select.value = previousValue;
    } else {
      select.value = "";
    }
  });
}

loanRequestForm?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const formData = new FormData(event.currentTarget);
  const caller = formData.get("caller")?.toString().trim();
  const amount = formData.get("amount")?.toString().trim();
  const interestRate = formData.get("interest_rate")?.toString().trim();
  const termMonthsInput = formData.get("term_months")?.toString().trim();
  const termSeconds = Number(termMonthsInput) * 30 * 24 * 60 * 60;

  if (!caller) {
    presentResult(loanRequestResult, "Vui lòng chọn ví gửi yêu cầu.");
    return;
  }

  if (!amount || !interestRate || !termMonthsInput) {
    presentResult(loanRequestResult, "Thiếu thông tin số tiền, lãi suất hoặc thời hạn.");
    return;
  }

  try {
    const data = await executeLoanFunction({
      caller,
      value: "0",
      fn: "createLoanRequest",
      args: [amount, interestRate, termSeconds.toString()],
    });
    presentResult(loanRequestResult, data.success);
    form?.reset();
  } catch (error) {
    presentResult(loanRequestResult, `Lỗi: ${error.message}`);
  }
});

fundLoanForm?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const formData = new FormData(event.currentTarget);
  const caller = formData.get("caller")?.toString().trim();
  const loanIdRaw = formData.get("loan_id");
  const loanId = loanIdRaw !== null ? Number(loanIdRaw) : Number.NaN;
  const valueWei = formData.get("value")?.toString().trim();

  if (!caller) {
    presentResult(fundResult, "Vui lòng chọn ví cho vay.");
    return;
  }

  if (Number.isNaN(loanId)) {
    presentResult(fundResult, "ID khoản vay không hợp lệ.");
    return;
  }

  if (!valueWei) {
    presentResult(fundResult, "Vui lòng nhập giá trị tài trợ (wei).");
    return;
  }

  try {
    const data = await executeLoanFunction({
      caller,
      value: valueWei,
      fn: "fundLoan",
      args: [loanId],
    });
    presentResult(fundResult, "Thành công !!");
    form?.reset();
  } catch (error) {
    presentResult(fundResult, `Lỗi: ${error.message}`);
  }
});

repayLoanForm?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const formData = new FormData(event.currentTarget);
  const caller = formData.get("caller")?.toString().trim();
  const loanIdRaw = formData.get("loan_id");
  const loanId = loanIdRaw !== null ? Number(loanIdRaw) : Number.NaN;
  const valueWei = formData.get("value")?.toString().trim();

  if (!caller) {
    presentResult(repayResult, "Vui lòng chọn ví hoàn trả.");
    return;
  }

  if (Number.isNaN(loanId)) {
    presentResult(repayResult, "ID khoản vay không hợp lệ.");
    return;
  }

  if (!valueWei) {
    presentResult(repayResult, "Vui lòng nhập số tiền gốc + lãi (wei).");
    return;
  }

  try {
    const data = await executeLoanFunction({
      caller,
      value: valueWei,
      fn: "repayLoan",
      args: [loanId],
    });
    presentResult(repayResult, "Thành công !!");
    form?.reset();
  } catch (error) {
    presentResult(repayResult, `Lỗi: ${error.message}`);
  }
});

loanDetailForm?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const formData = new FormData(event.currentTarget);
  const loanIdRaw = formData.get("loan_id");
  const loanId = loanIdRaw !== null ? Number(loanIdRaw) : Number.NaN;
  const caller = formData.get("caller")?.toString().trim() || "";

  if (!caller) {
    presentResult(loanDetailResult, "Vui lòng chọn ví gọi thông tin khoản vay.");
    return;
  }
  if (Number.isNaN(loanId)) {
    presentResult(loanDetailResult, "ID khoản vay không hợp lệ.");
    return;
  }

  try {
    const data = await executeLoanFunction({
      caller,
      value: "0",
      fn: "getLoanDetails",
      args: [loanId],
    });
    const outputs = LoanContractABI.find((item) => item.name === "getLoanDetails")?.outputs;
    const decoded = ABIEncoder.decodeReturnData(outputs, data?.data?.returnData);
    const formatted = formatLoanDetailDisplay(decoded);
    presentResult(loanDetailResult, formatted);
  } catch (error) {
    presentResult(loanDetailResult, `Lỗi: ${error.message}`);
  }
});

refreshLoanInfoBtn?.addEventListener("click", () => {
  void loadLoanInfo(true);
});

loanStatusFilter?.addEventListener("change", () => {
  applyLoanInfoFilters();
});

pingNodeBtn?.addEventListener("click", async () => {
  nodeStatus.textContent = "Đang kiểm tra...";
  try {
    await fetchJSON(endpoints.listWallets, { method: "GET" });
    nodeStatus.textContent = "Hoạt động";
    nodeStatus.classList.remove("down");
    nodeStatus.classList.add("up");
  } catch (error) {
    nodeStatus.textContent = `Lỗi: ${error.message}`;
    nodeStatus.classList.remove("up");
    nodeStatus.classList.add("down");
  }
});

setActivePanel("wallets");
