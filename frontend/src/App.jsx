import React, { useState, useEffect, useRef, useCallback } from "react";
import { 
  Play, 
  Pause, 
  RotateCcw, 
  RefreshCw, 
  CheckCircle2, 
  AlertTriangle, 
  Layers, 
  LineChart, 
  Cpu, 
  Info,
  ChevronRight,
  User,
  Zap,
  Check,
  AlertCircle
} from "lucide-react";
import { 
  SUDOKU_PRESETS, 
  stringToGrid, 
  gridToString, 
  loadWasmSolver, 
  validatePuzzle, 
  solvePuzzle, 
  solvePuzzleWithCallback 
} from "./sudokuHelper";

function App() {
  // Tab Management
  const [activeTab, setActiveTab] = useState("play");

  // Wasm State
  const [wasmModule, setWasmModule] = useState(null);
  const [wasmStatus, setWasmStatus] = useState("loading");

  // Sudoku Board States
  const [grid, setGrid] = useState(stringToGrid(SUDOKU_PRESETS[0].boardStr));
  const [originalGrid, setOriginalGrid] = useState(stringToGrid(SUDOKU_PRESETS[0].boardStr));
  const [activeCell, setActiveCell] = useState(null);
  const [conflicts, setConflicts] = useState(Array(9).fill(null).map(() => Array(9).fill(false)));
  
  // Visualizer Animation States
  const [visualGrid, setVisualGrid] = useState(null);
  const [visualState, setVisualState] = useState("idle"); // "idle", "playing", "paused", "completed"
  const [playbackSpeed, setPlaybackSpeed] = useState(50); // delay in milliseconds
  const [animationIndex, setAnimationIndex] = useState(0);
  const [solverStats, setSolverStats] = useState({ backtracks: 0, placements: 0 });
  
  const stepsRef = useRef([]);
  const timerRef = useRef(null);
  const speedRef = useRef(50); // mirrors playbackSpeed for use inside setTimeout closures

  // Benchmarks States
  const [benchmarkResults, setBenchmarkResults] = useState(null);
  const [loadingBenchmarks, setLoadingBenchmarks] = useState(true);

  // Load WebAssembly Solver
  useEffect(() => {
    loadWasmSolver()
      .then(Module => {
        setWasmModule(Module);
        setWasmStatus("ready");
      })
      .catch(err => {
        console.error(err);
        setWasmStatus("error");
      });
  }, []);

  // Fetch benchmark JSON report
  useEffect(() => {
    fetch("/wasm/benchmark_results.json")
      .then(res => res.json())
      .then(data => {
        setBenchmarkResults(data);
        setLoadingBenchmarks(false);
      })
      .catch(err => {
        console.error("Failed to load benchmarks file:", err);
        setLoadingBenchmarks(false);
      });
  }, []);

  // Calculate cell conflicts on grid change
  const checkForConflicts = useCallback((currentGrid) => {
    const newConflicts = Array(9).fill(null).map(() => Array(9).fill(false));
    
    // Check rows
    for (let r = 0; r < 9; r++) {
      const seen = {};
      for (let c = 0; c < 9; c++) {
        const val = currentGrid[r][c];
        if (val !== 0) {
          if (seen[val] !== undefined) {
            newConflicts[r][c] = true;
            newConflicts[r][seen[val]] = true;
          } else {
            seen[val] = c;
          }
        }
      }
    }

    // Check cols
    for (let c = 0; c < 9; c++) {
      const seen = {};
      for (let r = 0; r < 9; r++) {
        const val = currentGrid[r][c];
        if (val !== 0) {
          if (seen[val] !== undefined) {
            newConflicts[r][c] = true;
            newConflicts[seen[val]][c] = true;
          } else {
            seen[val] = r;
          }
        }
      }
    }

    // Check 3x3 grids
    for (let boxRow = 0; boxRow < 3; boxRow++) {
      for (let boxCol = 0; boxCol < 3; boxCol++) {
        const seen = {};
        for (let r = 0; r < 3; r++) {
          for (let c = 0; c < 3; c++) {
            const currR = boxRow * 3 + r;
            const currC = boxCol * 3 + c;
            const val = currentGrid[currR][currC];
            if (val !== 0) {
              if (seen[val] !== undefined) {
                const [prevR, prevC] = seen[val];
                newConflicts[currR][currC] = true;
                newConflicts[prevR][prevC] = true;
              } else {
                seen[val] = [currR, currC];
              }
            }
          }
        }
      }
    }

    setConflicts(newConflicts);
    return newConflicts;
  }, []);

  // Update cell value
  const setCellValue = useCallback((r, c, val) => {
    if (originalGrid[r][c] !== 0) return; // Prevent editing original clues
    
    const newGrid = grid.map((row, rIdx) => 
      row.map((cell, cIdx) => (rIdx === r && cIdx === c ? val : cell))
    );
    setGrid(newGrid);
    checkForConflicts(newGrid);
  }, [grid, originalGrid, checkForConflicts]);

  // Handle Preset Load
  const handlePresetSelect = (preset) => {
    stopAnimation();
    const loadedGrid = stringToGrid(preset.boardStr);
    setGrid(loadedGrid);
    setOriginalGrid(loadedGrid);
    setConflicts(Array(9).fill(null).map(() => Array(9).fill(false)));
    setActiveCell(null);
  };

  // Keyboard navigation and value entry
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (!activeCell || activeTab !== "play") return;
      const { r, c } = activeCell;

      if (e.key >= "1" && e.key <= "9") {
        setCellValue(r, c, parseInt(e.key, 10));
      } else if (e.key === "Backspace" || e.key === "Delete" || e.key === "0") {
        setCellValue(r, c, 0);
      } else if (e.key === "ArrowUp" && r > 0) {
        setActiveCell({ r: r - 1, c });
      } else if (e.key === "ArrowDown" && r < 8) {
        setActiveCell({ r: r + 1, c });
      } else if (e.key === "ArrowLeft" && c > 0) {
        setActiveCell({ r, c: c - 1 });
      } else if (e.key === "ArrowRight" && c < 8) {
        setActiveCell({ r, c: c + 1 });
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [activeCell, setCellValue, activeTab]);

  // Instant solve using WebAssembly C++ solver
  const handleInstantSolve = () => {
    if (wasmStatus !== "ready") return;
    
    const puzzleStr = gridToString(grid);
    if (!validatePuzzle(wasmModule, puzzleStr)) {
      alert("This puzzle has initial grid conflicts and cannot be solved! Please clear conflicts first.");
      return;
    }

    const { success, solvedStr, backtrackCount } = solvePuzzle(wasmModule, puzzleStr);
    if (success) {
      setGrid(stringToGrid(solvedStr));
      setConflicts(Array(9).fill(null).map(() => Array(9).fill(false)));
      setSolverStats({ backtracks: backtrackCount, placements: 81 });
    } else {
      alert("No valid solution exists for this puzzle!");
    }
  };

  // Reset current grid to original clues
  const handleReset = () => {
    stopAnimation();
    setGrid(originalGrid);
    setConflicts(Array(9).fill(null).map(() => Array(9).fill(false)));
    setActiveCell(null);
  };

  // Clear entire board (make empty grid)
  const handleClearAll = () => {
    stopAnimation();
    const emptyGrid = Array(9).fill(null).map(() => Array(9).fill(0));
    setGrid(emptyGrid);
    setOriginalGrid(emptyGrid);
    setConflicts(Array(9).fill(null).map(() => Array(9).fill(false)));
    setActiveCell(null);
  };

  // Backtracking Animation logic
  const startAnimation = () => {
    if (wasmStatus !== "ready") return;
    
    // If completed or playing, reset first
    if (visualState === "completed" || visualState === "playing") {
      stopAnimation();
    }

    const puzzleStr = gridToString(originalGrid);
    if (!validatePuzzle(wasmModule, puzzleStr)) {
      alert("This starting puzzle violates Sudoku constraints and is unsolvable.");
      return;
    }

    setVisualGrid(originalGrid.map(row => [...row]));
    setVisualState("playing");
    setAnimationIndex(0);
    setSolverStats({ backtracks: 0, placements: 0 });

    // Collect all recursive solver steps taken by C++ solver
    const steps = [];
    solvePuzzleWithCallback(wasmModule, puzzleStr, (r, c, val, isBacktrack) => {
      steps.push({ r, c, val, isBacktrack });
    });

    stepsRef.current = steps;
    runAnimationLoop(0, steps);
  };

  const runAnimationLoop = (index, steps) => {
    if (index >= steps.length) {
      setVisualState("completed");
      // Load solved board into grid
      const solved = originalGrid.map(row => [...row]);
      steps.forEach(step => {
        if (!step.isBacktrack) {
          solved[step.r][step.c] = step.val;
        }
      });
      setGrid(solved);
      return;
    }

    setAnimationIndex(index);
    const step = steps[index];

    setVisualGrid(prevGrid => {
      const nextGrid = prevGrid.map(row => [...row]);
      nextGrid[step.r][step.c] = step.val;
      return nextGrid;
    });

    setSolverStats(prev => {
      if (step.isBacktrack) {
        return { ...prev, backtracks: prev.backtracks + 1 };
      } else {
        return { ...prev, placements: prev.placements + 1 };
      }
    });

    timerRef.current = setTimeout(() => {
      runAnimationLoop(index + 1, steps);
    }, speedRef.current);
  };

  const pauseAnimation = () => {
    if (visualState !== "playing") return;
    clearTimeout(timerRef.current);
    setVisualState("paused");
  };

  const resumeAnimation = () => {
    if (visualState !== "paused") return;
    setVisualState("playing");
    runAnimationLoop(animationIndex + 1, stepsRef.current);
  };

  const stopAnimation = () => {
    clearTimeout(timerRef.current);
    setVisualState("idle");
    setVisualGrid(null);
    setAnimationIndex(0);
    setSolverStats({ backtracks: 0, placements: 0 });
  };

  // Keep speedRef in sync so setTimeout closures always see the latest speed
  useEffect(() => {
    speedRef.current = playbackSpeed;
  }, [playbackSpeed]);

  // Clean timers on unmount
  useEffect(() => {
    return () => clearTimeout(timerRef.current);
  }, []);

  return (
    <div className="app-container">
      {/* Brand Header */}
      <header className="header">
        <div className="brand">
          <h1>
            <Cpu size={32} /> Sudoku Master
          </h1>
          <p>Recursive Backtracking Solver Engine: C++ &amp; WebAssembly Backend</p>
        </div>
        <div className="badges">
          <span className="badge badge-react">React</span>
          <span className="badge badge-cpp">C++ 17</span>
          <span className="badge badge-wasm">WebAssembly</span>
          <div className="status-indicator">
            <span className={`status-dot ${wasmStatus === "ready" ? "active" : wasmStatus === "loading" ? "loading" : "error"}`}></span>
            <span>
              {wasmStatus === "ready" ? "Engine Ready" : wasmStatus === "loading" ? "Loading Engine..." : "Engine Offline"}
            </span>
          </div>
        </div>
      </header>

      {/* Navigation Tab bar */}
      <nav className="tabs-nav">
        <button 
          className={`tab-btn ${activeTab === "play" ? "active" : ""}`}
          onClick={() => { setActiveTab("play"); stopAnimation(); }}
        >
          <Layers size={18} /> Solve Board
        </button>
        <button 
          className={`tab-btn ${activeTab === "visualize" ? "active" : ""}`}
          onClick={() => { setActiveTab("visualize"); stopAnimation(); }}
        >
          <Play size={18} /> Backtrack Visualizer
        </button>
        <button 
          className={`tab-btn ${activeTab === "benchmark" ? "active" : ""}`}
          onClick={() => { setActiveTab("benchmark"); stopAnimation(); }}
        >
          <LineChart size={18} /> C++ Benchmarks
        </button>
      </nav>

      {/* Tab 1: Solve Board (Manual Play & Solve) */}
      {activeTab === "play" && (
        <div className="dashboard-grid">
          {/* Left panel: Sudoku Board */}
          <div className="panel">
            <div className="panel-title">
              <Layers size={20} /> Interactive Sudoku Grid
            </div>
            <div className="sudoku-wrapper">
              <div className="sudoku-grid">
                {grid.map((row, rIdx) => 
                  row.map((cell, cIdx) => {
                    const isOriginal = originalGrid[rIdx][cIdx] !== 0;
                    const isActive = activeCell?.r === rIdx && activeCell?.c === cIdx;
                    const hasConflict = conflicts[rIdx][cIdx];
                    const isSameVal = activeCell && cell !== 0 && cell === grid[activeCell.r][activeCell.c];

                    return (
                      <div
                        key={`${rIdx}-${cIdx}`}
                        className={`sudoku-cell 
                          ${isOriginal ? "original" : "user-filled"} 
                          ${isActive ? "active-select" : ""} 
                          ${hasConflict ? "conflict" : ""} 
                          ${isSameVal && !isActive ? "highlight-same" : ""}`}
                        onClick={() => setActiveCell({ r: rIdx, c: cIdx })}
                        tabIndex={0}
                      >
                        {cell !== 0 ? cell : ""}
                      </div>
                    );
                  })
                )}
              </div>

              {/* Number input Keypad */}
              <div className="keypad">
                {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((val) => (
                  <button 
                    key={val} 
                    className="keypad-btn"
                    onClick={() => activeCell && setCellValue(activeCell.r, activeCell.c, val)}
                  >
                    {val}
                  </button>
                ))}
                <button 
                  className="keypad-btn clear-btn"
                  onClick={() => activeCell && setCellValue(activeCell.r, activeCell.c, 0)}
                >
                  Clear
                </button>
              </div>
            </div>
          </div>

          {/* Right panel: Controls & Presets */}
          <div className="panel actions-layout">
            <div className="panel-title">
              <Zap size={20} /> Solver Controls
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
              <button 
                className="btn btn-primary" 
                onClick={handleInstantSolve}
                disabled={wasmStatus !== "ready"}
                style={{ width: "100%" }}
              >
                <Zap size={18} /> Solve Instantly via Wasm
              </button>
              <div className="button-row">
                <button className="btn btn-secondary" onClick={handleReset}>
                  <RotateCcw size={16} /> Reset
                </button>
                <button className="btn btn-danger" onClick={handleClearAll}>
                  Clear All
                </button>
              </div>
            </div>

            {/* Conflict Warnings */}
            {conflicts.some(row => row.some(cell => cell)) && (
              <div className="info-card" style={{ borderColor: "var(--error-glow)", background: "rgba(244, 63, 94, 0.03)", color: "var(--cell-backtrack)" }}>
                <AlertCircle size={20} />
                <div>
                  <strong>Conflict Detected:</strong> One or more cells violate standard Sudoku rules (matching numbers in row, column, or 3x3 block). Clear conflicts to execute solver.
                </div>
              </div>
            )}

            <div className="panel-title" style={{ marginTop: "1rem" }}>
              <ChevronRight size={20} /> Preset Sudoku Puzzles
            </div>
            
            <div className="presets-list">
              {SUDOKU_PRESETS.map((preset, index) => (
                <div 
                  key={index} 
                  className="preset-card"
                  onClick={() => handlePresetSelect(preset)}
                >
                  <div className="preset-info">
                    <span className="preset-name">{preset.name}</span>
                    <span className="preset-desc">{preset.description}</span>
                  </div>
                  <span className={`difficulty-tag ${preset.difficulty}`}>
                    {preset.difficulty}
                  </span>
                </div>
              ))}
            </div>

            <div className="info-card">
              <Info size={24} />
              <div>
                <strong>How it works:</strong> Cells outlined in <span style={{ color: "var(--cell-original)", fontWeight: "600" }}>Blue</span> represent the original puzzle clues. Click any empty cell and type numbers 1-9 to input puzzles. Solved inside C++ compiling directly to browser WebAssembly.
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Visualizer (Recursive Animation) */}
      {activeTab === "visualize" && (
        <div className="dashboard-grid">
          {/* Left panel: Sudoku Board during visual animation */}
          <div className="panel">
            <div className="panel-title">
              <Play size={20} /> Backtracking Solver Animation
            </div>
            <div className="sudoku-wrapper">
              <div className="sudoku-grid">
                {(visualGrid || grid).map((row, rIdx) => 
                  row.map((cell, cIdx) => {
                    const isOriginal = originalGrid[rIdx][cIdx] !== 0;
                    
                    // Track cell states during animation
                    let cellClass = "";
                    if (isOriginal) {
                      cellClass = "original";
                    } else if (visualGrid) {
                      // Find if this cell was recently modified
                      const currentAnimationStep = stepsRef.current[animationIndex];
                      if (currentAnimationStep && currentAnimationStep.r === rIdx && currentAnimationStep.c === cIdx) {
                        cellClass = currentAnimationStep.isBacktrack ? "visual-backtrack" : "visual-place";
                      } else if (cell !== 0) {
                        cellClass = "user-filled";
                      }
                    } else {
                      cellClass = cell !== 0 ? "user-filled" : "";
                    }

                    return (
                      <div
                        key={`${rIdx}-${cIdx}`}
                        className={`sudoku-cell ${cellClass}`}
                      >
                        {cell !== 0 ? cell : ""}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {/* Right panel: Visualization controllers & metrics */}
          <div className="panel actions-layout">
            <div className="panel-title">
              <Play size={20} /> Animation Controller
            </div>

            <div className="visualizer-controls">
              {/* Slider for animation speed */}
              <div className="slider-container">
                <div className="slider-label">
                  <span>Playback Speed (Delay)</span>
                  <span style={{ fontFamily: "var(--font-mono)", color: "var(--accent-cyan)" }}>{playbackSpeed}ms</span>
                </div>
                <input 
                  type="range"
                  min="2"
                  max="400"
                  value={playbackSpeed}
                  onChange={(e) => setPlaybackSpeed(parseInt(e.target.value, 10))}
                  className="slider-input"
                />
              </div>

              {/* Playback Controls */}
              <div style={{ display: "flex", gap: "0.75rem", width: "100%" }}>
                {visualState === "idle" || visualState === "completed" ? (
                  <button 
                    className="btn btn-primary" 
                    onClick={startAnimation}
                    disabled={wasmStatus !== "ready"}
                    style={{ flex: "2" }}
                  >
                    <Play size={18} /> Start Animation
                  </button>
                ) : visualState === "playing" ? (
                  <button className="btn btn-secondary" onClick={pauseAnimation} style={{ flex: "2" }}>
                    <Pause size={18} /> Pause
                  </button>
                ) : (
                  <button className="btn btn-primary" onClick={resumeAnimation} style={{ flex: "2" }}>
                    <Play size={18} /> Resume
                  </button>
                )}
                
                <button className="btn btn-danger" onClick={stopAnimation} disabled={visualState === "idle"}>
                  Stop
                </button>
              </div>

              {/* Progress bar */}
              {visualState !== "idle" && stepsRef.current.length > 0 && (
                <div style={{ display: "flex", flexDirection: "column", gap: "0.25rem" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.8rem", color: "var(--text-muted)" }}>
                    <span>Algorithmic Actions</span>
                    <span>{animationIndex + 1} / {stepsRef.current.length}</span>
                  </div>
                  <div style={{ width: "100%", height: "4px", background: "rgba(255,255,255,0.05)", borderRadius: "2px", overflow: "hidden" }}>
                    <div 
                      style={{ 
                        width: `${((animationIndex + 1) / stepsRef.current.length) * 100}%`, 
                        height: "100%", 
                        background: "var(--primary)",
                        boxShadow: "0 0 8px var(--primary)"
                      }}
                    ></div>
                  </div>
                </div>
              )}

              {/* Live Solver stats */}
              <div className="stats-grid">
                <div className="stat-box">
                  <span className="stat-label">Recursive Placements</span>
                  <span className="stat-value" style={{ color: "var(--accent-teal)" }}>
                    {solverStats.placements}
                  </span>
                </div>
                <div className="stat-box">
                  <span className="stat-label">Backtrack Prunes</span>
                  <span className="stat-value" style={{ color: "var(--cell-backtrack)" }}>
                    {solverStats.backtracks}
                  </span>
                </div>
              </div>
            </div>

            {/* Presets load section for visualizer */}
            <div className="panel-title" style={{ marginTop: "1rem" }}>
              <ChevronRight size={20} /> Choose Board to Animate
            </div>
            
            <div className="presets-list">
              {SUDOKU_PRESETS.map((preset, index) => (
                <div 
                  key={index} 
                  className="preset-card"
                  onClick={() => handlePresetSelect(preset)}
                >
                  <div className="preset-info">
                    <span className="preset-name">{preset.name}</span>
                    <span className="preset-desc">{preset.description}</span>
                  </div>
                  <span className={`difficulty-tag ${preset.difficulty}`}>
                    {preset.difficulty}
                  </span>
                </div>
              ))}
            </div>

            <div className="info-card">
              <Info size={24} />
              <div>
                <strong>Visualization Details:</strong> Cells highlighted in <span style={{ color: "var(--success)", fontWeight: "600" }}>Green</span> are placement attempts that satisfy row, col, and subgrid constraints. When the solver hits a dead-end, cells turn <span style={{ color: "var(--error)", fontWeight: "600" }}>Red</span> as the engine backtracks up the recursion tree to prune invalid branches.
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: C++ Benchmarks (JSON report loader) */}
      {activeTab === "benchmark" && (
        <div className="benchmark-layout panel">
          <div className="panel-title">
            <LineChart size={22} /> C++ Solver Benchmark Metrics
          </div>

          {loadingBenchmarks ? (
            <div style={{ textAlign: "center", padding: "3rem" }}>
              <RefreshCw size={32} className="status-dot loading" style={{ margin: "0 auto 1rem auto" }} />
              <p>Loading benchmark data...</p>
            </div>
          ) : !benchmarkResults ? (
            <div className="info-card" style={{ borderColor: "var(--error)", background: "rgba(244,63,94,0.03)", color: "var(--cell-backtrack)" }}>
              <AlertTriangle size={24} />
              <div>
                <strong>Results Not Found:</strong> Could not load `/wasm/benchmark_results.json`. Please verify you have run the backtester binary locally in C++ to generate this report!
                <br />
                <code style={{ background: "rgba(0,0,0,0.4)", padding: "0.25rem 0.5rem", borderRadius: "4px", fontSize: "0.8rem", display: "inline-block", marginTop: "0.5rem" }}>
                  g++ -O3 -std=c++17 src/core/solver.cpp src/core/backtester.cpp -o backtester && ./backtester
                </code>
              </div>
            </div>
          ) : (
            <>
              {/* Cards Summary */}
              <div className="benchmark-summary">
                {Object.entries(benchmarkResults).map(([cat, val]) => {
                  if (!val) return null;
                  return (
                    <div key={cat} className={`benchmark-card ${cat}`}>
                      <span className="stat-label" style={{ fontWeight: "700", textTransform: "capitalize" }}>{cat}</span>
                      <span className="stat-value" style={{ fontSize: "1.6rem" }}>
                        {val.time_us.mean.toLocaleString()} <span style={{ fontSize: "0.85rem", color: "var(--text-muted)", fontWeight: "400" }}>us</span>
                      </span>
                      <span style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>
                        Avg. Backtracks: <strong>{Math.round(val.backtracks.mean).toLocaleString()}</strong>
                      </span>
                    </div>
                  );
                })}
              </div>

              {/* Custom SVG Charts */}
              <div className="charts-container">
                {/* Chart 1: Average Solve Time (Microseconds) */}
                <div className="chart-card">
                  <div className="chart-title">Average Solve Time (Microseconds - Lower is Better)</div>
                  <svg className="chart-svg" viewBox="0 0 400 240">
                    {/* Grid lines */}
                    <line x1="50" y1="30" x2="380" y2="30" className="chart-grid-line" />
                    <line x1="50" y1="80" x2="380" y2="80" className="chart-grid-line" />
                    <line x1="50" y1="130" x2="380" y2="130" className="chart-grid-line" />
                    <line x1="50" y1="180" x2="380" y2="180" className="chart-grid-line" />

                    {/* Bars */}
                    {Object.entries(benchmarkResults).map(([cat, val], idx) => {
                      if (!val) return null;
                      // Logarithmic or scaled height mapping (max ~6000us)
                      const maxMean = Math.max(...Object.values(benchmarkResults).map(v => v?.time_us.mean || 1));
                      const scale = 150 / maxMean;
                      const barHeight = val.time_us.mean * scale;
                      const x = 80 + idx * 80;
                      const y = 180 - barHeight;

                      return (
                        <g key={cat}>
                          <rect 
                            x={x} 
                            y={y} 
                            width="40" 
                            height={barHeight} 
                            className={`chart-bar chart-bar-${cat}`}
                            rx="4"
                          />
                          {/* Label values above bars */}
                          <text 
                            x={x + 20} 
                            y={y - 8} 
                            textAnchor="middle" 
                            fill="var(--text-main)" 
                            fontSize="0.8rem" 
                            fontWeight="600"
                          >
                            {Math.round(val.time_us.mean)} us
                          </text>
                          {/* X-axis labels */}
                          <text 
                            x={x + 20} 
                            y="200" 
                            textAnchor="middle" 
                            className="chart-label-text"
                            style={{ textTransform: "capitalize" }}
                          >
                            {cat}
                          </text>
                        </g>
                      );
                    })}

                    {/* Axis */}
                    <line x1="50" y1="180" x2="380" y2="180" className="chart-axis-line" />
                    <line x1="50" y1="20" x2="50" y2="180" className="chart-axis-line" />
                    <text x="35" y="180" textAnchor="end" className="chart-label-text">0</text>
                    <text x="35" y="105" textAnchor="end" className="chart-label-text">Mid</text>
                    <text x="35" y="30" textAnchor="end" className="chart-label-text">Max</text>
                  </svg>
                </div>

                {/* Chart 2: Average Backtracking Count */}
                <div className="chart-card">
                  <div className="chart-title">Mean Backtrack Recursions (Pruning Decisions)</div>
                  <svg className="chart-svg" viewBox="0 0 400 240">
                    <line x1="50" y1="30" x2="380" y2="30" className="chart-grid-line" />
                    <line x1="50" y1="80" x2="380" y2="80" className="chart-grid-line" />
                    <line x1="50" y1="130" x2="380" y2="130" className="chart-grid-line" />
                    <line x1="50" y1="180" x2="380" y2="180" className="chart-grid-line" />

                    {Object.entries(benchmarkResults).map(([cat, val], idx) => {
                      if (!val) return null;
                      const maxBacktracks = Math.max(...Object.values(benchmarkResults).map(v => v?.backtracks.mean || 1));
                      const scale = 150 / maxBacktracks;
                      const barHeight = val.backtracks.mean * scale;
                      const x = 80 + idx * 80;
                      const y = 180 - barHeight;

                      return (
                        <g key={cat}>
                          <rect 
                            x={x} 
                            y={y} 
                            width="40" 
                            height={barHeight} 
                            className={`chart-bar chart-bar-${cat}`}
                            rx="4"
                          />
                          <text 
                            x={x + 20} 
                            y={y - 8} 
                            textAnchor="middle" 
                            fill="var(--text-main)" 
                            fontSize="0.8rem" 
                            fontWeight="600"
                          >
                            {Math.round(val.backtracks.mean).toLocaleString()}
                          </text>
                          <text 
                            x={x + 20} 
                            y="200" 
                            textAnchor="middle" 
                            className="chart-label-text"
                            style={{ textTransform: "capitalize" }}
                          >
                            {cat}
                          </text>
                        </g>
                      );
                    })}

                    <line x1="50" y1="180" x2="380" y2="180" className="chart-axis-line" />
                    <line x1="50" y1="20" x2="50" y2="180" className="chart-axis-line" />
                    <text x="35" y="180" textAnchor="end" className="chart-label-text">0</text>
                    <text x="35" y="105" textAnchor="end" className="chart-label-text">Mid</text>
                    <text x="35" y="30" textAnchor="end" className="chart-label-text">Max</text>
                  </svg>
                </div>
              </div>

              {/* Data Table */}
              <div className="results-table-wrapper">
                <table className="results-table">
                  <thead>
                    <tr>
                      <th>Difficulty</th>
                      <th>Total Solved</th>
                      <th>Success Rate</th>
                      <th>Avg. Solve Time</th>
                      <th>Median Solve Time</th>
                      <th>Max Solve Time</th>
                      <th>Avg. Backtracks</th>
                      <th>Max Backtracks</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(benchmarkResults).map(([cat, val]) => {
                      if (!val) return null;
                      return (
                        <tr key={cat}>
                          <td style={{ textTransform: "capitalize", fontWeight: "600", color: "var(--text-main)" }}>{cat}</td>
                          <td>{val.solved} / {val.total}</td>
                          <td>{val.success_rate}%</td>
                          <td className="font-mono">{Math.round(val.time_us.mean).toLocaleString()} us</td>
                          <td className="font-mono">{Math.round(val.time_us.median).toLocaleString()} us</td>
                          <td className="font-mono">{Math.round(val.time_us.max).toLocaleString()} us</td>
                          <td className="font-mono">{Math.round(val.backtracks.mean).toLocaleString()}</td>
                          <td className="font-mono">{val.backtracks.max.toLocaleString()}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="info-card" style={{ marginTop: "1rem" }}>
                <Info size={24} />
                <div>
                  <strong>Benchmark methodology:</strong> Puzzles were generated randomly using QQWing and classified using Sukaku Explainer by advanced techniques required. Solver execution times are measured using C++ high resolution timers (`std::chrono`) over 100 test runs per category, showing microsecond-level precision.
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

export default App;
