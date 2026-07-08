#include "solver.hpp"
#include <iostream>
#include <iomanip>

SudokuSolver::SudokuSolver() : board(9, std::vector<int>(9, 0)), backtrack_count(0) {}

SudokuSolver::SudokuSolver(const std::vector<std::vector<int>>& grid) : board(grid), backtrack_count(0) {}

SudokuSolver::SudokuSolver(const std::string& puzzle_str) : board(9, std::vector<int>(9, 0)), backtrack_count(0) {
    setGrid(puzzle_str);
}

void SudokuSolver::setGrid(const std::vector<std::vector<int>>& grid) {
    board = grid;
}

void SudokuSolver::setGrid(const std::string& puzzle_str) {
    for (int i = 0; i < 81; ++i) {
        char ch = puzzle_str[i];
        int val = (ch >= '1' && ch <= '9') ? (ch - '0') : 0;
        board[i / 9][i % 9] = val;
    }
}

std::vector<std::vector<int>> SudokuSolver::getGrid() const {
    return board;
}

std::string SudokuSolver::getGridAsString() const {
    std::string s = "";
    for (int r = 0; r < 9; ++r) {
        for (int c = 0; c < 9; ++c) {
            s += std::to_string(board[r][c]);
        }
    }
    return s;
}

long long SudokuSolver::getBacktrackCount() const {
    return backtrack_count;
}

void SudokuSolver::resetMetrics() {
    backtrack_count = 0;
}

bool SudokuSolver::rowConstraint(int r, int val) const {
    for (int c = 0; c < 9; ++c) {
        if (board[r][c] == val) {
            return false;
        }
    }
    return true;
}

bool SudokuSolver::colConstraint(int c, int val) const {
    for (int r = 0; r < 9; ++r) {
        if (board[r][c] == val) {
            return false;
        }
    }
    return true;
}

bool SudokuSolver::boxConstraint(int startRow, int startCol, int val) const {
    for (int r = 0; r < 3; ++r) {
        for (int c = 0; c < 3; ++c) {
            if (board[r + startRow][c + startCol] == val) {
                return false;
            }
        }
    }
    return true;
}

// Checks if placing 'val' at position (r, c) is valid under Sudoku constraints
bool SudokuSolver::isValid(int r, int c, int val) const {
    // Check row
    for (int col = 0; col < 9; ++col) {
        if (col != c && board[r][col] == val) {
            return false;
        }
    }
    // Check column
    for (int row = 0; row < 9; ++row) {
        if (row != r && board[row][c] == val) {
            return false;
        }
    }
    // Check 3x3 box
    int startRow = r - r % 3;
    int startCol = c - c % 3;
    for (int row = 0; row < 3; ++row) {
        for (int col = 0; col < 3; ++col) {
            int currRow = row + startRow;
            int currCol = col + startCol;
            if ((currRow != r || currCol != c) && board[currRow][currCol] == val) {
                return false;
            }
        }
    }
    return true;
}

// Validates the initial grid configurations to check if it violates Sudoku rules
bool SudokuSolver::validateGrid() const {
    for (int r = 0; r < 9; ++r) {
        for (int c = 0; c < 9; ++c) {
            int val = board[r][c];
            if (val != 0) {
                if (!isValid(r, c, val)) {
                    return false;
                }
            }
        }
    }
    return true;
}

bool SudokuSolver::solve() {
    resetMetrics();
    if (!validateGrid()) {
        return false; // Fail early if initial configuration is invalid
    }
    return solveRecursive(0, 0);
}

bool SudokuSolver::solve(SolveCallback callback) {
    resetMetrics();
    if (!validateGrid()) {
        return false;
    }
    return solveRecursive(0, 0, callback);
}

bool SudokuSolver::findEmptyCell(int& row, int& col) const {
    for (row = 0; row < 9; ++row) {
        for (col = 0; col < 9; ++col) {
            if (board[row][col] == 0) {
                return true;
            }
        }
    }
    return false;
}

bool SudokuSolver::solveRecursive(int row, int col) {
    // Find the next empty cell starting from (row, col)
    int next_row = -1;
    int next_col = -1;
    
    // Optimization: start search from the current position onwards
    bool found = false;
    for (int r = row; r < 9; ++r) {
        int start_c = (r == row) ? col : 0;
        for (int c = start_c; c < 9; ++c) {
            if (board[r][c] == 0) {
                next_row = r;
                next_col = c;
                found = true;
                break;
            }
        }
        if (found) break;
    }

    // If no empty cell is found, the puzzle is solved!
    if (!found) {
        return true;
    }

    // Try placing digits 1-9 in the empty cell
    for (int val = 1; val <= 9; ++val) {
        if (isValid(next_row, next_col, val)) {
            board[next_row][next_col] = val;
            
            // Recurse to next cells
            if (solveRecursive(next_row, next_col)) {
                return true;
            }
            
            // If recursion fails, backtrack
            board[next_row][next_col] = 0;
            backtrack_count++;
        }
    }

    return false; // Trigger backtracking in the caller
}

bool SudokuSolver::solveRecursive(int row, int col, SolveCallback callback) {
    int next_row = -1;
    int next_col = -1;
    
    bool found = false;
    for (int r = row; r < 9; ++r) {
        int start_c = (r == row) ? col : 0;
        for (int c = start_c; c < 9; ++c) {
            if (board[r][c] == 0) {
                next_row = r;
                next_col = c;
                found = true;
                break;
            }
        }
        if (found) break;
    }

    if (!found) {
        return true;
    }

    for (int val = 1; val <= 9; ++val) {
        if (isValid(next_row, next_col, val)) {
            board[next_row][next_col] = val;
            
            if (callback) {
                callback(next_row, next_col, val, false); // Placement callback
            }
            
            if (solveRecursive(next_row, next_col, callback)) {
                return true;
            }
            
            board[next_row][next_col] = 0;
            
            if (callback) {
                callback(next_row, next_col, 0, true); // Backtrack callback
            }
            
            backtrack_count++;
        }
    }

    return false;
}

void SudokuSolver::printGrid() const {
    for (int r = 0; r < 9; ++r) {
        if (r > 0 && r % 3 == 0) {
            std::cout << "------+------+------\n";
        }
        for (int c = 0; c < 9; ++c) {
            if (c > 0 && c % 3 == 0) {
                std::cout << "|";
            }
            if (board[r][c] == 0) {
                std::cout << ". ";
            } else {
                std::cout << board[r][c] << " ";
            }
        }
        std::cout << "\n";
    }
}
