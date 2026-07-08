// Sudoku Helper to load and wrap WebAssembly solver functions

export const SUDOKU_PRESETS = [
  {
    name: "Easy (Clues: 38)",
    difficulty: "easy",
    boardStr: "050703060007000800000816000000030000005000100730040086906000204840572093000409000",
    description: "Standard easy puzzle, solved quickly with minimal backtracking."
  },
  {
    name: "Medium (Clues: 29)",
    difficulty: "medium",
    boardStr: "302401809001000300000000000040708010780502036000090000200609003900000008800070005",
    description: "Requires more logical placements and search depth."
  },
  {
    name: "Hard (Clues: 24)",
    difficulty: "hard",
    boardStr: "000823001003000400070000052300960010000102000010038006830000040002000900600789000",
    description: "Fewer starting clues, leading to a broader recursive search space."
  },
  {
    name: "Diabolical (Clues: 22)",
    difficulty: "diabolical",
    boardStr: "760000053020080040005000900000000000040010070603000104100304009000000000006827300",
    description: "Very challenging grid that requires advanced heuristics."
  },
  {
    name: "AI Escargot (World's Hardest)",
    difficulty: "diabolical",
    boardStr: "100007090030020008009600500005300900010080002600004000300000010041000007007000300",
    description: "A famous puzzle designed by Arto Inkala specifically to baffle backtracking solvers."
  }
];

// Utility: convert 81-char string to 9x9 2D array
export const stringToGrid = (str) => {
  const grid = [];
  for (let r = 0; r < 9; r++) {
    const row = [];
    for (let c = 0; c < 9; c++) {
      const val = str[r * 9 + c];
      row.push(val === "." || val === "0" ? 0 : parseInt(val, 10));
    }
    grid.push(row);
  }
  return grid;
};

// Utility: convert 9x9 2D array to 81-char string
export const gridToString = (grid) => {
  let str = "";
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      str += grid[r][c] === 0 ? "0" : grid[r][c].toString();
    }
  }
  return str;
};

// Loads the Emscripten-generated WASM module via dynamic import
export const loadWasmSolver = async () => {
  // The file is served from /wasm/sudoku_solver.js
  // Emscripten generated it with MODULARIZE=1, EXPORT_NAME='createSudokuSolverModule', SINGLE_FILE=1
  // We dynamically import it. Because it uses module.exports style,
  // we inject it as a classic script and grab the factory from window.
  return new Promise((resolve, reject) => {
    if (window.__sudokuSolverModule) {
      resolve(window.__sudokuSolverModule);
      return;
    }

    const script = document.createElement("script");
    script.src = "/wasm/sudoku_solver.js";
    script.async = true;
    script.onload = async () => {
      try {
        // createSudokuSolverModule is exported to window via the CJS/UMD shim Emscripten adds
        const factory = window.createSudokuSolverModule;
        if (!factory) throw new Error("createSudokuSolverModule not found after script load");
        const Module = await factory();
        window.__sudokuSolverModule = Module;
        resolve(Module);
      } catch (err) {
        reject(err);
      }
    };
    script.onerror = () => reject(new Error("Failed to load /wasm/sudoku_solver.js"));
    document.head.appendChild(script);
  });
};

// Validates the initial grid structure (early pruning checks)
export const validatePuzzle = (Module, puzzleStr) => {
  if (!Module) return false;
  
  // Wrap compile function
  const validate_sudoku_wasm = Module.cwrap("validate_sudoku_wasm", "boolean", ["string"]);
  return validate_sudoku_wasm(puzzleStr);
};

// Synchronously solves the puzzle and returns output
export const solvePuzzle = (Module, puzzleStr) => {
  if (!Module) return { success: false, solvedStr: "", backtrackCount: 0 };

  const solve_sudoku_wasm = Module.cwrap("solve_sudoku_wasm", "boolean", ["string", "number", "number"]);
  
  // Allocate memory for inputs/outputs in Wasm heap
  const outBufferPtr = Module._malloc(82);
  const backtrackCountPtr = Module._malloc(4);

  // Run solver
  const success = solve_sudoku_wasm(puzzleStr, outBufferPtr, backtrackCountPtr);
  
  let solvedStr = "";
  let backtrackCount = 0;

  if (success) {
    solvedStr = Module.UTF8ToString(outBufferPtr);
    backtrackCount = Module.getValue(backtrackCountPtr, "i32");
  }

  // Free allocated buffers
  Module._free(outBufferPtr);
  Module._free(backtrackCountPtr);

  return { success, solvedStr, backtrackCount };
};

// Solves with a JS callback registered in WebAssembly for step-by-step updates
export const solvePuzzleWithCallback = (Module, puzzleStr, onStepCallback) => {
  if (!Module) return { success: false, solvedStr: "", backtrackCount: 0 };

  const solve_sudoku_with_callback_wasm = Module.cwrap(
    "solve_sudoku_with_callback_wasm",
    "boolean",
    ["string", "number", "number", "number"]
  );

  // Allocate memory
  const outBufferPtr = Module._malloc(82);
  const backtrackCountPtr = Module._malloc(4);

  // Register JS function as Wasm function pointer
  // Signature: 'viiii' (void return, 4 integer arguments: row, col, val, is_backtrack)
  const funcPtr = Module.addFunction((row, col, val, isBacktrackInt) => {
    onStepCallback(row, col, val, isBacktrackInt === 1);
  }, "viiii");

  // Run solver
  const success = solve_sudoku_with_callback_wasm(puzzleStr, outBufferPtr, funcPtr, backtrackCountPtr);

  let solvedStr = "";
  let backtrackCount = 0;

  if (success) {
    solvedStr = Module.UTF8ToString(outBufferPtr);
    backtrackCount = Module.getValue(backtrackCountPtr, "i32");
  }

  // Clean up
  Module.removeFunction(funcPtr);
  Module._free(outBufferPtr);
  Module._free(backtrackCountPtr);

  return { success, solvedStr, backtrackCount };
};
