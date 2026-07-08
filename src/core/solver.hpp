#ifndef SUDOKU_SOLVER_HPP
#define SUDOKU_SOLVER_HPP

#include <vector>
#include <string>

class SudokuSolver {
public:
    SudokuSolver();
    explicit SudokuSolver(const std::vector<std::vector<int>>& grid);
    explicit SudokuSolver(const std::string& puzzle_str);

    // Grid operations
    void setGrid(const std::vector<std::vector<int>>& grid);
    void setGrid(const std::string& puzzle_str);
    std::vector<std::vector<int>> getGrid() const;
    std::string getGridAsString() const;

    // Callback type for visual backtracking
    typedef void (*SolveCallback)(int row, int col, int val, bool is_backtrack);

    // Solver operations
    bool validateGrid() const; // Early pruning: check initial board validity
    bool solve();              // Solves using backtracking
    bool solve(SolveCallback callback); // Solves with visual callbacks

    // Metrics
    long long getBacktrackCount() const;
    void resetMetrics();

    // Visualisation / Debugging
    void printGrid() const;

private:
    std::vector<std::vector<int>> board;
    long long backtrack_count;

    // Core backtracking recursive search
    bool solveRecursive(int row, int col);
    bool solveRecursive(int row, int col, SolveCallback callback);

    // Constraint enforcement
    bool rowConstraint(int r, int val) const;
    bool colConstraint(int c, int val) const;
    bool boxConstraint(int startRow, int startCol, int val) const;
    bool isValid(int r, int c, int val) const;

    // Helper to find next empty cell
    bool findEmptyCell(int& row, int& col) const;
};

#endif // SUDOKU_SOLVER_HPP
