#include "solver.hpp"
#include <emscripten.h>
#include <cstring>
#include <string>

// Callback type for the visualizer
typedef void (*WasmSolveCallback)(int row, int col, int val, bool is_backtrack);

extern "C" {

// Standard Wasm Solver: instantly solves the puzzle and returns output grid and backtrack count
EMSCRIPTEN_KEEPALIVE
bool solve_sudoku_wasm(const char* puzzle_in, char* puzzle_out, int* backtrack_count) {
    if (!puzzle_in || !puzzle_out) {
        return false;
    }
    
    std::string in_str(puzzle_in);
    if (in_str.length() != 81) {
        return false;
    }
    
    SudokuSolver solver(in_str);
    bool success = solver.solve();
    
    if (success) {
        std::string out_str = solver.getGridAsString();
        std::strcpy(puzzle_out, out_str.c_str());
        if (backtrack_count) {
            *backtrack_count = static_cast<int>(solver.getBacktrackCount());
        }
        return true;
    }
    
    return false;
}

// Visual Wasm Solver: Solves and triggers a JavaScript callback function pointer
// for every placement and backtrack step.
EMSCRIPTEN_KEEPALIVE
bool solve_sudoku_with_callback_wasm(const char* puzzle_in, char* puzzle_out, WasmSolveCallback callback, int* backtrack_count) {
    if (!puzzle_in || !puzzle_out) {
        return false;
    }
    
    std::string in_str(puzzle_in);
    if (in_str.length() != 81) {
        return false;
    }
    
    SudokuSolver solver(in_str);
    bool success = solver.solve(reinterpret_cast<SudokuSolver::SolveCallback>(callback));
    
    if (success) {
        std::string out_str = solver.getGridAsString();
        std::strcpy(puzzle_out, out_str.c_str());
        if (backtrack_count) {
            *backtrack_count = static_cast<int>(solver.getBacktrackCount());
        }
        return true;
    }
    
    return false;
}

// Quick validation function: returns true if the puzzle starts in a valid state
EMSCRIPTEN_KEEPALIVE
bool validate_sudoku_wasm(const char* puzzle_in) {
    if (!puzzle_in) {
        return false;
    }
    std::string in_str(puzzle_in);
    if (in_str.length() != 81) {
        return false;
    }
    SudokuSolver solver(in_str);
    return solver.validateGrid();
}

}
