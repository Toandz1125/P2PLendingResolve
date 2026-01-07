// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

contract P2PLending {
    
    enum LoanState { PENDING, ACTIVE, REPAID, CLOSED }

    struct Loan {
        uint256 id;
        address borrower;
        address lender;
        uint256 amount;
        uint256 interest;
        uint256 dueDate;
        uint256 duration;
        LoanState state;
    }

    uint256 public loanCounter;
    mapping(uint256 => Loan) public loans;

    event LoanCreated(uint256 loanId, address borrower, uint256 amount);
    event LoanFunded(uint256 loanId, address lender);
    event LoanRepaid(uint256 loanId, uint256 amountPaid);

    // --- CÁC CHỨC NĂNG ---

    // Tạo yêu cầu vay (Phiên bản chuẩn)
    function createLoanRequest(uint256 _amountToBorrow, uint256 _interestAmount, uint256 _durationInSeconds) external {
        require(_amountToBorrow > 0, "So tien vay phai lon hon 0");
        
        loanCounter++;
        
        loans[loanCounter] = Loan({
            id: loanCounter,
            borrower: msg.sender,
            lender: address(0),
            amount: _amountToBorrow,
            interest: _interestAmount,
            dueDate: 0,
            duration: _durationInSeconds,
            state: LoanState.PENDING
        });

        emit LoanCreated(loanCounter, msg.sender, _amountToBorrow);
    }

    // Cho vay
    function fundLoan(uint256 _loanId) external payable {
        Loan storage loan = loans[_loanId];
        
        require(loan.state == LoanState.PENDING, "Khoan vay khong kha dung");
        require(msg.sender != loan.borrower, "Khong the tu vay tien cua minh");
        require(msg.value == loan.amount, "Vui long chuyen dung so tien yeu cau");

        loan.lender = msg.sender;
        loan.state = LoanState.ACTIVE;
        loan.dueDate = block.timestamp + loan.duration;

        payable(loan.borrower).transfer(msg.value);

        emit LoanFunded(_loanId, msg.sender);
    }

    // Trả nợ
    function repayLoan(uint256 _loanId) external payable {
        Loan storage loan = loans[_loanId];
        
        require(loan.state == LoanState.ACTIVE, "Khoan vay chua duoc kich hoat hoac da dong");
        require(block.timestamp <= loan.dueDate, "Da qua han tra no");
        
        uint256 totalRepayment = loan.amount + loan.interest;
        require(msg.value >= totalRepayment, "So tien tra khong du Goc + Lai");

        loan.state = LoanState.REPAID;

        payable(loan.lender).transfer(msg.value);
        
        emit LoanRepaid(_loanId, msg.value);
    }
    
    // Xem chi tiết 1 khoản vay
    function getLoanDetails(uint256 _loanId) external view returns (Loan memory) {
        return loans[_loanId];
    }

    // --- MỚI THÊM: Xem TẤT CẢ khoản vay ---
    function getAllLoans() external view returns (Loan[] memory) {
        Loan[] memory allLoans = new Loan[](loanCounter);

        for (uint256 i = 1; i <= loanCounter; i++) {
            allLoans[i - 1] = loans[i];
        }

        return allLoans;
    }
}